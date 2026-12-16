"""Read-only Codex catalog. Only the selected thread is hydrated, never the full archive."""
import json
import os
import threading
import time
from contextlib import contextmanager
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from codex_live import LiveRun


def iso(seconds):
    return datetime.fromtimestamp(seconds).astimezone().isoformat(timespec='seconds')


def eligible(thread):
    return (thread.get('source') in ('cli', 'vscode', 'exec')
            and thread.get('threadSource') in (None, 'user') and not thread.get('ephemeral')
            and not thread.get('agentRole') and not thread.get('attachedToThreadId')
            and thread.get('canAcceptDirectInput') is not False
            and bool(thread.get('name') or thread.get('preview'))
            and str(thread.get('cwd', '')).startswith('/'))


def summary(thread):
    title = ' '.join((thread.get('name') or thread.get('preview') or 'Codex').split())
    return dict(title=title[:80], workspace=str(Path(thread['cwd']).resolve()),
                created_at=iso(thread['createdAt']), updated_at=iso(thread['updatedAt']),
                provider='codex', model=thread.get('model') or '', effort=thread.get('reasoningEffort') or '')


def revision(thread):
    # Only use a rollout path returned by the local app-server, never a client path.
    path = Path(thread.get('path') or '').resolve()
    root = (Path(os.environ.get('CODEX_HOME') or Path.home()/'.codex')/'sessions').resolve()
    if root not in path.parents or path.suffix != '.jsonl':
        raise ValueError('Cannot verify Mac activity.')
    if not path.exists():
        path = path.with_suffix('.jsonl.zst')
        if path.is_symlink():
            raise ValueError('Invalid archive path.')
    stat = path.stat()
    return path, stat.st_mtime_ns, stat.st_size


@lru_cache(maxsize=512)
def activity(path, modified, size):
    """A separate stdio server reports even active desktop turns as interrupted.
    Check the last durable task boundary. Partial writes always fail closed.
    """
    # Codex moves inactive rollouts to compressed storage. thread/read decodes
    # them. A resume restores the writable .jsonl before a new turn starts.
    if path.suffix == '.zst':
        return 'idle'
    with path.open('rb') as stream:
        start = max(0, size - 256 * 1024)
        stream.seek(start)
        tail = stream.read()
        if not tail.endswith(b'\n'):
            return 'unknown'
        lines = tail.splitlines()
    for line in reversed(lines[1:] if start else lines):
        if b'"event_msg"' not in line:
            continue
        event = json.loads(line)
        if event.get('type') != 'event_msg':
            continue
        kind = event['payload'].get('type')
        if kind in ('task_complete', 'turn_aborted', 'turn_completed'):
            return 'idle'
        if kind in ('task_started', 'turn_started', 'user_message'):
            return 'busy'
    # Long running turn with a task_started outside the tail window.
    return 'busy' if start else 'unknown'


def status(thread):
    if (thread.get('status') or {}).get('type') == 'active':
        return 'busy'
    try:
        return activity(*revision(thread))
    except (OSError, ValueError):
        return 'unknown'


def transcript(thread):
    turns = []
    for turn in thread.get('turns', []):
        prompts, messages, client_ids = [], [], []
        for item in turn.get('items', []):
            if item['type'] == 'userMessage':
                if item.get('clientId'):
                    client_ids.append(item['clientId'])
                for part in item.get('content', []):
                    if part['type'] == 'text':
                        prompts.append(part['text'])
                    elif part['type'] in ('image', 'localImage'):
                        prompts.append('[Image on Mac]')
            elif item['type'] == 'agentMessage' and item.get('text'):
                messages.append(json.dumps({'type':'item.completed', 'item':{
                    'id':item['id'], 'type':'agent_message', 'text':item['text']
                }}, ensure_ascii=False))
        if not prompts:
            # Background follow-ups can generate hundreds of agent-only turns.
            # Retain the latest answer per continuation, never invent a user message.
            if turns and messages:
                turns[-1]['followup'] = messages[-1]
            continue
        state = {'completed':'succeeded', 'failed':'failed', 'interrupted':'stopped'}.get(turn['status'], 'mac_busy')
        turns.append(dict(id='mac-'+turn['id'], client_ids=client_ids, mac_turn_id=turn['id'], session_id=thread['id'],
                          prompt='\n'.join(prompts) or '[Continued on Mac]', provider='codex',
                          output='\n'.join(messages), state=state,
                          created_at=iso(turn.get('startedAt') or thread['createdAt']),
                          started_at=iso(turn.get('startedAt') or thread['createdAt']),
                          finished_at=iso(turn['completedAt']) if turn.get('completedAt') else ''))
    for item in turns:
        if 'followup' in item:
            item['output'] += '\n' + item['followup']
    if not turns:
        raise ValueError('This Mac chat has no readable messages yet.')
    return turns


class Library:
    def __init__(self, binary):
        self.binary = binary
        self.lock = threading.Lock()
        self.expires = 0
        self.threads = {}

    @contextmanager
    def connection(self):
        client = LiveRun(self.binary, Path.home(), lambda _: None)
        try:
            client.connect()
            yield client
        finally:
            client.close()

    def catalog(self, fresh=False):
        with self.lock:
            if not fresh and self.expires > time.monotonic():
                return self.threads
            threads = {}
            with self.connection() as client:
                cursor = None
                while True:
                    page = client.request('thread/list', dict(cursor=cursor, archived=False,
                        limit=100, currentAccountOnly=True, sortKey='updated_at',
                        modelProviders=[], sourceKinds=['vscode','cli','exec']), timeout=10)
                    for thread in page['data']:
                        if eligible(thread):
                            threads[thread['id']] = thread
                    cursor = page.get('nextCursor')
                    if not cursor:
                        break
            self.threads = threads
            self.expires = time.monotonic() + 15
            return threads

    def read(self, thread):
        return self._read(thread['id'], revision(thread))

    @lru_cache(maxsize=6)
    def _read(self, key, version):
        with self.connection() as client:
            native = client.request('thread/read', dict(threadId=key, includeTurns=True), timeout=15)['thread']
        if native['id'] != key or not eligible(native):
            raise ValueError('Mac chat unavailable.')
        return transcript(native)


def linked_ids(job):
    return {t['session_id'] for t in job.get('turns', []) if t.get('session_id') and t.get('provider') == 'codex'} | (
        {job['mac_thread']} if job.get('mac_thread') else set())


def current_id(job):
    for turn in reversed(job.get('turns', [])):
        if turn.get('provider') != 'codex':
            return None
        if turn.get('session_id'):
            return turn['session_id']
    return job.get('mac_thread')


def merge(job, native):
    """Keep web attachments, queued turns, failed sends, and older sessions in order."""
    local = job.get('turns', [])
    session = native[-1]['session_id']
    pos = next((i for i,t in enumerate(local) if t.get('session_id') == session), 0)
    combined = local[:pos]
    for remote in native:
        match = next((i for i in range(pos, len(local))
                      if local[i].get('session_id') == session and
                      (local[i].get('mac_turn_id') == remote['mac_turn_id'] or
                       local[i].get('desktop_message_id') in remote.get('client_ids', []) or
                       (not local[i].get('desktop_message_id') and not local[i].get('mac_turn_id') and local[i].get('prompt') and
                        local[i]['prompt'].strip() in remote['prompt']))), None)
        if match is None:
            combined.append(remote)
        else:
            combined.extend(local[pos:match+1])
            # A late desktop reply can resolve an earlier unconfirmed delivery.
            if (local[match].get('error') or {}).get('kind') == 'delivery':
                combined[-1] = {**local[match], **{k:remote[k] for k in
                    ('state','output','started_at','finished_at','mac_turn_id')}}
                combined[-1].pop('error', None)
            if remote.get('followup'):
                combined[-1] = {**combined[-1], 'output':(combined[-1].get('output') or '')+'\n'+remote['followup']}
            pos = match+1
    return combined + local[pos:]


def queued_message(client, key, message_id):
    cursor = None
    while True:
        page = client.request('thread/queue/list', {'threadId':key, 'cursor':cursor}, timeout=8)
        for row in page['data']:
            if row.get('clientUserMessageId') == message_id:
                return row['id']
        cursor = page.get('nextCursor')
        if not cursor:
            return None


def delivered_turn(client, key, message_id, since):
    """Correlate by Codex's client ID, even when identical prompts were sent."""
    cursor = None
    while True:
        page = client.request('thread/turns/list', {'threadId':key, 'itemsView':'full',
            'limit':6, 'cursor':cursor, 'sortDirection':'desc'}, timeout=15)
        for turn in page['data']:
            if any(item.get('clientId') == message_id for item in turn.get('items', [])
                   if item['type'] == 'userMessage'):
                return turn
            if (turn.get('startedAt') or since) < since - 2:
                return None
        cursor = page.get('nextCursor')
        if not cursor:
            return None


def delivery_result(native, thread):
    # A second app-server calls a still-running remote turn "interrupted"
    # until the owner persists a terminal event. Never release the next job early.
    state = native['status']
    if state == 'interrupted' and not native.get('completedAt') and status(thread) != 'idle':
        state = 'inProgress'
    item = transcript({'id':thread['id'], 'createdAt':thread['createdAt'],
                       'turns':[dict(native, status=state)]})[0]
    values = dict(mac_turn_id=native['id'], output=item['output'], started_at=item['started_at'],
                  state='running' if item['state']=='mac_busy' else item['state'])
    if state == 'failed':
        values['error'] = {'kind':'execution', 'message':(native.get('error') or {}).get('message') or 'Codex failed'}
    return values
