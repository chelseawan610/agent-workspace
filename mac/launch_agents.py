"""Install per-user launch agents with absolute, safely encoded checkout paths."""
import os
import plistlib
import subprocess
from pathlib import Path

LAUNCH_DIR = Path.home() / 'Library' / 'LaunchAgents'
SERVICES = {'agent-control-plane': 'start_mac.sh', 'agent-tunnel': 'start_tunnel.sh'}


def service_label(service, base):
    # Older installs used custom reverse-domain prefixes. Match the script,
    # so a separate deployment is never restarted by mistake.
    for path in LAUNCH_DIR.glob(f'*.{service}.plist'):
        try:
            data = plistlib.loads(path.read_bytes())
        except (OSError, plistlib.InvalidFileException):
            continue
        if data.get('ProgramArguments') == ['/bin/bash', str(base / SERVICES[service])] and data.get('Label') == path.stem:
            return path.stem
    return f'local.{service}'


def install(base):
    domain = f'gui/{os.getuid()}'
    LAUNCH_DIR.mkdir(parents=True, exist_ok=True)
    (base / 'logs').mkdir(exist_ok=True)
    runtime = Path.home() / 'agent-control-plane-runtime'
    if runtime != base:
        existing = LAUNCH_DIR / (service_label('agent-control-plane', runtime) + '.plist')
        if existing.exists() and plistlib.loads(existing.read_bytes()).get('ProgramArguments') == [
                '/bin/bash', str(runtime / 'start_mac.sh')]:
            raise SystemExit('A separate runtime is installed. Update it with deploy_conversations.py.')
    for service, script in SERVICES.items():
        label = service_label(service, base)
        target = LAUNCH_DIR / f'{label}.plist'
        if target.exists():
            data = plistlib.loads(target.read_bytes())
            if data.get('ProgramArguments') != ['/bin/bash', str(base / script)]:
                raise SystemExit(f'{label} already points to a different installation.')
            subprocess.run(['launchctl', 'bootout', f'{domain}/{label}'], check=False, stderr=subprocess.DEVNULL)
        if service == 'agent-tunnel' and not os.environ.get('VPS_HOST'):
            target.unlink(missing_ok=True)
            continue
        log = base / 'logs' / service.removeprefix('agent-')
        config = {'Label': label, 'ProgramArguments': ['/bin/bash', str(base / script)],
                  'StandardOutPath': f'{log}.log', 'StandardErrorPath': f'{log}.error.log',
                  'RunAtLoad': True, 'KeepAlive': True, 'Umask': 0o077}
        target.write_bytes(plistlib.dumps(config))
        subprocess.run(['launchctl', 'bootstrap', domain, str(target)], check=True)


if __name__ == '__main__':
    install(Path(__file__).resolve().parent)
