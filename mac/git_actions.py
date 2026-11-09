"""Reviewable Git push plans bound to one repository, branch and commit."""
import hashlib
import json
import os
import re
import secrets
import subprocess
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

LOCK = threading.RLock()
PLANS = {}


def git(root, *args, allowed=(0,), timeout=30):
    env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'Never'}
    env.setdefault('GIT_SSH_COMMAND', 'ssh -o BatchMode=yes -o ConnectTimeout=10')
    try:
        result = subprocess.run(['git', '-C', str(root), *args], capture_output=True, text=True, env=env, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise ValueError('Git timed out. Check your Mac network and Git credentials, then preview again.') from None
    if result.returncode not in allowed:
        # Remote diagnostics may contain embedded credentials; do not return them.
        raise ValueError('Git could not complete the check. Verify repository access and Git credentials on your Mac.')
    return result.stdout.strip(), result.returncode


def display_url(url):
    if '://' in url:
        parsed = urlsplit(url)
        return urlunsplit((parsed.scheme, parsed.netloc.split('@')[-1], parsed.path, '', ''))
    return url


def setup_status(workspace):
    workspace = Path(workspace).resolve()
    root, code = git(workspace, 'rev-parse', '--show-toplevel', allowed=(0,128))
    suggested = re.sub(r'[^a-z0-9._-]+', '-', workspace.name.lower()).strip('-._') or 'my-project'
    if code:
        return {'is_git': False, 'root': str(workspace), 'suggested_name': suggested, 'ignore_exists': (workspace/'.gitignore').is_file()}
    root = str(Path(root).resolve())
    remotes = [{'name': name, 'url': display_url(git(root, 'remote', 'get-url', '--push', name)[0])}
               for name in git(root, 'remote')[0].splitlines()]
    return {'is_git': True, 'root': root, 'in_parent': root != str(workspace), 'suggested_name': suggested,
            'branch': git(root, 'symbolic-ref', '--quiet', '--short', 'HEAD', allowed=(0,1))[0],
            'has_commit': git(root, 'rev-parse', '--verify', 'HEAD', allowed=(0,128))[1] == 0,
            'ignore_exists': (Path(root)/'.gitignore').is_file(),
            'changed_files': len(git(root, 'status', '--porcelain')[0].splitlines()),
            'name': git(root, 'config', '--get', 'user.name', allowed=(0,1))[0],
            'email': git(root, 'config', '--get', 'user.email', allowed=(0,1))[0], 'remotes': remotes}


def setup(workspace, action, body):
    with LOCK:
        workspace = Path(workspace).resolve()
        state = setup_status(workspace)
        if action == 'status':
            return state
        if action == 'init':
            if state['is_git']:
                raise ValueError('This folder already belongs to a Git repository. No new repository was created.')
            home = Path.home().resolve()
            if workspace in {Path('/'), home, home/'Desktop', home/'Documents', home/'Downloads', home/'agent-control-plane-runtime'}:
                raise ValueError('Choose a dedicated project folder, not a home, Desktop or service folder.')
            ignore = workspace / '.gitignore'
            if ignore.is_symlink() or (ignore.exists() and not ignore.is_file()):
                raise ValueError('Review this project’s .gitignore before initializing Git.')
            # Only create defaults when absent; never rewrite a project's existing rules.
            git(workspace, 'init', '-b', 'main')
            if not ignore.exists():
                with ignore.open('x') as file:
                    file.write('# Local secrets and generated files\n.env\n.env.*\n!.env.example\n!.env.*.example\n.venv/\nvenv/\nnode_modules/\n__pycache__/\n*.py[cod]\n.pytest_cache/\n.DS_Store\n')
            return setup_status(workspace)
        if not state['is_git']:
            raise ValueError('Initialize Git first.')
        if state.get('in_parent'):
            raise ValueError('Open the repository root shown above to change its Git settings.')
        if action == 'identity':
            name, email = body.get('name'), body.get('email')
            if any(not isinstance(v,str) or not v.strip() or len(v)>254 or any(ord(c)<32 for c in v) for v in (name,email)):
                raise ValueError('Enter a commit author name and email.')
            if not re.fullmatch(r'[^\s<>@]+@[^\s<>@]+', email.strip()):
                raise ValueError('Enter a valid email, or your GitHub no-reply address.')
            git(workspace, 'config', '--local', 'user.name', name.strip())
            git(workspace, 'config', '--local', 'user.email', email.strip())
        elif action == 'connect':
            if state['remotes']:
                raise ValueError('A remote is already configured. Existing destinations are never replaced here.')
            url = body.get('url','')
            if not isinstance(url,str) or not re.fullmatch(r'(?:https://github\.com/|git@github\.com:)[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+(?:\.git)?', url):
                raise ValueError('Paste a GitHub HTTPS or SSH repository URL, without credentials or query parameters.')
            refs = git(workspace, 'ls-remote', '--', url)[0]
            if refs:
                # Existing histories need review, never an implicit merge or reset.
                raise ValueError('This remote already contains history. Use Open project → From GitHub to clone it separately, or ask Codex to compare the existing histories before connecting.')
            git(workspace, 'remote', 'add', 'origin', url)
        else:
            raise ValueError('Unknown Git setup action.')
        return setup_status(workspace)


def build_plan(workspace):
    root_text, status = git(workspace, 'rev-parse', '--show-toplevel', allowed=(0,128))
    if status:
        raise ValueError('This folder is not in a Git repository. Ask Codex to configure Git first.')
    root = str(Path(root_text).resolve())
    branch, status = git(root, 'symbolic-ref', '--quiet', '--short', 'HEAD', allowed=(0,1))
    if status:
        raise ValueError('Detached HEAD: select a local branch before pushing.')
    head, status = git(root, 'rev-parse', '--verify', 'HEAD', allowed=(0,128))
    if status:
        raise ValueError('There are no commits to push yet.')
    if git(root, 'status', '--porcelain')[0]:
        raise ValueError('There are uncommitted changes. Ask Codex to review, test and commit them first. Push never stages files.')
    for marker in ('MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply'):
        location = git(root, 'rev-parse', '--git-path', marker)[0]
        if (Path(root) / location).exists():
            raise ValueError('Finish the current Git merge, rebase or cherry-pick before pushing.')
    remote = git(root, 'config', '--get', f'branch.{branch}.remote', allowed=(0,1))[0]
    merge = git(root, 'config', '--get', f'branch.{branch}.merge', allowed=(0,1))[0]
    remotes = git(root, 'remote')[0].splitlines()
    if not remote:
        if len(remotes) != 1:
            raise ValueError('No unambiguous remote target. Ask Codex to configure this branch’s upstream first.')
        remote = remotes[0]
    if remote not in remotes:
        raise ValueError('The upstream is not a configured remote repository.')
    if merge and not merge.startswith('refs/heads/'):
        raise ValueError('The upstream does not point to a branch.')
    target = merge.removeprefix('refs/heads/') if merge else branch
    git(root, 'check-ref-format', f'refs/heads/{target}')
    urls = git(root, 'remote', 'get-url', '--push', '--all', remote)[0].splitlines()
    if len(urls) != 1:
        raise ValueError('This remote has multiple push URLs. Configure one destination before using Push.')
    url = urls[0]
    remote_lines = git(root, 'ls-remote', '--heads', '--', url, f'refs/heads/{target}')[0].splitlines()
    remote_head = next((line.split()[0] for line in remote_lines if line.split()[1] == f'refs/heads/{target}'), '')
    if remote_head:
        git(root, 'fetch', '--no-tags', '--no-recurse-submodules', '--', url, f'refs/heads/{target}')
        remote_head = git(root, 'rev-parse', 'FETCH_HEAD')[0]
        if git(root, 'merge-base', '--is-ancestor', remote_head, head, allowed=(0,1))[1]:
            raise ValueError('The remote branch is ahead or diverged. Review and reconcile it before pushing. No force push is allowed.')
    revision = f'{remote_head}..{head}' if remote_head else head
    count = int(git(root, 'rev-list', '--count', revision)[0])
    commits = git(root, 'log', '--max-count=30', '--format=%h %s', revision)[0].splitlines()
    return dict(workspace=str(Path(workspace).resolve()), root=root, branch=branch, head=head,
                remote=remote, url=url, target=target, remote_head=remote_head, count=count, commits=commits)


def fingerprint(plan):
    return hashlib.sha256(json.dumps(plan, sort_keys=True).encode()).hexdigest()


def preview(workspace):
    with LOCK:
        plan = build_plan(workspace)
        now = time.monotonic()
        for key in list(PLANS):
            if PLANS[key][0] < now:
                del PLANS[key]
        token = secrets.token_urlsafe(24)
        PLANS[token] = (now + 300, plan)
        return {**{k:v for k,v in plan.items() if k != 'url'}, 'destination':display_url(plan['url']), 'token':token,
                'new_branch':not bool(plan['remote_head']), 'protected_name':plan['target'] in {'main','master'}}


def push(workspace, token):
    with LOCK:
        entry = PLANS.pop(token, None) if isinstance(token,str) else None
        if not entry or entry[0] < time.monotonic():
            raise ValueError('Push preview expired. Check the target again.')
        plan = entry[1]
        if str(Path(workspace).resolve()) != plan['workspace']:
            raise ValueError('The selected project changed. Preview again.')
        current = build_plan(workspace)
        if fingerprint(current) != fingerprint(plan):
            raise ValueError('Repository, branch, commits or remote changed after preview. Preview again before pushing.')
        if not plan['count']:
            return {'ok':True, 'message':'Already up to date.'}
        # Explicit immutable commit and destination, never --force or implicit refspecs.
        git(plan['root'], '-c', 'push.followTags=false', '-c', 'push.recurseSubmodules=no', 'push', '--porcelain', '--no-follow-tags', '--',
            plan['url'], f"{plan['head']}:refs/heads/{plan['target']}", timeout=90)
        return {'ok':True, 'message':f"Pushed {plan['count']} commit(s) to {plan['remote']}/{plan['target']}.", 'head':plan['head']}
