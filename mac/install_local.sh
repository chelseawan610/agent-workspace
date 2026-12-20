#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
if [[ ! -f .env ]]; then
  token="$(openssl rand -hex 32)"
  printf 'CONTROL_TOKEN=%s\nMAC_BIND_HOST=127.0.0.1\nMAC_BIND_PORT=8000\n' "$token" > .env
  echo 'Created mac/.env. Keep the control token private.'
fi
source ./local_config.sh
if ! command -v "$CODEX_BIN" >/dev/null; then
  echo 'Codex unavailable. Set CODEX_BIN in mac/.env.' >&2
fi
if [[ -n "${VPS_HOST:-}" ]]; then
  : "${VPS_USER:?Set VPS_USER in mac/.env}"
  if [[ ! -f "${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}" ]]; then
    echo 'Set SSH_KEY to your tunnel key in mac/.env.' >&2
    exit 1
  fi
fi
"$PYTHON_BIN" launch_agents.py
echo "Open http://127.0.0.1:${MAC_BIND_PORT}/ and enter the token from mac/.env."
