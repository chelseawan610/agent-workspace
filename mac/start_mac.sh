#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source ./local_config.sh
exec "$PYTHON_BIN" app.py
