"""Protocol boundary tests. No live accounts or desktop conversations."""
from contextlib import nullcontext
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch, Mock

import app
import mac_history as mac
from codex_live import LiveRun, ActiveWriter


class DeliveryTests(TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.thread = dict(id='thread', createdAt=1, status={'type':'idle'})
        self.turn = dict(id='web', session_id='thread', provider='codex', state='queued',
                         desktop_message_id='client', created_at=app.timestamp(), prompt='same')
        self.job = dict(id='chat', state='queued', turns=[self.turn])
        self.client = Mock()
        self.library = Mock()
        self.library.connection.side_effect = lambda: nullcontext(self.client)
        self.library.catalog.return_value = {'thread':self.thread}
        self.enterContext(patch.multiple(app, DB_PATH=Path(root.name)/'test.db',
                                        LIBRARY=self.library, JOBS={'chat':self.job}))
        app.db_init()
        self.native = dict(id='desktop', status='completed', startedAt=10, completedAt=12, items=[
            dict(type='userMessage',clientId='client',content=[dict(type='text',text='same')]),
            dict(type='agentMessage',id='a',text='reply')])

    def test_only_exact_resume_conflict_permits_handoff(self):
        for error, expected in [('thread thread already has an active writer', ActiveWriter),
                                ('thread different already has an active writer', ValueError),
                                ('connection lost', ValueError)]:
            run = LiveRun('codex','/tmp',lambda _:None)
            with patch.object(run,'connect'), patch.object(run,'request',side_effect=ValueError(error)) as request:
                with self.assertRaises(ValueError) as caught:
                    run.run('input',session_id='thread')
                self.assertIs(type(caught.exception),expected)
                self.assertEqual(request.call_count,1)
        run = LiveRun('codex','/tmp',lambda _:None)
        with patch.object(run,'connect'), patch.object(run,'request',side_effect=[
                {'thread':self.thread}, ValueError('thread thread already has an active writer')]):
            with self.assertRaises(ValueError) as caught:
                run.run('input',session_id='thread')
            self.assertIs(type(caught.exception), ValueError)

    def test_lost_ack_is_observed_and_never_reposted(self):
        self.client.request.side_effect = [ValueError('connection lost'), {'data':[]}, {'data':[self.native]}]
        with patch('app.time.sleep'):
            app.follow_desktop(self.job,self.turn,'same',['/tmp/photo.png'])
        calls=self.client.request.call_args_list
        self.assertEqual([call.args[0] for call in calls],
                         ['thread/queue/add','thread/queue/list','thread/turns/list'])
        self.assertEqual(calls[0].args[1]['input'][1],{'type':'localImage','path':'/tmp/photo.png'})
        self.assertEqual(self.turn['mac_turn_id'],'desktop')
        self.assertEqual(self.job['state'],'succeeded')
        self.assertIn('reply',self.turn['output'])

    def test_restart_tracks_queue_without_replay(self):
        app.persist('chat')
        app.JOBS.clear()
        app.db_init()
        restored=app.JOBS['chat']
        self.assertEqual(restored['state'],'queued')
        self.client.request.side_effect=[{'data':[]},{'data':[self.native]}]
        app.follow_desktop(restored,restored['turns'][0])
        self.assertEqual(restored['state'],'succeeded')
        self.assertEqual(self.client.request.call_count,2)

    def test_cancel_only_matching_submission(self):
        self.turn['cancelling']=True
        self.client.request.side_effect=[{'data':[{'id':'other','clientUserMessageId':'other'},
                                                  {'id':'ours','clientUserMessageId':'client'}]},
                                         {'deleted':True}]
        app.follow_desktop(self.job,self.turn)
        self.assertEqual(self.job['state'],'stopped')
        self.assertEqual(self.client.request.call_args.args,('thread/queue/delete',
                         {'threadId':'thread','queuedSubmissionId':'ours'}))

    def test_cancel_race_does_not_interrupt_active_desktop_turn(self):
        self.turn['cancelling']=True
        self.client.request.side_effect=[{'data':[]},{'data':[self.native]}]
        app.follow_desktop(self.job,self.turn)
        self.assertEqual(self.job['state'],'succeeded')
        self.assertFalse(self.turn['cancelling'])

    def test_interrupted_snapshot_and_duplicate_text(self):
        native=dict(self.native,status='interrupted',completedAt=None)
        with patch.object(mac,'status',return_value='busy'):
            self.assertEqual(mac.delivery_result(native,self.thread)['state'],'running')
        other=dict(native,id='other',items=[dict(native['items'][0],clientId='other')])
        remote=mac.transcript(dict(self.thread,turns=[other,self.native]))
        turns=mac.merge(self.job,remote)
        self.assertEqual([t['id'] for t in turns],['mac-other','web'])
