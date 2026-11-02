#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$BASE_DIR/.env"
LAUNCH_DIR="$HOME/Library/LaunchAgents"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
mkdir -p "$LAUNCH_DIR" "$BASE_DIR/logs"
umask 077

if [[ ! -f "$ENV_FILE" ]]; then
  token="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<EOF
CONTROL_TOKEN=$token
AGENT_REPO=/Users/chelsea/Desktop/cs336/agent-demo
MAC_BIND_HOST=127.0.0.1
MAC_BIND_PORT=8000
CODEX_BIN=/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex
VPS_USER=chelsea
VPS_HOST=118.196.45.209
VPS_FORWARD_PORT=18000
SSH_KEY=/Users/chelsea/.ssh/agent_server_ed25519
EOF
  echo "Created $ENV_FILE; keep CONTROL_TOKEN private."
else
  echo "$ENV_FILE already exists; keeping it unchanged."
fi

if [[ ! -x "$(awk -F= '/^CODEX_BIN=/{print $2}' "$ENV_FILE")" ]]; then
  echo "Warning: CODEX_BIN is not executable; edit $ENV_FILE if the Codex app is installed elsewhere."
fi

cp "$BASE_DIR/com.chelsea.agent-control-plane.plist.example" "$LAUNCH_DIR/com.chelsea.agent-control-plane.plist"
cp "$BASE_DIR/com.chelsea.agent-tunnel.plist.example" "$LAUNCH_DIR/com.chelsea.agent-tunnel.plist"

launchctl bootout "gui/$(id -u)/com.chelsea.agent-control-plane" 2>/dev/null || true
launchctl bootout "gui/$(id -u)/com.chelsea.agent-tunnel" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$LAUNCH_DIR/com.chelsea.agent-control-plane.plist"
launchctl bootstrap "gui/$(id -u)" "$LAUNCH_DIR/com.chelsea.agent-tunnel.plist"

echo "Local services installed. Check: curl -s http://127.0.0.1:8000/"
echo "The tunnel will connect only after SSH key login to the VPS works."
