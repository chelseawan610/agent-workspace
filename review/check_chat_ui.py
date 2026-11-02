"""Loopback-only QA proxy: delay sending to verify optimistic UI and test a failure."""
import json
import shlex
import time
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

runtime = Path.home() / 'agent-control-plane-runtime'
token = ''
for line in (runtime / '.env').read_text().splitlines():
    name, _, value = line.removeprefix('export ').partition('=')
    if name.strip() == 'CONTROL_TOKEN':
        token = shlex.split(value)[0]


class Proxy(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.forward()

    def do_POST(self):
        self.forward()

    def forward(self):
        data = self.rfile.read(int(self.headers.get('Content-Length', '0'))) if self.command == 'POST' else None
        if self.path == '/api/codex':
            time.sleep(6)
            body = json.loads(data)
            if body.get('prompt') == 'UI failure check — do not execute':
                self.send_response(503); self.send_header('Content-Type','application/json'); self.end_headers()
                self.wfile.write(b'{"error":"Simulated offline Mac for UI verification"}')
                return
        request = urllib.request.Request('http://127.0.0.1:8000' + self.path, data=data,
            headers={'Authorization':'Bearer '+token,'Content-Type':self.headers.get('Content-Type','application/json')}, method=self.command)
        try:
            response=urllib.request.urlopen(request,timeout=60)
        except urllib.error.HTTPError as error:
            response=error
        payload=response.read()
        if self.path == '/':
            payload=payload.replace(b'</head>',b'<script>localStorage.setItem("control_token","qa-local-only")</script></head>')
        self.send_response(response.code)
        self.send_header('Content-Type',response.headers.get('Content-Type','text/plain'))
        self.send_header('Content-Length',str(len(payload)))
        self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(payload)


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1',8008),Proxy).serve_forever()
