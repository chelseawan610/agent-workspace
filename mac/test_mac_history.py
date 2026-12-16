import json
import os
import threading
import time
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app
import mac_history as mac


class FakeLibrary:
    def __init__(self, path):
        self.threads = {}
        for i, title in enumerate(['整理选校清单', '模型评估与误差分析', '优化图片预览', '核对实验组样本量', '实验数据汇总']):
            key = 'desktop-' + str(i)
            self.threads[key] = dict(id=key, name=title, source='vscode', cwd=str(path),
                                      createdAt=100+i, updatedAt=time.time()-i*3600,
                                      status={'type':'active' if i==1 else 'idle'})

    def catalog(self, fresh=False):
        return self.threads

    def read(self, thread):
        return mac.transcript(dict(thread, turns=[dict(id='first',status='completed',items=[
            dict(type='userMessage',content=[dict(type='text',text='第一轮问题')]),
            dict(type='agentMessage',id='a',text='这是电脑上的回复。'),
            dict(type='commandExecution',aggregatedOutput='never preview this'),
        ])]))


class FakeRun:
    def __init__(self, binary, workdir, emit):
        self.stop_requested = threading.Event()
        self.emit = emit
        self.turn_id = 'second'

    def run(self, prompt, model, effort, images, session, on_ready):
        assert session == 'desktop-0'
        self.verify_resume({'status':{'type':'idle'}})
        self.emit({'type':'thread.started','thread_id':session})
        on_ready()
        self.emit({'type':'item.completed','item':{'id':'b','type':'agent_message','text':'Resumed '+session}})


def fake_status(thread):
    return 'busy' if thread['status']['type']=='active' else 'idle'


class MacTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.lib = FakeLibrary(self.root)
        for obj, attr, value in [(app,'DB_PATH',self.root/'test.db'),(app,'JOBS',{}),
                (app,'WORKSPACE_ROOTS',[self.root]),(app,'LIBRARY',self.lib),
                (app,'LiveRun',FakeRun),(app,'model_options',lambda *args:[])]:
            change=patch.object(obj,attr,value)
            change.start()
            self.addCleanup(change.stop)
        app.db_init()
        app.register_workspace(str(self.root))

    def test_add_preview_hide_restore_and_resume(self):
        with patch.object(mac,'status',fake_status):
            preview = app.mac_action(dict(action='preview',key='desktop-0'))
            self.assertNotIn('never preview',json.dumps(preview))
            self.assertFalse(app.JOBS)
            job = app.mac_action(dict(action='add',key='desktop-0'))['job']
            self.assertEqual(job,app.mac_action(dict(action='add',key='desktop-0'))['job'])
            self.assertNotIn('turns',app.mobile_jobs('')[0])
            self.assertEqual(app.JOBS[job['id']]['turns'],[])
            key = 'web:'+job['id']
            app.mac_action(dict(action='hide',key=key))
            self.assertEqual(app.mobile_jobs(''),[])
            app.JOBS.clear()
            app.db_init()
            self.assertEqual(app.browse_mac()[0]['membership'],'hidden')
            app.mac_action(dict(action='add',key=key))
            app.start_provider('codex','follow up',str(self.root),job['id'])
            for _ in range(100):
                if not app.active(app.JOBS[job['id']]):
                    break
                time.sleep(.02)
            with app.JOB_CONDITION:
                self.assertTrue(app.JOB_CONDITION.wait_for(lambda:not app.ACTIVE_RUNS, timeout=5))
            turns = app.mobile_jobs(job['id'])[0]['turns']
            self.assertEqual(len(turns),2)
            self.assertEqual(turns[1]['mac_turn_id'],'second')
            self.assertIn('Resumed desktop-0',turns[1]['output'])
            self.assertEqual(len(app.JOBS[job['id']]['turns']),1)
            self.assertEqual(len(mac.merge(app.JOBS[job['id']],turns)),2)

    def test_busy_accepts_queue_but_unknown_and_missing_are_read_only(self):
        j=app.mac_action(dict(action='add',key='desktop-1'))['job']
        result = app.mobile_jobs(j['id'])[0]
        self.assertEqual(result['state'],'mac_busy')
        self.assertNotIn('mac_notice',result)
        self.assertEqual(app.verify_idle('desktop-1',allow_queue=True),'queue')
        with patch.object(mac,'status',return_value='unknown'):
            self.assertIn('mac_notice',app.mobile_jobs(j['id'])[0])
            with self.assertRaises(app.ConversationBusy):
                app.start_provider('codex','wait',str(self.root),j['id'])
        self.lib.threads.clear()
        self.assertEqual(app.mobile_jobs(j['id'])[0]['state'],'mac_unavailable')
        with self.assertRaises(app.ConversationBusy):
            app.start_provider('codex','wait',str(self.root),j['id'])

    def test_project_sync_hidden_delete_and_private(self):
        def mode(value):
            app.update_workspace(dict(path=str(self.root),sync=value))
        mode('auto')
        self.assertFalse(app.mobile_jobs(''))
        self.lib.threads['desktop-0']['createdAt']=time.time()+1
        job = app.mobile_jobs('')[0]
        app.mac_action(dict(action='hide',key='web:'+job['id']))
        self.assertFalse(app.mobile_jobs(''))
        app.delete_chat(job['id'])
        self.assertFalse(app.mobile_jobs(''))
        other=app.mac_action(dict(action='add',key='desktop-1'))['job']
        mode('private')
        self.assertFalse(app.mobile_jobs(other['id']))
        self.assertFalse(app.browse_mac())
        for key in ['desktop-1','web:'+other['id']]:
            with self.assertRaises(ValueError):
                app.mac_action(dict(action='preview',key=key))
        mode('manual')
        self.assertEqual(len(app.mobile_jobs('')),1)

    def test_multiple_ids_and_unknown_ids(self):
        app.JOBS['web'] = dict(id='web',title='Keep this',turns=[
            dict(session_id='desktop-'+str(i),provider='codex') for i in range(2)])
        self.assertEqual(len(app.browse_mac()),4)
        self.assertEqual(app.mac_action(dict(action='add',key='desktop-1'))['job']['id'],'web')
        with self.assertRaises(ValueError):
            app.mac_action(dict(action='add',key='unknown'))

    def test_rollout_state_and_filter(self):
        folder=self.root/'sessions'
        folder.mkdir()
        path=folder/'test.jsonl'
        t=dict(self.lib.threads['desktop-0'],path=str(path))
        self.assertFalse(mac.eligible(dict(t,threadSource='automation')))
        self.assertFalse(mac.eligible(dict(t,source={'subagent':'internal'})))
        with patch.dict(os.environ,{'CODEX_HOME':str(self.root)}):
            self.assertEqual(mac.status(t),'unknown')
            for kind,expected in [('task_started','busy'),('task_complete','idle'),('turn_aborted','idle')]:
                with path.open('a') as f:
                    print(json.dumps({'type':'event_msg','payload':{'type':kind}}),file=f)
                self.assertEqual(mac.status(t),expected)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        app.DB_PATH=root/'test.db'
        app.WORKSPACE_ROOTS=[root]
        app.LIBRARY=FakeLibrary(root)
        mac.status=fake_status
        app.CONTROL_TOKEN='fixture'
        app.LiveRun=FakeRun
        app.model_options=lambda *args:[]
        app.codex_models=lambda *args: {'models':[], 'default_model':''}
        app.claude_provider.capabilities=lambda *args:{'available':False}
        app.db_init()
        app.register_workspace(str(root))
        server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        print(server.server_address[1],flush=True)
        server.serve_forever()
