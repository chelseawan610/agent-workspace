import unittest
import json
from pathlib import Path
from unittest.mock import patch
from codex_live import LiveRun


class LiveTest(unittest.TestCase):
    def test_interrupt_before_start_does_not_launch_model(self):
        run=LiveRun('codex','/tmp',lambda _:None)
        run.interrupt()
        with patch('codex_live.subprocess.Popen') as process:
            run.run('never execute')
            process.assert_not_called()

    def test_interrupt_calls_matching_turn_once_and_blocks_steer(self):
        run=LiveRun('codex','/tmp',lambda _:None)
        run.thread_id='thread';run.turn_id='turn';run.ready.set()
        def finish(*args,**kwargs):run.done.set();return {}
        with patch.object(run,'request',side_effect=finish) as request:
            run.interrupt();run.interrupt()
            request.assert_called_once_with('turn/interrupt',{'threadId':'thread','turnId':'turn'},timeout=5)
            with self.assertRaises(ValueError):run.steer('too late')

    def test_run_waits_for_completion_without_execution_deadline(self):
        output=[]
        run=LiveRun('codex','/tmp',output.append)
        replies=[{}, {'thread':{'id':'thread'}}, {'turn':{'id':'turn'}}]
        with patch('codex_live.subprocess.Popen'), patch('codex_live.threading.Thread'), \
                patch.object(run,'request',side_effect=replies), patch.object(run,'send'), \
                patch.object(run,'close'), patch.object(run.done,'wait',return_value=True) as wait:
            run.run('long task')
        wait.assert_called_once_with()
        self.assertEqual(output[-1],{'type':'turn.completed'})

    def test_project_policy_is_passed_as_config_without_changing_global_settings(self):
        run=LiveRun('codex','/tmp',lambda _:None)
        self.assertEqual(run.launch_command(),['codex','app-server','--stdio'])
        policy=(Path(__file__).parent/'codex_project_policy.md').read_text()
        run.developer_instructions=policy
        command=run.launch_command()
        self.assertEqual(json.loads(command[-1].split('=',1)[1]),policy)
        self.assertIn('Never automatically push',policy)

    def test_stream_preserves_text_tools_and_terminal_status(self):
        output=[]
        run=LiveRun('codex','/tmp',output.append)
        run.thread_id='chat'
        run.notification('turn/started',{'threadId':'chat','turn':{'id':'turn'}})
        run.notification('item/started',{'threadId':'chat','item':{'id':'cmd','type':'commandExecution','command':'pwd','status':'inProgress','aggregatedOutput':None}})
        run.notification('item/commandExecution/outputDelta',{'threadId':'chat','itemId':'cmd','delta':'/tmp'})
        self.assertEqual(output[-1]['item']['aggregated_output'],'/tmp')
        run.notification('item/commandExecution/outputDelta',{'threadId':'chat','itemId':'cmd','delta':None})
        run.notification('item/completed',{'threadId':'chat','item':{'id':'cmd','type':'commandExecution','status':'completed','aggregatedOutput':None,'exitCode':0}})
        self.assertEqual(output[-1]['item']['aggregated_output'],'/tmp')
        self.assertEqual(output[-1]['item']['exit_code'],0)
        run.notification('item/agentMessage/delta',{'threadId':'chat','itemId':'reply','delta':'Hello '})
        run.notification('item/agentMessage/delta',{'threadId':'chat','itemId':'reply','delta':'world'})
        self.assertEqual(output[-1]['item']['text'],'Hello world')
        before=len(output)
        run.notification('item/agentMessage/delta',{'threadId':'child','itemId':'reply','delta':'unrelated'})
        self.assertEqual(len(output),before)
        run.notification('turn/completed',{'threadId':'chat','turn':{'id':'turn','status':'failed','error':{'message':'test failure'}}})
        self.assertTrue(run.done.is_set())
        self.assertEqual(run.failure,'test failure')

    def test_steer_is_guarded_by_active_turn_id_and_does_not_change_model(self):
        run=LiveRun('codex','/tmp',lambda _:None)
        with self.assertRaises(ValueError):
            run.steer('test')
        run.thread_id='thread';run.turn_id='turn';run.ready.set()
        with patch.object(run,'request',return_value={'turnId':'turn'}) as request:
            run.steer('focus here',['/tmp/picture.png'])
            method,params=request.call_args.args
            self.assertEqual(method,'turn/steer')
            self.assertEqual(params['expectedTurnId'],'turn')
            self.assertEqual(params['input'][1],{'type':'localImage','path':'/tmp/picture.png'})
            self.assertNotIn('model',params)
            run.done.set()
            with self.assertRaises(ValueError):
                run.steer('too late')


if __name__=='__main__':
    unittest.main()
