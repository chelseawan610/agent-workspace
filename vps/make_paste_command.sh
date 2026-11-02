#!/usr/bin/env bash
set -euo pipefail
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
PAYLOAD="$(base64 < "$BASE_DIR/bootstrap_vps.sh" | tr -d '\n')"
printf 'echo %s | base64 --decode > /tmp/bootstrap_vps.sh && chmod 700 /tmp/bootstrap_vps.sh && sudo /tmp/bootstrap_vps.sh\n' "$PAYLOAD"
