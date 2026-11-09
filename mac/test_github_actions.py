import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import github_actions as gh
import git_actions as git


class GitHubTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.repo = self.root/'project'; self.repo.mkdir()
        git.setup(self.repo,'init',{})

    def tearDown(self):
        self.temp.cleanup()

    def test_invalid_remote_input_never_reaches_api(self):
        for name in ['https://secret@github.com/me/repo','../../file','--config/x','https://github.com/me/repo?q=token','me/..']:
            with self.assertRaises(ValueError): gh.repo_id(name)
        self.assertEqual(gh.repo_id('git@github.com:me/repo.git'),'me/repo')

    def test_create_requires_exact_account_and_never_pushes(self):
        calls=[]
        def api(endpoint,method='GET',payload=None):
            calls.append((endpoint,method,payload))
            if endpoint=='user': return {'login':'tester'}
            return {'full_name':'tester/project','clone_url':'https://github.com/tester/project.git'}
        body={'name':'project','private':True,'confirm':'tester/project'}
        with patch.object(gh,'api',side_effect=api):
            with self.assertRaisesRegex(ValueError,'Review'): gh.create(self.repo,{**body,'confirm':'other/project'})
            gh.create(self.repo,body)
            with self.assertRaises(ValueError): gh.create(self.repo,body)
        self.assertEqual([c[1] for c in calls].count('POST'),1)
        self.assertFalse(calls[-1][2]['auto_init'])
        self.assertEqual(git.git(self.repo,'remote','get-url','origin')[0],'https://github.com/tester/project.git')
        self.assertFalse(git.setup_status(self.repo)['has_commit'])

    def test_visibility_and_repository_identity_must_be_confirmed(self):
        repo={'id':10,'full_name':'tester/project','private':True,'permissions':{'admin':True}}
        body={'repo_id':10,'confirm':'tester/project','private':False,'description':'Test'}
        with patch.object(gh,'remote_repo',return_value='tester/project'), patch.object(gh,'repository',return_value=repo),patch.object(gh,'api') as api:
            with self.assertRaisesRegex(ValueError,'visibility'): gh.edit(self.repo,body)
            with self.assertRaisesRegex(ValueError,'changed'): gh.edit(self.repo,{**body,'repo_id':11})
            api.assert_not_called()
            gh.edit(self.repo,{**body,'confirm_visibility':'public'})
            self.assertFalse(api.call_args.args[2]['private'])

    def test_split_fetch_push_destinations_rejected(self):
        git.git(self.repo,'remote','add','origin','https://github.com/tester/a.git')
        git.git(self.repo,'remote','set-url','--push','origin','https://github.com/tester/b.git')
        with self.assertRaisesRegex(ValueError,'different'): gh.remote_repo(self.repo)
        git.git(self.repo,'remote','set-url','--add','--push','origin','https://github.com/tester/c.git')
        with self.assertRaisesRegex(ValueError,'multiple'): gh.remote_repo(self.repo)

    def test_clone_does_not_overwrite_or_nest_repositories(self):
        existing=self.root/'existing'; existing.mkdir(); (existing/'keep').write_text('keep')
        with self.assertRaisesRegex(ValueError,'already exists'):gh.clone(self.root,{'repo':'tester/repo','name':'existing'})
        self.assertEqual((existing/'keep').read_text(),'keep')
        with self.assertRaisesRegex(ValueError,'outside'):gh.clone(self.repo,{'repo':'tester/repo','name':'nested'})
        self.assertFalse((self.repo/'nested').exists())
        for name in ['../escape','.hidden','a/b','bad\nname']:
            with self.assertRaises(ValueError): gh.clone(self.root,{'repo':'tester/repo','name':name})

    def test_clone_preserves_partial_output_on_failure(self):
        original=git.git
        def run(root,*args,**kwargs):
            if args[0]=='clone':
                (Path(args[-1])/'partial').write_text('partial')
                raise ValueError('Network unavailable')
            return original(root,*args,**kwargs)
        with patch.object(git,'git',side_effect=run):
            with self.assertRaises(ValueError): gh.clone(self.root,{'repo':'tester/repo','name':'new'})
        self.assertTrue((self.root/'new/partial').exists())

    def test_auth_error_never_includes_raw_cli_output(self):
        from subprocess import CompletedProcess
        with patch.object(gh,'has_credentials',return_value=True),patch.object(gh,'binary',return_value='gh'),patch.object(gh.subprocess,'run',return_value=CompletedProcess([],1,'','secret-token failed')):
            result=gh.account()
        self.assertFalse(result['connected']);self.assertNotIn('secret-token',result['message'])

    def test_account_distinguishes_sign_in_rate_limit_and_network(self):
        from subprocess import CompletedProcess, TimeoutExpired
        for stderr,state in [('To get started run: gh auth login','not_signed_in'),
                             ('HTTP 401: Bad credentials','auth_required'),
                             ('HTTP 403: API rate limit exceeded','rate_limited'),
                             ('HTTP 403: forbidden','permission_denied')]:
            with patch.object(gh,'has_credentials',return_value=True),patch.object(gh,'binary',return_value='gh'),patch.object(gh.subprocess,'run',return_value=CompletedProcess([],1,'',stderr)):
                self.assertEqual(gh.account()['state'],state)
        with patch.object(gh,'has_credentials',return_value=True),patch.object(gh,'binary',return_value='gh'),patch.object(gh.subprocess,'run',side_effect=TimeoutExpired('gh',35)):
            self.assertEqual(gh.account()['state'],'network_error')

    def test_missing_local_login_does_not_make_unauthenticated_api_requests(self):
        with patch.object(gh,'has_credentials',return_value=False),patch.object(gh,'api') as api:
            self.assertEqual(gh.account()['state'],'not_signed_in')
            api.assert_not_called()

    def test_device_authorization_exposes_only_code_and_login(self):
        import io
        from unittest.mock import MagicMock
        class ImmediateThread:
            def __init__(self,target,**kwargs):self.target=target
            def start(self):self.target()
        process=MagicMock()
        process.stdout=io.StringIO('First copy your one-time code: ABCD-EFGH\nOpen this URL: https://github.com/login/device\nAuthentication complete.\n')
        process.wait.return_value=0
        gh.AUTH.clear();gh.AUTH.update(state='idle')
        with patch.object(gh,'binary',return_value='gh'),patch.object(gh.subprocess,'Popen',return_value=process) as popen,patch.object(gh.threading,'Thread',ImmediateThread),patch.object(gh.threading,'Timer'),patch.object(gh,'gh') as cli,patch.object(gh,'api',return_value={'login':'tester'}):
            result=gh.login()
        self.assertEqual(result,{'state':'connected','login':'tester'})
        self.assertEqual(popen.call_args.kwargs['stdin'],gh.subprocess.DEVNULL)
        cli.assert_called_once_with('auth','setup-git','--hostname','github.com')
        self.assertNotIn('code',result)


if __name__=='__main__':unittest.main()
