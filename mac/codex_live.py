"""Local Codex app-server transport, with real in-flight turn steering.

Protocol: https://learn.chatgpt.com/docs/app-server
The adapter emits the same item events as the existing web chat renderer.
"""
import copy
import json
import queue
import subprocess
import threading


class ActiveWriter(ValueError):
    """Only raised when Codex rejects resume *before* turn/start."""


class LiveRun:
    def __init__(self, binary, cwd, emit):
        self.binary, self.cwd, self.emit = binary, cwd, emit
        self.process = None
        self.lock = threading.RLock()
        self.pending = {}
        self.serial = 0
        self.done = threading.Event()
        self.ready = threading.Event()
        self.thread_id = self.turn_id = None
        self.failure = None
        self.items = {}
        self.reader = None
        self.developer_instructions = ''
        self.stop_requested = threading.Event()
        self.interrupt_sent = False

    def send(self, message):
        with self.lock:
            self.process.stdin.write(json.dumps(message, ensure_ascii=False) + '\n')
            self.process.stdin.flush()

    def request(self, method, params, timeout=40):
        with self.lock:
            self.serial += 1
            request_id = self.serial
            response = queue.Queue(maxsize=1)
            self.pending[request_id] = response
        try:
            self.send({'id': request_id, 'method': method, 'params': params})
            try:
                result = response.get(timeout=timeout)
            except queue.Empty:
                raise ValueError('Codex did not confirm the request. Check the chat before retrying.') from None
            if result.get('error'):
                raise ValueError(result['error'].get('message', 'Codex request failed'))
            return result.get('result', {})
        finally:
            with self.lock:
                self.pending.pop(request_id, None)

    def publish_item(self, item, completed=False):
        item = copy.deepcopy(item)
        kind = item.get('type')
        if kind in {'userMessage', 'reasoning'}:
            return
        item['type'] = {'agentMessage':'agent_message', 'commandExecution':'command_execution',
                        'fileChange':'file_change', 'mcpToolCall':'mcp_tool_call',
                        'dynamicToolCall':'tool_call', 'webSearch':'web_search', 'plan':'agent_message'}.get(kind, kind)
        for old, new in [('aggregatedOutput','aggregated_output'), ('exitCode','exit_code')]:
            if old in item:
                item[new] = item[old]
        item['status'] = {'inProgress':'in_progress'}.get(item.get('status'), item.get('status')) or ('completed' if completed else 'in_progress')
        if item.get('status') == 'in_progress' and completed:
            item['status'] = 'completed'
        self.emit({'type':'item.completed' if completed else 'item.updated', 'item':item})

    def notification(self, method, params):
        # Ignore notifications from subagent threads; their items belong to their own conversations.
        if params.get('threadId') and self.thread_id and params['threadId'] != self.thread_id:
            return
        if method == 'turn/started':
            self.turn_id = params['turn']['id']
            self.ready.set()
        elif method in {'item/started', 'item/completed'}:
            item = copy.deepcopy(params['item'])
            previous = self.items.get(item['id'], {})
            for field in ('text', 'aggregatedOutput'):
                if item.get(field) is None and previous.get(field) is not None:
                    item[field] = previous[field]
            self.items[item['id']] = item
            self.publish_item(item, method == 'item/completed')
        elif method in {'item/agentMessage/delta', 'item/commandExecution/outputDelta'}:
            item_id = params['itemId']
            field = 'text' if method == 'item/agentMessage/delta' else 'aggregatedOutput'
            item = self.items.setdefault(item_id, {'id':item_id, 'type':'agentMessage' if field == 'text' else 'commandExecution'})
            item[field] = (item.get(field) or '') + (params.get('delta') or '')
            self.publish_item(item)
        elif method == 'turn/plan/updated':
            self.emit({'type':'item.updated', 'item':{'id':'plan', 'type':'todo_list', 'items':[
                {'text':step['step'], 'completed':step['status']=='completed'} for step in params.get('plan', [])]}})
        elif method == 'turn/completed':
            turn = params['turn']
            if turn.get('status') != 'completed':
                self.failure = (turn.get('error') or {}).get('message') or 'Codex turn was interrupted.'
            self.done.set()
        elif method == 'error':
            self.emit({'type':'error', 'message':(params.get('error') or {}).get('message', 'Codex reported an error')})

    def read(self):
        try:
            for line in self.process.stdout:
                message = json.loads(line)
                if 'id' in message and 'method' not in message:
                    with self.lock:
                        recipient = self.pending.get(message['id'])
                    if recipient:
                        recipient.put_nowait(message)
                elif 'id' in message:
                    # Never silently approve an unexpected interactive request.
                    self.send({'id':message['id'], 'error':{'code':-32601, 'message':'Interactive approval is unavailable in this web client.'}})
                elif message.get('method'):
                    self.notification(message['method'], message.get('params') or {})
        except Exception as exc:
            self.failure = str(exc)
        finally:
            if not self.done.is_set():
                self.failure = self.failure or 'Codex connection closed before completing the reply.'
                self.done.set()
            with self.lock:
                for recipient in self.pending.values():
                    if recipient.empty():
                        recipient.put_nowait({'error':{'message':self.failure or 'Codex connection closed'}})

    def launch_command(self):
        command = [self.binary, 'app-server', '--stdio']
        if self.developer_instructions:
            command += ['-c', 'developer_instructions=' + json.dumps(self.developer_instructions)]
        return command

    def connect(self):
        self.process = subprocess.Popen(self.launch_command(), cwd=self.cwd,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
        self.reader = threading.Thread(target=self.read, daemon=True)
        self.reader.start()
        self.request('initialize', {'clientInfo':{'name':'agent_workspace','version':'2.0'}, 'capabilities':{'experimentalApi':True}})
        self.send({'method':'initialized','params':{}})

    def run(self, prompt, model='', effort='', images=(), session_id=None, on_ready=None):
        try:
            if self.stop_requested.is_set():
                return
            self.connect()
            config = {'cwd':str(self.cwd), 'approvalPolicy':'never', 'sandbox':'danger-full-access'}
            if model:
                config['model'] = model
            if session_id:
                config['threadId'] = session_id
            if not session_id and getattr(self, 'resolve_project', None):
                try:
                    config['projectId'] = self.resolve_project(self)
                except (OSError, ValueError):
                    # The turn can still run and later be assigned by reconciliation.
                    pass
            try:
                result = self.request('thread/resume' if session_id else 'thread/start', config)
            except ValueError as exc:
                if session_id and str(exc) == f'thread {session_id} already has an active writer':
                    raise ActiveWriter(str(exc)) from exc
                raise
            self.thread_id = result['thread']['id']
            if session_id and session_id != self.thread_id:
                raise ValueError('Codex returned a different conversation. No message was sent.')
            if session_id and getattr(self, 'verify_resume', None):
                self.verify_resume(result['thread'])
            self.emit({'type':'thread.started', 'thread_id':self.thread_id})
            if self.stop_requested.is_set():
                return
            params = {'threadId':self.thread_id, 'input':self.inputs(prompt, images),
                      'cwd':str(self.cwd), 'approvalPolicy':'never', 'sandboxPolicy':{'type':'dangerFullAccess'}}
            if model:
                params['model'] = model
            if effort:
                params['effort'] = effort
            result = self.request('turn/start', params)
            self.turn_id = result['turn']['id']
            self.ready.set()
            if self.stop_requested.is_set():
                self.interrupt()
            if on_ready and not self.done.is_set() and not self.stop_requested.is_set():
                on_ready()
            self.done.wait()
            if self.failure:
                raise ValueError(self.failure)
            self.emit({'type':'turn.completed'})
        finally:
            self.close()

    @staticmethod
    def inputs(prompt, images):
        return [{'type':'text','text':prompt}] + [{'type':'localImage','path':str(path)} for path in images]

    def steer(self, prompt, images=()):
        if not self.ready.is_set() or self.done.is_set() or self.stop_requested.is_set():
            raise ValueError('This turn is not accepting guidance. Use Queue / Send instead.')
        return self.request('turn/steer', {'threadId':self.thread_id, 'expectedTurnId':self.turn_id,
                                          'input':self.inputs(prompt, images)})

    def interrupt(self):
        self.stop_requested.set()
        with self.lock:
            if not self.ready.is_set() or self.done.is_set() or self.interrupt_sent:
                return
            self.interrupt_sent = True
        try:
            self.request('turn/interrupt', {'threadId':self.thread_id, 'turnId':self.turn_id}, timeout=5)
            if not self.done.wait(10) and self.process:
                self.process.terminate()
        except Exception:
            if self.process and self.process.poll() is None:
                self.process.terminate()
            raise

    def close(self):
        if self.process:
            self.process.terminate()
            try:
                self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
            if self.reader:
                self.reader.join(timeout=2)
            self.process.stdin.close()
            self.process.stdout.close()
