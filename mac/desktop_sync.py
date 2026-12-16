"""Register web projects and their Codex threads through the local app-server."""
import hashlib
import threading
from pathlib import Path


class DesktopProjects:
    def __init__(self, library):
        self.library = library
        self.lock = threading.Lock()

    @staticmethod
    def index(client):
        roots = {}
        cursor = None
        while True:
            page = client.request('project/list', {'cursor':cursor, 'limit':100}, timeout=8)
            for project in page['data']:
                for root in project['roots']:
                    roots.setdefault(str(Path(root['path']).resolve()), project['id'])
            cursor = page.get('nextCursor')
            if not cursor:
                return roots

    @staticmethod
    def ensure(client, roots, path):
        if path not in roots:
            key = hashlib.sha256(path.encode()).hexdigest()
            project = client.request('project/create', {'name':Path(path).name, 'roots':[{'path':path}],
                'idempotencyKey':'agent-workspace-'+key}, timeout=8)['project']
            roots[path] = project['id']
        return roots[path]

    def project_for(self, client, path):
        with self.lock:
            return self.ensure(client, self.index(client), path)

    def reconcile(self, projects):
        """Attach existing web threads only. Preserve desktop assignments and IDs."""
        errors = 0
        with self.lock, self.library.connection() as client:
            roots = self.index(client)
            for path, thread_ids in projects.items():
                if path not in roots and not Path(path).is_dir():
                    continue
                try:
                    project_id = self.ensure(client, roots, path)
                except (OSError, ValueError):
                    errors += 1
                    continue
                # ID-matched lists include old compressed rollouts, with no message hydration.
                ids = sorted(thread_ids)
                for offset in range(0, len(ids), 100):
                    cursor = None
                    while True:
                        page = client.request('thread/list', {'cursor':cursor,
                            'limit':100, 'includedThreadIds':ids[offset:offset+100],
                            'archived':False, 'currentAccountOnly':True, 'modelProviders':[],
                            'sourceKinds':['cli','vscode','exec']}, timeout=8)
                        for thread in page['data']:
                            if thread.get('projectId') or str(Path(thread['cwd']).resolve()) != path:
                                continue
                            try:
                                result = client.request('thread/metadata/update', {
                                    'threadId':thread['id'],'projectId':project_id}, timeout=8)
                                if result['thread'].get('projectId') != project_id:
                                    errors += 1
                            except (OSError, ValueError):
                                errors += 1
                        cursor = page.get('nextCursor')
                        if not cursor:
                            break
        return errors
