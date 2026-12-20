#!/usr/bin/env bash
set -euo pipefail
BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
VPS_USER=root exec "$BASE_DIR/run_remote_from_mac.sh"
