import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import app


class WorkspacesTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.desktop = self.root / "Desktop"
        self.desktop.mkdir()
        self.other = self.root / "Documents" / "Project with spaces"
        self.other.mkdir(parents=True)
        self.patches = [patch.object(app, "DB_PATH", self.root / "jobs.db"),
                        patch.object(app, "JOBS", {}),
                        patch.object(app, "REPO", self.desktop),
                        patch.object(app, "CONTROL_REPO", self.desktop),
                        patch.object(app, "WORKSPACE_ROOTS", [self.desktop])]
        for item in self.patches:
            item.start()
        app.db_init()

    def tearDown(self):
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def test_explicit_registration_persists_and_allows_only_chosen_tree(self):
        with self.assertRaises(ValueError):
            app.resolve_workspace(str(self.other))
        result = app.register_workspace(str(self.other))
        self.assertTrue(result["writable"])
        self.assertEqual(result["id"], str(self.other))
        app.db_init()
        self.assertEqual(app.resolve_workspace(str(self.other)), self.other)
        self.assertIn(str(self.other), [item["id"] for item in app.workspaces()])
        with self.assertRaises(ValueError):
            app.resolve_workspace(str(self.other.parent))
        command, _ = app.execution_request("codex", self.other, [], "hello")
        self.assertIn("--skip-git-repo-check", command)
        self.assertIn("danger-full-access", command)

    def test_invalid_path_and_non_directory_do_not_register(self):
        for value in ("", "relative/path", str(self.root / "missing"), str(app.DB_PATH)):
            with self.assertRaises(ValueError):
                app.register_workspace(value)
        self.assertEqual(app.registered_workspaces(), [])

    def test_listed_non_git_project_works_for_new_and_resumed_chats(self):
        project = self.desktop / "Listed project"
        project.mkdir()
        app.JOBS['legacy'] = {'workspace':str(project), 'state':'succeeded'}
        self.assertIn(str(project), [item["id"] for item in app.workspaces()])
        self.assertNotIn(project, app.registered_workspaces())
        workdir = app.resolve_workspace(str(project))
        for history in ([], [{"provider": "codex", "session_id": "existing-session"}]):
            command, _ = app.execution_request("codex", workdir, history, "hello")
            self.assertIn("--skip-git-repo-check", command)
            self.assertIn("danger-full-access", command)
            self.assertIn('approval_policy="never"', command)
            self.assertNotIn("--dangerously-bypass-approvals-and-sandbox", command)
            if history:
                self.assertLess(command.index("resume"), command.index("--skip-git-repo-check"))

    def test_registered_project_child_works_without_separate_registration(self):
        app.register_workspace(str(self.other))
        child = self.other / "experiments"
        child.mkdir()
        workdir = app.resolve_workspace(str(child))
        self.assertNotIn(workdir, app.registered_workspaces())
        command, _ = app.execution_request("codex", workdir, [], "hello")
        self.assertIn("--skip-git-repo-check", command)

    def test_remove_project_hides_only_group_and_can_be_restored(self):
        app.register_workspace(str(self.other))
        file = self.other / 'keep.txt'
        file.write_text('keep')
        app.JOBS['history'] = {'workspace':str(self.other), 'state':'succeeded'}
        app.remove_workspace(str(self.other))
        self.assertNotIn(str(self.other), [item['id'] for item in app.workspaces()])
        self.assertIn(str(self.other), app.hidden_workspaces())
        self.assertIn('history', app.JOBS)
        self.assertEqual(file.read_text(), 'keep')
        self.assertEqual(app.resolve_workspace(str(self.other)),self.other)
        app.register_workspace(str(self.other))
        self.assertIn(str(self.other),[item['id'] for item in app.workspaces()])

    def test_remove_running_project_is_rejected(self):
        app.JOBS['active'] = {'workspace':str(self.other), 'state':'running'}
        with self.assertRaisesRegex(ValueError,'running'):
            app.remove_workspace(str(self.other))
        self.assertEqual(app.hidden_workspaces(), [])

    def test_project_rename_and_pin_persist_without_changing_directory(self):
        app.register_workspace(str(self.other))
        app.JOBS['existing']={'workspace':str(self.other),'state':'succeeded'}
        original=self.other/'original.txt'
        original.write_text('untouched')
        result=app.update_workspace({'path':str(self.other),'name':'Research','pinned':True})
        self.assertEqual(result['name'],'Research')
        self.assertTrue(result['pinned'])
        self.assertEqual(app.workspace_settings()[str(self.other)],result)
        self.assertEqual(app.workspaces()[0]['name'],'Research')
        self.assertEqual(original.read_text(),'untouched')
        self.assertEqual(app.JOBS['existing']['workspace'],str(self.other))
        app.update_workspace({'path':str(self.other),'pinned':False})
        self.assertEqual(app.workspace_settings()[str(self.other)]['name'],'Research')
        self.assertFalse(app.workspace_settings()[str(self.other)]['pinned'])
        app.remove_workspace(str(self.other))
        app.register_workspace(str(self.other))
        self.assertEqual(app.workspaces()[0]['name'],'Research')

    def test_remove_project_chats_is_global_and_persistent_without_deleting_files(self):
        app.register_workspace(str(self.other))
        for job_id, workspace in [('first',str(self.other)),('second',str(self.other)),('keep','general')]:
            app.JOBS[job_id]={'id':job_id,'workspace':workspace,'state':'succeeded','turns':[]}
            app.persist(job_id)
        original=self.other/'keep.txt'
        original.write_text('project contents')
        app.remove_workspace(str(self.other),delete_chats=True)
        self.assertEqual(set(app.JOBS),{'keep'})
        app.JOBS.clear();app.db_init()
        self.assertEqual(set(app.JOBS),{'keep'})
        app.register_workspace(str(self.other))
        self.assertEqual(set(app.JOBS),{'keep'},'Reopening a project must not restore deleted chats')
        self.assertEqual(original.read_text(),'project contents')

    def test_invalid_project_settings_do_not_write(self):
        app.register_workspace(str(self.other))
        for update in ({'name':''},{'name':'a\nb'},{'name':'x'*81},{'pinned':'true'},{}):
            with self.assertRaises(ValueError):
                app.update_workspace({'path':str(self.other),**update})
        with self.assertRaises(ValueError):
            app.update_workspace({'path':str(self.root/'unknown'),'name':'No'})
        self.assertEqual(app.workspace_settings(),{})

    def test_folder_rename_moves_files_and_migrates_nested_history(self):
        app.register_workspace(str(self.other))
        child=self.other/'child';child.mkdir()
        app.register_workspace(str(child))
        (self.other/'keep.txt').write_text('keep')
        app.update_workspace({'path':str(self.other),'name':'Alias','pinned':True})
        app.update_workspace({'path':str(child),'name':'Child alias'})
        app.JOBS['old']={'id':'old','workspace':str(child),'state':'succeeded','turns':[]}
        app.persist('old')
        app.remove_workspace(str(child))
        result=app.rename_workspace_folder({'path':str(self.other),'name':'New folder'})
        target=self.other.with_name('New folder')
        self.assertEqual(result['path'],str(target))
        self.assertFalse(self.other.exists())
        self.assertEqual((target/'keep.txt').read_text(),'keep')
        self.assertEqual(app.JOBS['old']['workspace'],str(target/'child'))
        self.assertIn(str(target/'child'),app.hidden_workspaces())
        self.assertEqual(app.workspace_settings()[str(target)]['name'],'New folder')
        self.assertTrue(app.workspace_settings()[str(target)]['pinned'])
        self.assertEqual(app.workspace_settings()[str(target/'child')]['name'],'Child alias')
        app.JOBS.clear();app.db_init()
        self.assertEqual(app.JOBS['old']['workspace'],str(target/'child'))
        self.assertEqual(app.resolve_workspace(str(target)),target)

    def test_folder_rename_rejects_busy_collision_and_unsafe_paths(self):
        app.register_workspace(str(self.other))
        for name in ('../outside','a/b','.hidden','a:b',' New',''):
            with self.assertRaises(ValueError):app.rename_workspace_folder({'path':str(self.other),'name':name})
        target=self.other.with_name('Existing');target.mkdir()
        with self.assertRaisesRegex(ValueError,'already exists'):app.rename_workspace_folder({'path':str(self.other),'name':'Existing'})
        app.JOBS['active']={'workspace':str(self.other/'child'),'state':'running'}
        with self.assertRaisesRegex(ValueError,'running'):app.rename_workspace_folder({'path':str(self.other),'name':'Renamed'})
        self.assertTrue(self.other.exists());self.assertTrue(target.exists())
        app.register_workspace(str(self.desktop))
        with self.assertRaisesRegex(ValueError,'stop the Mac service'):app.rename_workspace_folder({'path':str(self.desktop),'name':'Moved'})

    def test_folder_rename_failure_preserves_registry(self):
        app.register_workspace(str(self.other))
        with patch.object(app,'rename_directory_exclusive',side_effect=PermissionError('denied')):
            with self.assertRaises(PermissionError):app.rename_workspace_folder({'path':str(self.other),'name':'Moved'})
        self.assertEqual(app.registered_workspaces(),[self.other])
        self.assertTrue(self.other.exists())

    def test_exclusive_directory_move_never_overwrites(self):
        target=self.other.with_name('Existing');target.mkdir()
        with self.assertRaises(OSError):app.rename_directory_exclusive(self.other,target)
        self.assertTrue(self.other.exists());self.assertTrue(target.exists())

    def test_symlink_is_canonicalized_and_duplicates_are_merged(self):
        alias = self.root / "alias"
        alias.symlink_to(self.other, target_is_directory=True)
        app.register_workspace(str(alias))
        app.register_workspace(str(self.other))
        self.assertEqual(app.registered_workspaces(), [self.other])

    def test_protected_folder_reports_reason_before_rename(self):
        app.register_workspace(str(self.other))
        with patch.object(app,'CONTROL_REPO',self.other):
            record=next(item for item in app.workspaces() if item['id']==str(self.other))
            self.assertIn('Rename display name',record['rename_blocked'])
            with self.assertRaisesRegex(ValueError,'stop the Mac service'):
                app.rename_workspace_folder({'path':str(self.other),'name':'Moved'})
        self.assertTrue(self.other.exists())
        self.assertEqual(app.folder_rename_reason(self.other),'')

    def test_read_only_folder_is_reported(self):
        with patch.object(app.os, "access", side_effect=[True, False]):
            self.assertFalse(app.register_workspace(str(self.other))["writable"])


if __name__ == "__main__":
    unittest.main()
