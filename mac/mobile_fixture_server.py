"""Isolated browser-test server. Uses temporary storage and a fake agent only."""
import json
import tempfile
import threading
from pathlib import Path

import app


def sample_pdf():
    streams = [b'BT /F1 32 Tf 72 690 Td (PDF page one) Tj ET',
               b'BT /F1 32 Tf 72 690 Td (PDF page two) Tj ET']
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
               b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
               *(b'<< /Length %d >>\nstream\n' % len(stream) + stream + b'\nendstream' for stream in streams),
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    content = bytearray(b'%PDF-1.4\n')
    offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(content))
        content.extend(b'%d 0 obj\n' % number + obj + b'\nendobj\n')
    start = len(content)
    content.extend(b'xref\n0 8\n0000000000 65535 f \n')
    for offset in offsets[1:]:
        content.extend(b'%010d 00000 n \n' % offset)
    content.extend(b'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % start)
    return bytes(content)


class FixtureRun:
    def __init__(self, binary, workdir, emit):
        self.emit = emit
        self.stop_requested = threading.Event()

    def run(self, prompt, model, effort, images, session, on_ready):
        lines = prompt.splitlines()
        documents = next((json.loads(line) for line in lines if line.startswith('[{"name":')), [])
        text = '\n'.join(Path(item['path']).read_text() for item in documents)
        assert all(path.read_bytes().startswith(b'\x89PNG') for path in images)
        self.emit({'type':'thread.started','thread_id':'fixture-session'})
        self.emit({'type':'item.completed','item':{'id':'reply','type':'agent_message',
            'text':f'Attachment read: {text}\n\nImages received: {len(images)}\n\n```python\nprint("verified")\n```'}})


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='workspace-browser-') as folder:
        root = Path(folder)
        app.DB_PATH = root/'jobs.sqlite3'
        app.REPO = root
        app.WORKSPACE_ROOTS = [root]
        app.CONTROL_REPO = root
        app.CONTROL_TOKEN = 'local-browser-test'
        app.CODEX_BIN = '/usr/bin/true'
        app.LiveRun = FixtureRun
        app.model_options = lambda *args: []
        app.codex_models = lambda *args: {'models':[], 'default_model':''}
        app.claude_provider.capabilities = lambda *args: {'available':False}
        app.db_init()
        app.register_workspace(str(root))
        (root/'example.py').write_text('first = 1\nselected_line = 42\nlast = 3\n')
        (root/'sample.pdf').write_bytes(sample_pdf())
        title = '这是需要方便编辑的长聊天标题' * 5
        answer = f'这是一个回复，用于检查手机上的排版。\n\n- **结果**：已完成\n- `code` 的背景应清楚\n\n[Preview example.py]({root}/example.py#L2)\n\n```python\nprint("Hello")\n```'
        output = json.dumps({'type':'item.completed','item':{'id':'fixture','type':'agent_message','text':answer}},ensure_ascii=False)
        app.JOBS['fixture'] = {'id':'fixture','title':title[:80],'workspace':'general','provider':'codex','state':'succeeded',
            'created_at':app.timestamp(),'updated_at':app.timestamp(),'turns':[{'id':'turn','provider':'codex','prompt':'请检查文件和聊天界面的排版。','state':'succeeded','output':output,'created_at':app.timestamp()}]}
        server = app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
        print(server.server_address[1],flush=True)
        server.serve_forever()
