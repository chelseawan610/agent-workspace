#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -f .env ]]; then
  set -a
  source .env
  set +a
fi
VPS_USER="${VPS_USER:?set VPS_USER}"
VPS_HOST="${VPS_HOST:?set VPS_HOST}"
VPS_FORWARD_PORT="${VPS_FORWARD_PORT:-18000}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}"
TUNNEL_BIN="$(command -v autossh || command -v ssh)"
exec "$TUNNEL_BIN" -NT \
  -o BatchMode=yes -o IdentitiesOnly=yes -i "$SSH_KEY" \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -o ExitOnForwardFailure=yes \
  -R "127.0.0.1:${VPS_FORWARD_PORT}:127.0.0.1:${MAC_BIND_PORT:-8000}" \
  "${VPS_USER}@${VPS_HOST}"
