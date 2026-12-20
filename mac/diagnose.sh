#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
source ./local_config.sh
ok=0
check() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "PASS: $label"; else echo "FAIL: $label"; ok=1; fi
}
check_service() {
  local label
  label="$("$PYTHON_BIN" -c 'import sys, launch_agents as a; print(a.service_label(sys.argv[1], a.Path.cwd()))' "$1")"
  launchctl print "gui/$(id -u)/$label"
}
health() {
  printf 'header = "Authorization: Bearer %s"\n' "$CONTROL_TOKEN" | curl --noproxy '*' --max-time 10 -fsS -K - "http://127.0.0.1:${MAC_BIND_PORT}/api/health"
}
check 'project folder' test -d "$AGENT_REPO"
check 'Codex executable' command -v "$CODEX_BIN"
check 'control launchd service' check_service agent-control-plane
check 'local page' curl --noproxy '*' --max-time 10 -fsS "http://127.0.0.1:${MAC_BIND_PORT}/"
check 'authenticated local health' health
if [[ -n "${VPS_HOST:-}" ]]; then
  check 'tunnel launchd service' check_service agent-tunnel
  check 'SSH connection' ssh -o BatchMode=yes -o IdentitiesOnly=yes -i "${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}" -o ConnectTimeout=8 "${VPS_USER:?set VPS_USER}@${VPS_HOST}" true
fi
exit "$ok"
