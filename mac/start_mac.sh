#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -f .env ]]; then
  set -a
  source .env
  set +a
fi
export AGENT_REPO="${AGENT_REPO:-/Users/chelsea/Desktop/cs336/agent-demo}"
export MAC_BIND_HOST="${MAC_BIND_HOST:-127.0.0.1}"
export MAC_BIND_PORT="${MAC_BIND_PORT:-8000}"
export CODEX_BIN="${CODEX_BIN:-/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex}"
exec python3 app.py
