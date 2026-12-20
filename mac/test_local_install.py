import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class InstallTest(unittest.TestCase):
    def test_new_install_is_local_and_preserves_config(self):
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp).resolve()
            base = home / 'project & demo' / 'mac'
            base.mkdir(parents=True)
            for name in ('install_local.sh', 'local_config.sh', 'launch_agents.py', 'start_mac.sh', 'start_tunnel.sh'):
                shutil.copy2(Path(__file__).parent / name, base / name)
            # Never contact launchd, SSH or a real agent in this test.
            commands = home / '.local/bin'
            commands.mkdir(parents=True)
            for name in ('launchctl', 'ssh', 'autossh', 'codex'):
                executable = commands / name
                executable.write_text('#!/bin/bash\necho "$0 $*" >> "$HOME/actions"\n')
                executable.chmod(0o700)
            env = {'HOME': str(home), 'PATH': '/usr/bin:/bin', 'PYTHON_BIN':sys.executable}
            def install():
                return subprocess.run(['/bin/bash', str(base / 'install_local.sh')], env=env,
                                      check=True, capture_output=True, text=True).stdout
            output = install()
            config = base / '.env'
            initial = config.read_text()
            self.assertEqual(config.stat().st_mode & 0o777,0o600)
            self.assertRegex(initial, r'^CONTROL_TOKEN=[a-f0-9]{64}\n')
            self.assertNotIn(initial.splitlines()[0].split('=')[1],output)
            self.assertIn('MAC_BIND_HOST=127.0.0.1',initial)
            self.assertNotIn('VPS_HOST',initial)
            self.assertNotIn('tunnel',(home / 'actions').read_text())
            agents = home / 'Library/LaunchAgents'
            control = plistlib.loads((agents / 'local.agent-control-plane.plist').read_bytes())
            self.assertEqual(control['ProgramArguments'], ['/bin/bash',str(base / 'start_mac.sh')])
            tunnel = agents / 'local.agent-tunnel.plist'
            self.assertFalse(tunnel.exists())
            (home/'test-key').touch()
            custom = initial.replace('8000','8888')+'VPS_HOST=example.com\nVPS_USER=workspace\nSSH_KEY="$HOME/test-key"\n'
            config.write_text(custom)
            self.assertIn('8888',install())
            self.assertEqual(config.read_text(),custom)
            self.assertTrue(tunnel.is_file())
            config.write_text(initial)
            install()
            self.assertFalse(tunnel.exists())
            self.assertEqual(config.read_text(),initial)

            # A separate long-lived runtime must never be replaced by a checkout install.
            runtime = home / 'agent-control-plane-runtime'
            service = {'Label':'legacy.agent-control-plane',
                       'ProgramArguments':['/bin/bash',str(runtime/'start_mac.sh')]}
            (agents / 'legacy.agent-control-plane.plist').write_bytes(plistlib.dumps(service))
            actions = (home/'actions').read_text()
            with self.assertRaises(subprocess.CalledProcessError):
                install()
            self.assertEqual((home/'actions').read_text(),actions)
