"""GitHub controls using the user's Mac GitHub CLI credentials.

Only the OAuth device code reaches the browser, never an access token.
Mutations are explicit actions; opening this panel performs only reads.
"""
import json
import os
import re
import shutil
import subprocess
import threading
from pathlib import Path

import git_actions

AUTH_LOCK = threading.RLock()
AUTH = {'state': 'idle'}


class GitHubError(ValueError):
    def __init__(self, state, message):
        super().__init__(message)
        self.state = state


def binary():
    local = Path.home()/'.local/bin/gh'
    result = str(local) if local.is_file() else shutil.which('gh')
    if not result:
        raise ValueError('GitHub CLI is not installed on this Mac.')
    return result


def environment():
    return {**os.environ, 'GH_HOST': 'github.com', 'GH_PROMPT_DISABLED': '1',
            'GH_PAGER': 'cat', 'NO_COLOR': '1', 'GH_BROWSER': '/usr/bin/true',
            'PATH': f"{Path.home()/'.local/bin'}:{os.environ.get('PATH','')}"}


def gh(*args, payload=None, timeout=35):
    try:
        proc = subprocess.run([binary(), *args], input=json.dumps(payload) if payload is not None else None,
                              capture_output=True, text=True, timeout=timeout, env=environment())
    except subprocess.TimeoutExpired:
        raise GitHubError('network_error', 'The Mac request to GitHub timed out. Check the Mac network, then check the operation status before retrying.') from None
    if proc.returncode:
        # Never return raw CLI output, which can include credentials.
        error = proc.stderr.lower()
        if 'gh auth login' in error or 'not logged' in error:
            raise GitHubError('not_signed_in', 'GitHub is not signed in on this Mac. Connect GitHub to enable automatic repository management.')
        if '401' in error or 'bad credentials' in error:
            raise GitHubError('auth_required', 'The Mac GitHub authorization expired or was revoked. Connect GitHub again.')
        if 'rate limit' in error or '429' in error:
            raise GitHubError('rate_limited', 'GitHub has temporarily limited API requests from the Mac. You can use the GitHub website while waiting.')
        if '422' in error or 'already exists' in error:
            raise ValueError('GitHub could not accept these settings. The repository name may already exist; choose it from Existing repository instead.')
        if '403' in error:
            raise GitHubError('permission_denied', 'GitHub denied this action. Check repository permissions or organization restrictions.')
        if '404' in error:
            raise ValueError('Repository not found, or this GitHub account does not have access.')
        raise GitHubError('unavailable', 'The Mac could not complete this GitHub request. Check its network and GitHub authorization.')
    return proc.stdout.strip()


def api(endpoint, method='GET', payload=None):
    args = ['api', '--hostname', 'github.com', '--method', method, endpoint]
    if payload is not None:
        args += ['--input', '-']
    raw = gh(*args, payload=payload)
    return json.loads(raw) if raw else {}


def has_credentials():
    # gh api may send unauthenticated requests. Check local credential presence
    # first, discarding the credential itself instead of exposing it to Python/UI.
    try:
        result = subprocess.run([binary(), 'auth', 'token', '--hostname', 'github.com'],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                timeout=8, env=environment())
        return result.returncode == 0
    except subprocess.TimeoutExpired:
        raise GitHubError('auth_required', 'Could not read the Mac GitHub credentials. Unlock the Mac and retry.') from None


def account():
    try:
        if not has_credentials():
            return {'connected': False, 'state': 'not_signed_in', 'message': 'GitHub is not signed in on this Mac. Connect GitHub to enable automatic repository management.'}
        user = api('user')
        return {'connected': True, 'login': user['login']}
    except GitHubError as exc:
        return {'connected': False, 'state': exc.state, 'message': str(exc)}
    except ValueError as exc:
        return {'connected': False, 'message': str(exc)}


def auth_status():
    with AUTH_LOCK:
        return dict(AUTH)


def login():
    with AUTH_LOCK:
        if AUTH['state'] in {'starting', 'waiting'}:
            return dict(AUTH)
        executable = binary()
        AUTH.clear(); AUTH.update(state='starting')

        def worker():
            proc = None
            try:
                proc = subprocess.Popen([executable, 'auth', 'login', '--hostname', 'github.com',
                                         '--git-protocol', 'https', '--web', '--scopes', 'workflow'],
                                        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                        text=True, env=environment())
                # Non-interactive CLI flow prints a device code without pausing
                # for Enter. The user opens GitHub from the phone.
                startup_timer = threading.Timer(45, proc.terminate)
                timer = threading.Timer(900, proc.terminate)
                startup_timer.daemon = timer.daemon = True
                startup_timer.start()
                code_received = False
                try:
                    for line in proc.stdout:
                        match = re.search(r'one-time code:\s*([A-Z0-9]{4}-[A-Z0-9]{4})', line)
                        if match:
                            if not code_received:
                                code_received = True
                                startup_timer.cancel()
                                timer.start()
                            with AUTH_LOCK:
                                AUTH.update(state='waiting', code=match.group(1), url='https://github.com/login/device')
                    result = proc.wait(timeout=10)
                finally:
                    startup_timer.cancel(); timer.cancel(); proc.stdout.close()
                if result:
                    raise ValueError('GitHub authorization was cancelled, expired, or could not connect. Try again.')
                # Git credential helper is scoped to github.com by the official CLI.
                gh('auth', 'setup-git', '--hostname', 'github.com')
                user = api('user')
                with AUTH_LOCK:
                    AUTH.clear(); AUTH.update(state='connected', login=user['login'])
            except Exception:
                if proc and proc.poll() is None:
                    proc.kill(); proc.wait()
                with AUTH_LOCK:
                    message = ('The Mac could not obtain a GitHub authorization code. Check the Mac network or use Open GitHub below.'
                               if AUTH.get('state') == 'starting' else 'GitHub authorization was not completed. The code may have expired; connect again to get a new code.')
                    AUTH.clear(); AUTH.update(state='error', message=message)
        threading.Thread(target=worker, daemon=True).start()
        return dict(AUTH)


def repo_id(value):
    if not isinstance(value, str):
        raise ValueError('Choose a GitHub repository.')
    value = re.sub(r'^(https://github\.com/|git@github\.com:)', '', value).removesuffix('.git')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+', value) or value.split('/')[1] in {'.','..'}:
        raise ValueError('Use owner/repository or a GitHub repository URL.')
    return value


def repository(value):
    data = api('repos/'+repo_id(value))
    return {key:data.get(key) for key in ('id','full_name','name','description','private','html_url','clone_url','default_branch','archived','permissions')}


def repositories(page=1):
    if not isinstance(page,int) or not 1 <= page <= 100:
        raise ValueError('Invalid repository page.')
    data = api(f'user/repos?per_page=30&page={page}&sort=updated&affiliation=owner,collaborator,organization_member')
    return {'repos': [{'name':r['full_name'], 'private':r['private'], 'url':r['clone_url']} for r in data],
            'page':page, 'has_more':len(data)==30}


def remote_repo(workspace):
    state = git_actions.setup_status(workspace)
    if not state.get('is_git') or state.get('in_parent') or len(state.get('remotes',[])) != 1:
        raise ValueError('Open a repository root with exactly one GitHub remote.')
    remote = state['remotes'][0]
    if len(git_actions.git(workspace,'remote','get-url','--push','--all',remote['name'])[0].splitlines()) != 1:
        raise ValueError('This remote has multiple destinations. Review its Git configuration first.')
    # Require fetch and push destinations to agree before changing cloud settings.
    fetch = git_actions.git(workspace,'remote','get-url',remote['name'])[0]
    identifier = repo_id(remote['url'])
    if repo_id(fetch).lower() != identifier.lower():
        raise ValueError('Fetch and push use different repositories. Review the remote configuration first.')
    return identifier


def create(workspace, body):
    with git_actions.LOCK:
        state = git_actions.setup_status(workspace)
        if not state.get('is_git') or state.get('in_parent') or state.get('remotes'):
            raise ValueError('Initialize this project first. A project with an existing remote cannot create another here.')
        name = body.get('name','')
        if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',name) or name in {'.','..'}:
            raise ValueError('Use letters, numbers, dots, dashes or underscores for the repository name.')
        user = api('user')['login']
        if body.get('confirm') != f'{user}/{name}':
            raise ValueError('Review the GitHub account and repository name before creating.')
        private = body.get('private')
        if not isinstance(private,bool):
            raise ValueError('Choose Private or Public.')
        description = valid_description(body.get('description',''))
        data = api('user/repos','POST',{'name':name,'private':private,'description':description,'auto_init':False})
        try:
            git_actions.git(workspace,'remote','add','origin',data['clone_url'])
        except ValueError:
            raise ValueError(f"Created {user}/{name}, but could not link the Mac folder. Use Existing repository to connect it; do not create it again.") from None
        return {'created':data['full_name']}


def valid_description(value):
    if not isinstance(value,str) or len(value)>350 or any(ord(c)<32 for c in value):
        raise ValueError('Description must be one line, up to 350 characters.')
    return value


def edit(workspace, body):
    with git_actions.LOCK:
        identifier = remote_repo(workspace)
        current = repository(identifier)
        if body.get('repo_id') != current['id'] or body.get('confirm') != current['full_name']:
            raise ValueError('Repository changed. Reload its settings and review them again.')
        if not (current.get('permissions') or {}).get('admin'):
            raise ValueError('Only a repository administrator can change these settings.')
        private = body.get('private')
        if not isinstance(private,bool):
            raise ValueError('Choose Private or Public.')
        if private != current['private'] and body.get('confirm_visibility') != ('private' if private else 'public'):
            raise ValueError('Review and confirm the visibility change.')
        api('repos/'+identifier,'PATCH',{'description':valid_description(body.get('description','')),'private':private})
        return {'updated':identifier}


def clone(parent, body):
    identifier = repo_id(body.get('repo'))
    name = body.get('name','')
    if not isinstance(name,str) or not name.strip() or name!=name.strip() or name.startswith('.') or len(name)>120 or any(c in name for c in '/\\:') or any(ord(c)<32 for c in name):
        raise ValueError('Choose a new folder name without slashes or leading dots.')
    parent = Path(parent).resolve(strict=True)
    if git_actions.setup_status(parent).get('is_git'):
        raise ValueError('Choose a destination outside another Git repository.')
    target = parent/name
    # mkdir is exclusive: never reuse or overwrite a pre-existing folder.
    try:
        target.mkdir(mode=0o700)
    except FileExistsError:
        raise ValueError('This folder already exists. Choose a different name, or open the existing Mac project.') from None
    try:
        git_actions.git(parent,'clone','--','https://github.com/'+identifier+'.git',str(target),timeout=180)
    except Exception:
        # Remove only an empty destination; preserve any partial clone for inspection.
        try: target.rmdir()
        except OSError: pass
        raise
    return str(target)
