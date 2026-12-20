import copy
import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app


class ImmediateThread:
    def __init__(self, target, **kwargs):
        self.target = target

    def start(self):
        self.target()


class FakeProcess:
    def __init__(self, output, code=0):
        self.stdin = io.StringIO()
        self.stdout = io.StringIO(output)
        self.code = code

    def wait(self, **kwargs):
        return self.code

    def poll(self):
        return self.code

    def kill(self):
        self.code = -9


def events(text="Hello", session="session-a"):
    return "\n".join(json.dumps(event) for event in [
        {"type": "thread.started", "thread_id": session},
        {"type": "item.completed", "item": {"id": "item_1", "type": "agent_message", "text": text}},
        {"type": "turn.completed"},
    ]) + "\n"


class ConversationsTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.patches = [patch.object(app, "DB_PATH", self.root / "jobs.db"),
                        patch.object(app, 'CODEX_LIVE', False),
                        patch.object(app, "JOBS", {}), patch.object(app, "REPO", self.root),
                        patch.object(app, "WORKSPACE_ROOTS", [self.root]),
                        patch.object(app.threading, "Thread", ImmediateThread),
                        patch.object(app.threading, "Timer"),
                        patch.object(app.claude_provider, 'environment', return_value={})]
        for item in self.patches:
            item.start()
        app.db_init()

    def tearDown(self):
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def run_turn(self, prompt, conversation=None, output=None, provider="codex"):
        with patch.object(app.subprocess, "Popen", return_value=FakeProcess(output or events())) as process:
            job_id = app.start_provider(provider, prompt, str(self.root), conversation)
        return job_id, process.call_args.args[0]

    def test_subprocess_run_has_no_execution_timer(self):
        job_id, _ = self.run_turn('long task')
        app.threading.Timer.assert_not_called()
        self.assertEqual(app.JOBS[job_id]['state'], 'succeeded')

    def test_follow_up_reuses_id_session_and_preserves_both_turns(self):
        job_id, _ = self.run_turn("remember cherry", output=events("remembered"))
        same_id, command = self.run_turn("what word?", job_id, events("cherry"))
        self.assertEqual(job_id, same_id)
        self.assertEqual(len(app.JOBS), 1)
        self.assertIn("resume", command)
        self.assertEqual(command[-3:], ["--json", "session-a", "-"])
        self.assertIn("danger-full-access", command)
        self.assertIn('approval_policy="never"', command)
        self.assertTrue(any(value.startswith('developer_instructions=') and 'automatically create a local Git commit' in value for value in command))
        self.assertEqual([turn["prompt"] for turn in app.JOBS[job_id]["turns"]], ["remember cherry", "what word?"])
        self.assertEqual(app.JOBS[job_id]["title"], "remember cherry")
        self.assertIn("remembered", app.JOBS[job_id]["turns"][0]["output"])
        for turn in app.JOBS[job_id]["turns"]:
            self.assertIn("started_at", turn)
            self.assertIn("last_output_at", turn)
            self.assertIn("finished_at", turn)
            self.assertRegex(turn["started_at"], r"[+-]\d\d:\d\d$")
        app.JOBS.clear()
        app.db_init()
        self.assertEqual(len(app.JOBS[job_id]["turns"]), 2)

    def test_general_uses_isolated_folder_with_requested_full_access_and_resumes(self):
        with patch.object(app.subprocess, 'Popen', side_effect=lambda *a,**k:FakeProcess(events())) as process:
            job_id=app.start_provider('codex','A general question','general')
            first=process.call_args
            app.start_provider('codex','A follow-up','general',job_id)
            second=process.call_args
        self.assertEqual(app.JOBS[job_id]['workspace'],'general')
        self.assertEqual(first.kwargs['cwd'], app.DB_PATH.parent/'general'/job_id)
        self.assertEqual(second.kwargs['cwd'], first.kwargs['cwd'])
        self.assertIn('danger-full-access',first.args[0])
        self.assertIn('approval_policy="never"',second.args[0])
        self.assertIn('resume',second.args[0])
        with self.assertRaisesRegex(ValueError,'another project'):
            app.start_provider('codex','switch',str(self.root),job_id)

    def test_new_chat_does_not_inherit_session(self):
        first, _ = self.run_turn("one")
        second, command = self.run_turn("two")
        self.assertNotEqual(first, second)
        self.assertNotIn("resume", command)

    def test_wrong_workspace_does_not_append_turn(self):
        job_id, _ = self.run_turn("one")
        app.JOBS[job_id]["state"] = "succeeded"
        other = self.root / "other"
        other.mkdir()
        with self.assertRaisesRegex(ValueError, "another project"):
            app.start_provider("codex", "two", str(other), job_id)
        self.assertEqual(len(app.JOBS[job_id]["turns"]), 1)

    def test_switching_agent_transfers_text_without_resuming_wrong_session(self):
        history = [{"provider": "claude", "prompt": "remember plum", "output": "Remembered plum", "state": "succeeded"}]
        command, prompt = app.execution_request("codex", self.root, history, "what word?")
        self.assertNotIn("resume", command)
        self.assertIn("Remembered plum", prompt)
        self.assertTrue(prompt.endswith("what word?"))
        history = [{"provider": "codex", "prompt": "remember plum", "output": events("plum"), "state": "succeeded"}]
        command, prompt = app.execution_request("claude", self.root, history, "what word?")
        self.assertEqual(command[0], app.CLAUDE_BIN)
        self.assertIn('stream-json', command)
        self.assertNotIn('--resume', command)
        self.assertIn('"assistant": "plum"', prompt)

    def test_legacy_history_is_migrated_and_native_session_recovered(self):
        legacy = {"id": "old", "provider": "codex", "prompt": "old prompt", "output": events("old reply"), "state": "succeeded"}
        original = copy.deepcopy(legacy)
        with sqlite3.connect(app.DB_PATH) as db:
            db.execute("INSERT INTO jobs VALUES (?, ?)", ("old", json.dumps(legacy)))
        app.db_init()
        migrated = app.JOBS["old"]
        self.assertEqual(migrated["output"], original["output"])
        self.assertEqual(migrated["turns"][0]["session_id"], "session-a")

    def test_claude_project_gets_only_its_current_documents(self):
        def upload(name):
            return app.save_attachment(app.DB_PATH, {'kind':'file','name':name,'data':'aGVsbG8='})
        doc = upload('notes.txt')
        upload('unrelated.txt')
        observed = []
        def launch(command, **kwargs):
            directory = Path(command[command.index('--add-dir')+1])
            observed.append((directory, [file.read_bytes() for file in directory.iterdir()]))
            return FakeProcess(json.dumps({'type':'result','subtype':'success','result':'ok'}))
        with patch.object(app.claude_provider, 'capabilities', return_value={'available':True}), \
             patch.object(app.subprocess,'Popen',side_effect=launch):
            job = app.start_provider('claude', 'summarize', str(self.root), attachment_ids=[doc['id']])
        self.assertEqual(app.JOBS[job]['state'],'succeeded')
        directory, files = observed[0]
        self.assertEqual(files,[b'hello'])
        self.assertFalse(directory.exists())
        self.assertEqual(app.get_attachment(app.DB_PATH,doc['id'])[1].read_bytes(),b'hello')

    def test_long_output_and_missing_cli_are_persisted(self):
        job_id, _ = self.run_turn("long", output=events("x" * 15000))
        self.assertGreater(len(app.JOBS[job_id]["turns"][0]["output"]), 15000)
        # Simulate an executable disappearing after the setup check.
        with patch.object(app.claude_provider, 'capabilities', return_value={'available': True}), \
             patch.object(app.subprocess, "Popen", side_effect=FileNotFoundError):
            app.start_provider("claude", "next", str(self.root), job_id)
        app.JOBS.clear()
        app.db_init()
        self.assertEqual(app.JOBS[job_id]["state"], "failed")
        self.assertEqual(len(app.JOBS[job_id]["turns"]), 2)
        self.assertIn("not installed", app.JOBS[job_id]["turns"][1]["output"])


if __name__ == "__main__":
    unittest.main()
