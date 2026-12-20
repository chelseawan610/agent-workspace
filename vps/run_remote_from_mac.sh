#!/usr/bin/env bash
set -euo pipefail
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
: "${VPS_HOST:?set VPS_HOST}" "${VPS_USER:?set VPS_USER}" "${DOMAIN:?set DOMAIN}"
KEY="${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}"
port="${VPS_FORWARD_PORT:-18000}"
if [[ ! -f "$KEY" || ! "$DOMAIN" =~ ^[a-zA-Z0-9.-]+$ || ! "$port" =~ ^[0-9]+$ ]]; then
  echo 'Check SSH_KEY, DOMAIN and VPS_FORWARD_PORT.' >&2
  exit 1
fi
# Keep the terminal available for sudo and avoid sending the script as tty input.
command='bash'
if [[ "$VPS_USER" != root ]]; then command='sudo bash'; fi
payload="$(base64 < "$BASE_DIR/bootstrap_vps.sh" | tr -d '\n')"
ssh -t -o IdentitiesOnly=yes -i "$KEY" "${VPS_USER}@${VPS_HOST}" \
  "printf '%s' '$payload' | base64 --decode | $command -s -- '$DOMAIN' '$port'"
