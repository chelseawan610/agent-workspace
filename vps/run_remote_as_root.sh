#!/usr/bin/env bash
set -euo pipefail
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
KEY="${SSH_KEY:-$HOME/.ssh/agent_server_ed25519}"
HOST="${VPS_HOST:-118.196.45.209}"
echo "Connecting to root@${HOST}; enter the VPS root password when prompted."
ssh -tt -o IdentitiesOnly=yes -i "$KEY" "root@${HOST}" 'DOMAIN="${DOMAIN:-}" bash -s' < "$BASE_DIR/bootstrap_vps.sh"
