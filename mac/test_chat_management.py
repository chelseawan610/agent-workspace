import json
import gzip
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
import urllib.parse
from pathlib import Path
from unittest.mock import patch

import app


class ChatManagementTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.patches = [patch.object(app, "DB_PATH", self.root / "jobs.db"),
                        patch.object(app, "JOBS", {}), patch.object(app, "CONTROL_TOKEN", "test-only")]
        for item in self.patches:
            item.start()
        app.db_init()
        app.JOBS["chat"] = {"id": "chat", "state": "succeeded", "title": "Before", "turns": []}
        app.persist("chat")
        self.file = self.root / "project.txt"
        self.file.write_text("keep project contents")
        self.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        for item in reversed(self.patches):
            item.stop()
        self.temp.cleanup()

    def request(self, method, body=None, token="test-only"):
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.server.server_port}/api/jobs/chat", method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=3) as response:
                return response.status, json.load(response)
        except urllib.error.HTTPError as error:
            return error.code, json.load(error)

    def test_rename_delete_persist_without_touching_project(self):
        self.assertEqual(self.request("PATCH", {"title": "After"})[0], 200)
        app.JOBS.clear()
        app.db_init()
        self.assertEqual(app.JOBS["chat"]["title"], "After")
        self.assertEqual(self.request("DELETE")[0], 200)
        app.JOBS.clear()
        app.db_init()
        self.assertNotIn("chat", app.JOBS)
        self.assertEqual(self.file.read_text(), "keep project contents")
        self.assertEqual(self.request("DELETE")[0], 404)

    def test_unauthorized_and_active_chat_cannot_be_deleted(self):
        self.assertEqual(self.request("DELETE", token="wrong")[0], 401)
        self.assertIn("chat", app.JOBS)
        app.JOBS["chat"]["state"] = "running"
        self.assertEqual(self.request("DELETE")[0], 409)
        self.assertIn("chat", app.JOBS)

    def test_invalid_rename_does_not_change_title(self):
        for body in ([], {"title": "   "}, {"title": None}):
            self.assertEqual(self.request("PATCH", body)[0], 400)
        self.assertEqual(app.JOBS["chat"]["title"], "Before")

    def test_pin_survives_reload_and_rename_and_unpin(self):
        status, pinned = self.request('PATCH', {'pinned': True})
        self.assertEqual(status, 200)
        self.assertTrue(pinned['pinned_at'])
        self.assertEqual(pinned['title'], 'Before')
        self.assertEqual(self.request('PATCH', {'pinned': True})[1]['pinned_at'], pinned['pinned_at'])
        self.request('PATCH', {'title': 'Renamed'})
        app.JOBS.clear()
        app.db_init()
        self.assertEqual(app.JOBS['chat']['pinned_at'], pinned['pinned_at'])
        self.assertEqual(app.JOBS['chat']['title'], 'Renamed')
        self.assertEqual(self.request('PATCH', {'pinned': False})[0], 200)
        app.JOBS.clear()
        app.db_init()
        self.assertEqual(app.JOBS['chat']['pinned_at'], '')

    def test_invalid_pin_does_not_mutate_chat(self):
        for value in ('true', 1, None, []):
            self.assertEqual(self.request('PATCH', {'title': 'Do not apply', 'pinned': value})[0], 400)
            self.assertEqual(app.JOBS['chat']['title'], 'Before')
            self.assertFalse(app.JOBS['chat'].get('pinned_at'))

    def test_push_routes_require_auth_and_only_execute_confirmed_push(self):
        root=f'http://127.0.0.1:{self.server.server_port}'
        def call(route,token='test-only',body=None):
            req=urllib.request.Request(root+route,data=json.dumps(body or {'workspace':str(self.root)}).encode(),headers={'Authorization':f'Bearer {token}','Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req) as response:return response.status,json.load(response)
            except urllib.error.HTTPError as error:return error.code,json.load(error)
        with patch.object(app,'resolve_workspace',return_value=self.root),patch.object(app.git_actions,'git',return_value=(str(self.root),0)),patch.object(app.git_actions,'preview',return_value={'token':'plan'} ) as preview,patch.object(app.git_actions,'push',return_value={'ok':True}) as push:
            self.assertEqual(call('/api/git/preview-push',token='wrong')[0],401)
            preview.assert_not_called();push.assert_not_called()
            self.assertEqual(call('/api/git/preview-push')[1]['token'],'plan');push.assert_not_called()
            self.assertEqual(call('/api/git/push',body={'workspace':str(self.root),'token':'plan'})[0],200)
            push.assert_called_once_with(self.root,'plan')
            app.JOBS['busy']={'workspace':str(self.root/'child'),'state':'running'}
            self.assertEqual(call('/api/git/preview-push')[0],400)

    def test_stop_requires_auth_and_explicit_turn_ids(self):
        def call(body,token='test-only'):
            req=urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}/api/stop',data=json.dumps(body).encode(),
                headers={'Authorization':f'Bearer {token}','Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req) as response:return response.status,json.load(response)
            except urllib.error.HTTPError as error:return error.code,json.load(error)
        app.JOBS['chat']['turns']=[{'id':'queued','state':'queued','prompt':'keep this'}]
        body={'conversation_id':'chat','turn_ids':['queued']}
        self.assertEqual(call(body,'wrong')[0],401)
        self.assertEqual(app.JOBS['chat']['turns'][0]['state'],'queued')
        self.assertEqual(call({'conversation_id':'chat'})[0],400)
        self.assertEqual(call(body)[1]['job']['state'],'stopped')
        self.assertEqual(app.JOBS['chat']['turns'][0]['prompt'],'keep this')

    def test_setup_auth_initialization_and_running_task_guard(self):
        def call(action,token='test-only'):
            req=urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}/api/git/setup',
                data=json.dumps({'workspace':str(self.root),'action':action}).encode(),
                headers={'Authorization':f'Bearer {token}','Content-Type':'application/json'})
            try:
                with urllib.request.urlopen(req) as response:return response.status,json.load(response)
            except urllib.error.HTTPError as error:return error.code,json.load(error)
        with patch.object(app,'resolve_workspace',return_value=self.root):
            self.assertEqual(call('init','wrong')[0],401)
            self.assertFalse((self.root/'.git').exists())
            self.assertFalse(call('status')[1]['is_git'])
            app.JOBS['busy']={'workspace':str(self.root/'child'),'state':'running'}
            self.assertEqual(call('init')[0],400)
            self.assertEqual(call('status')[0],200)
            del app.JOBS['busy']
            self.assertTrue(call('init')[1]['is_git'])
            self.assertTrue(self.file.exists())

    def test_static_shell_styles_load_before_deferred_scripts_and_revalidate(self):
        root=f'http://127.0.0.1:{self.server.server_port}'
        with urllib.request.urlopen(root) as response:
            html=response.read().decode()
        self.assertLess(html.index('href="/ui.css"'),html.index('defer src="/ui.js"'))
        self.assertEqual(html.count('src="/ui.js"'),1)
        self.assertIn('<title>Agent Workspace</title>', html)
        self.assertIn('href="/apple-touch-icon.png?v=20261104"', html)
        self.assertIn('href="/icon.svg?v=20261104"', html)
        self.assertIn('class="task-search-wrap"', html)
        self.assertIn('id="taskSearch"', html)
        for path, expected_type in (("/apple-touch-icon.png", "image/png"), ("/icon.svg", "image/svg+xml")):
            with urllib.request.urlopen(root + path) as response:
                self.assertEqual(response.headers.get_content_type(), expected_type)
                self.assertGreater(len(response.read()), 100)
        with urllib.request.urlopen(root + "/manifest.webmanifest") as response:
            manifest=json.loads(response.read())
        self.assertEqual(manifest["short_name"], "Agent Workspace")
        request=urllib.request.Request(root+'/ui.css',headers={'Accept-Encoding':'gzip'})
        with urllib.request.urlopen(request) as response:
            compressed=response.read();etag=response.headers['ETag']
            self.assertEqual(response.headers['Content-Encoding'],'gzip')
            self.assertIn(b'.sidebar',gzip.decompress(compressed))
        with self.assertRaises(urllib.error.HTTPError) as caught:
            urllib.request.urlopen(urllib.request.Request(root+'/ui.css',headers={'If-None-Match':etag}))
        self.assertEqual(caught.exception.code,304)

    def test_gzip_history_keeps_authentication_and_json_content(self):
        app.JOBS['chat']['output']='example history '*500
        url=f'http://127.0.0.1:{self.server.server_port}/api/jobs'
        request=urllib.request.Request(url,headers={'Accept-Encoding':'gzip','Authorization':'Bearer test-only'})
        with urllib.request.urlopen(request) as response:
            self.assertEqual(response.headers['Content-Encoding'],'gzip')
            data=json.loads(gzip.decompress(response.read()))
        self.assertEqual(data['jobs'][0]['output'],app.JOBS['chat']['output'])
        with self.assertRaises(urllib.error.HTTPError) as caught:urllib.request.urlopen(url)
        self.assertEqual(caught.exception.code,401)

    def test_chat_poll_only_sends_open_transcript(self):
        app.JOBS['chat']['output']='private output'*1000
        app.JOBS['other']={'id':'other','title':'Other','state':'running','output':'another transcript'*1000,'turns':[{'id':'turn','state':'running','output':'tool output'*1000}]}
        request=urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}/api/jobs',headers={'Authorization':'Bearer test-only','X-Selected-Chat':'chat'})
        with urllib.request.urlopen(request) as response:data=json.load(response)
        jobs={job['id']:job for job in data['jobs']}
        self.assertEqual(jobs['chat']['output'],app.JOBS['chat']['output'])
        self.assertTrue(jobs['other']['cachedSummary'])
        self.assertNotIn('output',jobs['other'])
        self.assertNotIn('turns',jobs['other'])

    def test_project_pdf_stream_requires_auth_and_stays_inside_registered_project(self):
        project=self.root/'PDF project';project.mkdir();pdf=project/'research brief.pdf';payload=b'%PDF-1.4\nmobile preview\n%%EOF\n';pdf.write_bytes(payload)
        app.register_workspace(str(project))
        query=urllib.parse.urlencode({'workspace':str(project),'path':pdf.name,'raw':'1'})
        url=f'http://127.0.0.1:{self.server.server_port}/api/project-files?{query}'
        request=urllib.request.Request(url,headers={'Authorization':'Bearer test-only'})
        with urllib.request.urlopen(request) as response:
            self.assertEqual(response.headers.get_content_type(),'application/pdf')
            self.assertTrue(response.headers['Content-Disposition'].startswith('inline;'))
            self.assertEqual(response.read(),payload)
        with self.assertRaises(urllib.error.HTTPError) as caught:urllib.request.urlopen(url)
        self.assertEqual(caught.exception.code,401)
        escape=urllib.parse.urlencode({'workspace':str(project),'path':'../project.txt','raw':'1'})
        request=urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}/api/project-files?{escape}',headers={'Authorization':'Bearer test-only'})
        with self.assertRaises(urllib.error.HTTPError) as caught:urllib.request.urlopen(request)
        self.assertEqual(caught.exception.code,400)


if __name__ == "__main__":
    unittest.main()
