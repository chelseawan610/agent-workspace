#!/usr/bin/env bash
set -euo pipefail
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
KEY="${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}"
HOST="${VPS_HOST:-118.196.45.209}"
USER="${VPS_USER:-chelsea}"
if [[ ! -f "$KEY" ]]; then
  echo "Missing SSH key: $KEY" >&2
  exit 1
fi
echo "Connecting to ${USER}@${HOST}; enter the sudo password if requested."
ssh -tt -o IdentitiesOnly=yes -i "$KEY" "${USER}@${HOST}" 'sudo bash -s' < "$BASE_DIR/bootstrap_vps.sh"
