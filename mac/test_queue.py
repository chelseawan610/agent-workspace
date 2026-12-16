import copy
import json
import sqlite3
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import app
from test_conversations import FakeProcess, events


class QueueTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.patches = [patch.object(app, 'DB_PATH', self.root/'jobs.db'), patch.object(app, 'JOBS', {}),
                        patch.object(app, 'ACTIVE_RUNS', {}), patch.object(app, 'WORKSPACE_ROOTS', [self.root]),
                        patch.object(app, 'CODEX_LIVE', False)]
        for p in self.patches:
            p.start()
        app.db_init()

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()
        self.temp.cleanup()

    def wait_for(self, predicate):
        deadline = time.monotonic()+5
        while time.monotonic()<deadline:
            if predicate():
                return
            time.sleep(.01)
        self.fail('Worker did not finish')

    def test_queue_waits_then_resumes_finished_session_in_order(self):
        release, started = threading.Event(), threading.Event()
        commands = []
        class SlowOutput:
            def __iter__(self):
                started.set()
                release.wait(5)
                yield events('first complete', 'session-first')
            def close(self):
                pass
        def process(command, **kwargs):
            commands.append(command)
            p = FakeProcess(events('next', f'session-{len(commands)}'))
            if len(commands)==1:
                p.stdout=SlowOutput()
            return p
        with patch.object(app.subprocess, 'Popen', side_effect=process), patch.object(app, 'model_options', side_effect=lambda _,model,effort,*args:['--model',model] if model else []):
            job_id=app.start_provider('codex','one',str(self.root),model='model-a')
            self.assertTrue(started.wait(2))
            try:
                self.assertEqual(app.start_provider('codex','two',str(self.root),job_id,model='model-b'),job_id)
                app.start_provider('codex','three',str(self.root),job_id,model='model-c')
                self.assertEqual(len(commands),1)
                self.assertEqual([t['state'] for t in app.JOBS[job_id]['turns']],['running','queued','queued'])
                self.assertEqual(app.JOBS[job_id]['state'],'running')
                with sqlite3.connect(app.DB_PATH) as db:
                    saved=json.loads(db.execute('SELECT payload FROM jobs WHERE id=?',(job_id,)).fetchone()[0])
                self.assertEqual([t['prompt'] for t in saved['turns']],['one','two','three'])
            finally:
                release.set()
            self.wait_for(lambda:not app.ACTIVE_RUNS and all(t['state']=='succeeded' and not t.get('can_steer') for t in app.JOBS[job_id]['turns']))
            self.assertIn('session-first',commands[1])
            self.assertIn('session-2',commands[2])
            self.assertIn('model-b',commands[1])
            self.assertIn('model-c',commands[2])

    def test_restart_keeps_all_queued_prompts_without_silently_replaying_actions(self):
        app.JOBS['chat']={'id':'chat','state':'running','turns':[
            {'id':'a','state':'running','prompt':'active','output':''},
            {'id':'b','state':'queued','prompt':'next','output':''}]}
        app.persist('chat')
        app.JOBS.clear();app.db_init()
        turns=app.JOBS['chat']['turns']
        self.assertEqual([t['state'] for t in turns],['failed','failed'])
        self.assertEqual([t['prompt'] for t in turns],['active','next'])

    def test_stop_cancels_queue_preserves_history_and_new_turn_can_resume(self):
        started,release=threading.Event(),threading.Event()
        calls=[]
        class SlowLive:
            def __init__(self,*args):self.stop_requested=threading.Event();self.emit=args[2]
            def run(self,prompt,*args,on_ready=None):
                calls.append(prompt);self.emit({'type':'thread.started','thread_id':'session-stop'})
                if len(calls)==1:
                    on_ready();started.set();release.wait(5)
            def interrupt(self):self.stop_requested.set();release.set()
            def steer(self,*args):pass
        with patch.object(app,'CODEX_LIVE',True),patch.object(app,'LiveRun',SlowLive),patch.object(app,'verify_idle'),patch.object(app,'model_options',return_value=[]):
            chat=app.start_provider('codex','one',str(self.root))
            self.assertTrue(started.wait(2))
            app.start_provider('codex','cancel queued',str(self.root),chat)
            turns=app.JOBS[chat]['turns'];ids=[t['id'] for t in turns]
            app.stop_provider(chat,ids)
            self.wait_for(lambda:all(t['state']=='stopped' for t in turns) and not app.ACTIVE_RUNS)
            self.assertEqual(len(calls),1,'Queued message must never execute')
            self.assertEqual(turns[0]['session_id'],'session-stop')
            self.assertEqual(turns[1]['prompt'],'cancel queued')
            app.start_provider('codex','continue',str(self.root),chat)
            self.wait_for(lambda:not app.ACTIVE_RUNS and app.JOBS[chat]['state']=='succeeded')
            self.assertEqual(len(calls),2)
            app.stop_provider(chat,ids)
            self.assertEqual(app.JOBS[chat]['state'],'succeeded','Stale Stop cannot affect later turns')

    def test_stop_before_worker_launch_and_validation(self):
        targets=[]
        class DeferredThread:
            def __init__(self,target,**kwargs):targets.append(target)
            def start(self):pass
        with patch.object(app.threading,'Thread',DeferredThread),patch.object(app.subprocess,'Popen') as process:
            chat=app.start_provider('codex','not started',str(self.root))
            turn=app.JOBS[chat]['turns'][0]
            app.stop_provider(chat,[turn['id']]);targets[0]()
            process.assert_not_called();self.assertEqual(turn['state'],'stopped')
            with self.assertRaises(ValueError):app.stop_provider(chat,[])
            with self.assertRaises(ValueError):app.stop_provider(None,['bad'])

    def test_stale_stop_does_not_cancel_new_running_turn(self):
        app.JOBS['chat']={'id':'chat','turns':[{'id':'old','state':'succeeded'}, {'id':'new','state':'running'}]}
        with patch.object(app,'ACTIVE_RUNS') as runs:
            state=app.stop_provider('chat',['old'])
            self.assertEqual(state['state'],'running');runs.get.assert_not_called()

    def test_steer_targets_only_expected_running_turn_and_keeps_queue(self):
        with patch.object(app, 'LiveRun') as live:
            run=live.return_value
            app.JOBS['chat']={'id':'chat','state':'running','turns':[
                {'id':'active','state':'running','prompt':'one'}, {'id':'next','state':'queued','prompt':'two'}]}
            app.ACTIVE_RUNS['active']=run
            with self.assertRaises(app.ConversationBusy):
                app.steer_provider('chat','old','guidance',[])
            run.steer.assert_not_called()
            app.steer_provider('chat','active','focus on tests',[])
            run.steer.assert_called_once_with('focus on tests',[])
            self.assertEqual(app.JOBS['chat']['turns'][0]['steers'][0]['prompt'],'focus on tests')
            self.assertEqual(app.JOBS['chat']['turns'][1]['state'],'queued')


if __name__=='__main__':
    unittest.main()
