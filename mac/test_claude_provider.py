import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import claude_provider as claude
import app


class ClaudeTest(unittest.TestCase):
    def test_stream_merges_text_and_completes_tool_with_result(self):
        stream = claude.Stream()
        events = [
            {'type':'system','session_id':'abc'},
            {'type':'stream_event','event':{'type':'message_start','message':{'id':'msg1'}}},
            {'type':'stream_event','event':{'type':'content_block_start','index':0,'content_block':{'type':'text','text':''}}},
            {'type':'stream_event','event':{'type':'content_block_delta','index':0,'delta':{'type':'text_delta','text':'Hello'}}},
            {'type':'stream_event','event':{'type':'content_block_delta','index':0,'delta':{'type':'text_delta','text':' world'}}},
            {'type':'assistant','message':{'id':'msg2','content':[{'type':'tool_use','id':'tool1','name':'Read','input':{'file_path':'README.md'}}]}},
            {'type':'user','message':{'content':[{'type':'tool_result','tool_use_id':'tool1','content':'File contents'}]}},
            {'type':'result','subtype':'success','is_error':False,'result':'Finished'},
        ]
        output = [entry for event in events for entry in stream.feed(json.dumps(event))]
        self.assertEqual(output[0]['thread_id'], 'abc')
        messages = [e['item'] for e in output if e.get('item',{}).get('type')=='agent_message']
        self.assertEqual(messages[1]['text'], 'Hello world')
        self.assertEqual(messages[0]['id'], messages[1]['id'])
        tools = [e['item'] for e in output if e.get('item',{}).get('type')=='tool_call']
        self.assertEqual(tools[0]['status'], 'in_progress')
        self.assertEqual(tools[1]['result'], 'File contents')
        self.assertEqual(tools[1]['status'], 'completed')
        self.assertTrue(stream.finished)
        self.assertFalse(stream.failed)

    def test_api_error_or_denied_permission_does_not_report_success(self):
        for result in [
            {'subtype':'error_during_execution','is_error':True,'errors':['Insufficient credits']},
            {'subtype':'success','is_error':False,'permission_denials':[{'tool_name':'Bash'}]},
        ]:
            stream=claude.Stream()
            output=stream.feed(json.dumps({'type':'result',**result}))
            self.assertTrue(stream.failed)
            self.assertTrue(any(e['type']=='error' for e in output))

    def test_config_checks_key_and_installed_binary_without_exposing_key(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); key=root/'key.json'; binary=root/'claude'; binary.touch()
            with patch.object(claude,'CREDENTIALS',key):
                self.assertFalse(claude.capabilities(str(binary))['available'])
                key.write_text(json.dumps({'api_key':'fake-secret-for-test'}))
                self.assertFalse(claude.capabilities(str(binary))['available'])
                binary.chmod(0o700)
                caps=claude.capabilities(str(binary))
                self.assertTrue(caps['available'])
                self.assertNotIn('fake-secret',json.dumps(caps))
                with patch.dict('os.environ',{'ANTHROPIC_BASE_URL':'https://wrong.example','ANTHROPIC_AUTH_TOKEN':'wrong','CLAUDE_CODE_USE_BEDROCK':'1'}):
                    env=claude.environment()
                self.assertEqual(env['ANTHROPIC_BASE_URL'],'https://api.anthropic.com')
                self.assertNotIn('ANTHROPIC_AUTH_TOKEN',env)
                self.assertNotIn('CLAUDE_CODE_USE_BEDROCK',env)

    def test_native_session_only_resumes_previous_claude_turn(self):
        history=[{'provider':'claude','session_id':'session-claude','output':'Remembered','prompt':'hello'}]
        command,prompt=app.execution_request('claude',Path('/tmp'),history,'Continue',model='haiku')
        self.assertEqual(command[-2:],['--resume','session-claude'])
        self.assertEqual(prompt,'Continue')
        command,_=app.execution_request('claude',Path('/tmp'),[{'provider':'codex','session_id':'other'}],'Continue')
        self.assertNotIn('--resume',command)

    def test_missing_setup_and_unsupported_files_never_create_a_job(self):
        with patch.object(app,'JOBS',{}), patch.object(app,'CLAUDE_BIN','/missing/claude'):
            with self.assertRaisesRegex(ValueError,'Install Claude Code'):
                app.start_provider('claude','hello','general')
            with self.assertRaisesRegex(ValueError,'attachments'):
                app.start_provider('claude','hello','general',attachment_ids=['document'])
            self.assertFalse(app.JOBS)

    def test_cli_interrupt_resume_and_single_streamed_answer(self):
        import sys
        import time
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            binary = root/'claude'
            binary.write_text(f'#!{sys.executable}\n' + '''import sys, time, json
prompt = sys.stdin.read()
assert '--strict-mcp-config' in sys.argv
print(json.dumps({'type':'system','session_id':'mock-session'}),flush=True)
if prompt.endswith('please wait'):
    time.sleep(15)
else:
    assert sys.argv[-2:] == ['--resume','mock-session']
    print(json.dumps({'type':'stream_event','event':{'type':'message_start','message':{'id':'m'}}}))
    for text in ['hello', ' again']:
        print(json.dumps({'type':'stream_event','event':{'type':'content_block_delta','delta':{'type':'text_delta','text':text}}}))
    print(json.dumps({'type':'assistant','message':{'id':'m','content':[{'type':'text','text':'hello again'}]}}))
    print(json.dumps({'type':'result','subtype':'success','result':'hello again'}))
''')
            binary.chmod(0o700)
            key = root/'mock.json'
            key.write_text(json.dumps({'api_key':'local-test-only'}))
            def wait_for(condition):
                deadline = time.monotonic()+5
                while time.monotonic()<deadline:
                    with app.JOB_LOCK:
                        if condition():
                            return
                    time.sleep(.02)
                self.fail('Timed out waiting for mock Claude process')
            with patch.object(claude,'CREDENTIALS',key), patch.object(app,'CLAUDE_BIN',str(binary)), \
                 patch.object(app,'DB_PATH',root/'test.db'), patch.object(app,'JOBS',{}):
                app.db_init()
                job_id=app.start_provider('claude','please wait','general')
                turns=app.JOBS[job_id]['turns']
                wait_for(lambda: turns[0].get('session_id'))
                app.stop_provider(job_id,[turns[0]['id']])
                wait_for(lambda: turns[0]['id'] not in app.ACTIVE_RUNS)
                self.assertEqual(turns[0]['state'],'stopped')
                self.assertNotIn('error',turns[0]['output'])
                app.start_provider('claude','revised','general',job_id)
                wait_for(lambda: turns[1]['state'] in ('failed','succeeded') and turns[1]['id'] not in app.ACTIVE_RUNS)
                self.assertEqual(turns[1]['state'],'succeeded',turns[1]['output'])
                self.assertEqual(app.assistant_text(turns[1]),'hello again')
                self.assertEqual(turns[1]['output'].count('agent_message'),1)

    def test_general_has_no_tools_and_project_never_bypasses_permissions(self):
        cmd=claude.command('claude',general=True)
        self.assertEqual(cmd[cmd.index('--tools')+1],'')
        self.assertNotIn('--dangerously-skip-permissions',claude.command('claude'))
        with self.assertRaises(ValueError):
            claude.command('claude',images=[Path('/tmp/image.png')])


if __name__=='__main__':
    unittest.main()
