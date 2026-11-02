import subprocess
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import git_actions as actions


class PushTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.base=Path(self.temp.name).resolve();self.repo=self.base/'repo';self.remote=self.base/'remote.git'
        self.repo.mkdir()
        self.run_git(self.repo,'init','-b','main')
        self.run_git(self.base,'init','--bare',str(self.remote))
        self.run_git(self.repo,'config','user.name','Test')
        self.run_git(self.repo,'config','user.email','test@example.invalid')
        self.run_git(self.repo,'remote','add','origin',str(self.remote))
        self.commit('one')
        actions.PLANS.clear()

    def tearDown(self):self.temp.cleanup();actions.PLANS.clear()

    def run_git(self,root,*args):
        return subprocess.run(['git','-C',str(root),*args],check=True,capture_output=True,text=True).stdout.strip()

    def commit(self,text):
        (self.repo/'code.txt').write_text(text)
        self.run_git(self.repo,'add','code.txt');self.run_git(self.repo,'commit','-m',text)

    def test_new_branch_preview_and_push_only_to_local_bare_remote(self):
        plan=actions.preview(self.repo)
        self.assertEqual(plan['branch'],'main');self.assertEqual(plan['target'],'main')
        self.assertEqual(plan['count'],1);self.assertTrue(plan['new_branch'])
        self.assertEqual(self.run_git(self.remote,'show-ref','--heads') if (self.remote/'refs/heads/main').exists() else '', '')
        result=actions.push(self.repo,plan['token']);self.assertTrue(result['ok'])
        self.assertEqual(self.run_git(self.remote,'rev-parse','refs/heads/main'),plan['head'])
        self.assertEqual(actions.preview(self.repo)['count'],0)
        with self.assertRaisesRegex(ValueError,'expired'):actions.push(self.repo,plan['token'])

    def test_head_change_blocks_stale_preview(self):
        plan=actions.preview(self.repo);self.commit('two')
        with self.assertRaisesRegex(ValueError,'changed after preview'):actions.push(self.repo,plan['token'])
        self.assertFalse((self.remote/'refs/heads/main').exists())

    def test_dirty_detached_missing_and_ambiguous_remote(self):
        (self.repo/'untracked.txt').write_text('not committed')
        with self.assertRaisesRegex(ValueError,'uncommitted'):actions.preview(self.repo)
        (self.repo/'untracked.txt').unlink()
        self.run_git(self.repo,'checkout','--detach')
        with self.assertRaisesRegex(ValueError,'Detached'):actions.preview(self.repo)
        self.run_git(self.repo,'checkout','main')
        self.run_git(self.repo,'remote','add','second',str(self.remote))
        with self.assertRaisesRegex(ValueError,'unambiguous'):actions.preview(self.repo)
        with self.assertRaisesRegex(ValueError,'not in a Git'):actions.preview(self.base)

    def test_upstream_target_used_and_remote_change_blocks_push(self):
        self.run_git(self.repo,'config','branch.main.remote','origin')
        self.run_git(self.repo,'config','branch.main.merge','refs/heads/review')
        plan=actions.preview(self.repo);self.assertEqual(plan['target'],'review')
        actions.push(self.repo,plan['token']);self.commit('two')
        plan=actions.preview(self.repo)
        self.run_git(self.repo,'push','origin','HEAD:review')
        with self.assertRaisesRegex(ValueError,'changed after preview'):actions.push(self.repo,plan['token'])

    def test_divergence_and_wrong_project_are_rejected(self):
        plan=actions.preview(self.repo)
        with self.assertRaisesRegex(ValueError,'project changed'):actions.push(self.base,plan['token'])
        plan=actions.preview(self.repo);actions.push(self.repo,plan['token'])
        first=self.run_git(self.repo,'rev-parse','HEAD');self.commit('remote advance')
        self.run_git(self.repo,'push','origin','HEAD:main')
        self.run_git(self.repo,'checkout','-b','different',first);self.commit('local branch')
        self.run_git(self.repo,'config','branch.different.remote','origin')
        self.run_git(self.repo,'config','branch.different.merge','refs/heads/main')
        with self.assertRaisesRegex(ValueError,'diverged'):actions.preview(self.repo)

    def test_url_credentials_are_not_in_preview_display(self):
        self.assertEqual(actions.display_url('https://user:secret@example.com/repo.git?token=secret'), 'https://example.com/repo.git')


class SetupTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name).resolve()/'My New Project';self.root.mkdir()
    def tearDown(self):self.temp.cleanup()
    def test_init_preserves_files_excludes_secrets_and_creates_no_commit(self):
        (self.root/'.env').write_text('secret=example')
        state=actions.setup(self.root,'status',{})
        self.assertFalse(state['is_git']);self.assertEqual(state['suggested_name'],'my-new-project')
        state=actions.setup(self.root,'init',{})
        self.assertEqual(state['branch'],'main');self.assertFalse(state['has_commit'])
        self.assertEqual(actions.git(self.root,'check-ignore','.env')[0],'.env')
        self.assertEqual(actions.git(self.root,'diff','--cached','--name-only')[0],'')
        with self.assertRaisesRegex(ValueError,'already belongs'):actions.setup(self.root,'init',{})
    def test_existing_ignore_and_parent_repo_preserved(self):
        (self.root/'.gitignore').write_text('custom/\n')
        actions.setup(self.root,'init',{})
        self.assertEqual((self.root/'.gitignore').read_text(),'custom/\n')
        child=self.root/'child';child.mkdir()
        self.assertTrue(actions.setup(child,'status',{})['in_parent'])
        with self.assertRaisesRegex(ValueError,'already belongs'):actions.setup(child,'init',{})
        with self.assertRaisesRegex(ValueError,'repository root'):actions.setup(child,'identity',{'name':'Test','email':'test@example.com'})
        self.assertFalse((child/'.git').exists())
    def test_identity_is_local_and_validated(self):
        actions.setup(self.root,'init',{})
        state=actions.setup(self.root,'identity',{'name':'Test Author','email':'test@example.com'})
        self.assertEqual(state['name'],'Test Author')
        self.assertEqual(actions.git(self.root,'config','--local','user.email')[0],'test@example.com')
        with self.assertRaises(ValueError):actions.setup(self.root,'identity',{'name':'bad\nname','email':'test@example.com'})
    def test_connect_validation_empty_remote_and_no_overwrite(self):
        actions.setup(self.root,'init',{})
        for url in ['https://secret@github.com/user/repo','https://github.com/user/repo?key=secret','file:///tmp/repo','--upload-pack=bad']:
            with self.assertRaises(ValueError):actions.setup(self.root,'connect',{'url':url})
        original=actions.git
        def fake_git(root,*args,**kwargs):
            if args[0]=='ls-remote':return '',0
            return original(root,*args,**kwargs)
        with patch.object(actions,'git',side_effect=fake_git):
            state=actions.setup(self.root,'connect',{'url':'https://github.com/test/new-project.git'})
        self.assertEqual(state['remotes'][0]['name'],'origin')
        with self.assertRaisesRegex(ValueError,'already configured'):actions.setup(self.root,'connect',{'url':'https://github.com/test/other.git'})
    def test_nonempty_remote_not_connected(self):
        actions.setup(self.root,'init',{});original=actions.git
        def fake_git(root,*args,**kwargs):
            if args[0]=='ls-remote':return 'abcdef\tHEAD',0
            return original(root,*args,**kwargs)
        with patch.object(actions,'git',side_effect=fake_git):
            with self.assertRaisesRegex(ValueError,'already contains history'):actions.setup(self.root,'connect',{'url':'git@github.com:test/existing.git'})
        self.assertEqual(actions.git(self.root,'remote')[0],'')

if __name__=='__main__':unittest.main()
