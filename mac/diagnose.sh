#!/usr/bin/env bash
set -u
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$BASE_DIR/.env"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
else
  echo "FAIL: missing $ENV_FILE"
  exit 1
fi

ok=0
check() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "PASS: $label"; else echo "FAIL: $label"; ok=1; fi
}
http_reachable() {
  local code
  code="$(curl -sS --connect-timeout 8 -o /dev/null -w '%{http_code}' "http://${VPS_HOST}/" 2>/dev/null || true)"
  [[ "$code" != "000" && -n "$code" ]]
}

check "agent repository exists" test -d "${AGENT_REPO}"
check "Codex executable" test -x "${CODEX_BIN}"
check "local control page" curl -fsS http://127.0.0.1:8000/
check "local health with token" curl -fsS -H "Authorization: Bearer ${CONTROL_TOKEN}" http://127.0.0.1:8000/api/health
check "SSH key authentication" ssh -o BatchMode=yes -o ConnectTimeout=8 "${VPS_USER}@${VPS_HOST}" true
check "VPS HTTP port reachable" http_reachable
check "control launchd service" launchctl print "gui/$(id -u)/com.chelsea.agent-control-plane"
check "tunnel launchd service" launchctl print "gui/$(id -u)/com.chelsea.agent-tunnel"

if [[ "$ok" -eq 0 ]]; then echo "READY: local control plane checks passed"; else echo "NOT READY: inspect the failed checks"; fi
exit "$ok"
