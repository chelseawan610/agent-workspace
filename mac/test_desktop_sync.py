import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from codex_live import LiveRun
from desktop_sync import DesktopProjects


class Stub:
    def __init__(self, workspace):
        self.projects = []
        self.threads = {
            'web':{'id':'web','cwd':workspace,'projectId':None},
            'moved':{'id':'moved','cwd':workspace,'projectId':'desktop-owned'},
            'other':{'id':'other','cwd':workspace+'/nested','projectId':None},
        }

    @contextmanager
    def connection(self):
        yield self

    def request(self, method, params, timeout=8):
        if method=='project/list':
            return {'data':self.projects,'nextCursor':None}
        if method=='project/create':
            project = {'id':'new-project','roots':params['roots']}
            self.projects.append(project)
            return {'project':project}
        if method=='thread/list':
            return {'data':[self.threads[i] for i in params['includedThreadIds'] if i in self.threads]}
        if method=='thread/metadata/update':
            self.threads[params['threadId']]['projectId'] = params['projectId']
            return {'thread':self.threads[params['threadId']]}
        raise AssertionError(method)


class DesktopSyncTest(unittest.TestCase):
    def test_existing_chats_attach_without_moving_other_threads_or_duplicating_project(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = str(Path(tmp).resolve())
            stub = Stub(path)
            sync = DesktopProjects(stub)
            for _ in range(2):
                self.assertEqual(sync.reconcile({path:{'web','moved','other','missing'}}),0)
            self.assertEqual(len(stub.projects),1)
            self.assertEqual(stub.threads['web']['projectId'],'new-project')
            self.assertEqual(stub.threads['moved']['projectId'],'desktop-owned')
            self.assertIsNone(stub.threads['other']['projectId'])

    def test_new_thread_uses_desktop_project_and_resume_keeps_its_assignment(self):
        for session in (None,'original'):
            with self.subTest(session=session):
                run = LiveRun('codex','/tmp',lambda _: None)
                run.resolve_project = lambda client: 'project-1'
                run.done.set()
                with patch.object(run,'connect'),patch.object(run,'request',side_effect=[
                    {'thread':{'id':session or 'new'}},{'turn':{'id':'turn'}}
                ]) as rpc:
                    run.run('test', session_id=session)
                    method, args = rpc.call_args_list[0].args
                    self.assertEqual(method,'thread/resume' if session else 'thread/start')
                    self.assertEqual(args.get('projectId'),None if session else 'project-1')
