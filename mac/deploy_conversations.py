"""Back up chat history and deploy only when the Mac has no running chats."""
import json
import os
import shlex
import shutil
import sqlite3
import subprocess
import urllib.request
from datetime import datetime
from pathlib import Path

from launch_agents import service_label


def main():
    source = Path(__file__).resolve().parent
    runtime = Path.home() / "agent-control-plane-runtime"
    label = service_label('agent-control-plane', runtime)
    target = f'gui/{os.getuid()}/{label}'
    subprocess.run(['launchctl', 'print', target], check=True, stdout=subprocess.DEVNULL)
    port = 8000
    token = ""
    for line in (runtime / ".env").read_text().splitlines():
        name, _, value = line.removeprefix("export ").partition("=")
        if name.strip() == "MAC_BIND_PORT":
            port = int(shlex.split(value)[0])
        if name.strip() == "CONTROL_TOKEN":
            token = shlex.split(value)[0]
    request = urllib.request.Request(f"http://127.0.0.1:{port}/api/jobs", headers={"Authorization": f"Bearer {token}", "X-Selected-Chat":"none"})
    with urllib.request.urlopen(request, timeout=10) as response:
        jobs = json.load(response)["jobs"]
    if any(job.get("state") in {"queued", "running"} for job in jobs):
        raise SystemExit("A chat is running; deployment postponed.")
    backup = runtime / "backups" / datetime.now().strftime("%Y%m%d-%H%M%S")
    backup.mkdir(parents=True)
    shutil.copy2(runtime / "app.py", backup / "app.py")
    if (runtime / "desktop_features.py").exists():
        shutil.copy2(runtime / "desktop_features.py", backup / "desktop_features.py")
    if (runtime / 'claude_provider.py').exists():
        shutil.copy2(runtime / 'claude_provider.py', backup / 'claude_provider.py')
    if (runtime / 'codex_live.py').exists():
        shutil.copy2(runtime / 'codex_live.py', backup / 'codex_live.py')
    shutil.copytree(runtime / "static", backup / "static")
    with sqlite3.connect(runtime / "jobs.sqlite3") as db, sqlite3.connect(backup / "jobs.sqlite3") as saved:
        db.backup(saved)
        # API results include transient desktop history. Never import view models
        # into the canonical web jobs table during a deployment.
    shutil.copy2(source / "app.py", runtime / "app.py")
    shutil.copy2(source / "desktop_features.py", runtime / "desktop_features.py")
    shutil.copy2(source / "claude_provider.py", runtime / "claude_provider.py")
    shutil.copy2(source / "codex_live.py", runtime / "codex_live.py")
    for filename in ('mac_history.py', 'desktop_sync.py', 'git_actions.py', 'github_actions.py', 'codex_project_policy.md'):
        if (runtime / filename).exists():
            shutil.copy2(runtime / filename, backup / filename)
        shutil.copy2(source / filename, runtime / filename)
    shutil.copytree(source / 'static' / 'vendor', runtime / 'static' / 'vendor', dirs_exist_ok=True)
    for filename in ("mac-chats.js", "ui.js", "ui.css", "git-ui.js", "index.html", "auth.js", "manifest.webmanifest", "icon.svg", "apple-touch-icon.png", "workspace.js", "workspace.css", "richtext.js"):
        shutil.copy2(source / "static" / filename, runtime / "static" / filename)
    subprocess.run(["launchctl", "kickstart", "-k", target], check=True)
    print(f"Deployed. Preserved {len(jobs)} chats. Backup: {backup}")


if __name__ == "__main__":
    main()
