# Sourced from mac/ by the service, installer and diagnostics.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -f .env ]]; then
  set -a
  source ./.env
  set +a
fi
: "${CONTROL_TOKEN:?Missing CONTROL_TOKEN in mac/.env}"
export MAC_BIND_HOST="${MAC_BIND_HOST:-127.0.0.1}"
export MAC_BIND_PORT="${MAC_BIND_PORT:-8000}"
export CONTROL_REPO="${CONTROL_REPO:-$(dirname "$PWD")}"
export AGENT_REPO="${AGENT_REPO:-$CONTROL_REPO}"
if [[ -z "${CODEX_BIN:-}" ]]; then
  for binary in "$(command -v codex || true)" /Applications/Codex.app/Contents/Resources/codex /Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex; do
    if [[ -x "$binary" ]]; then CODEX_BIN="$binary"; break; fi
  done
fi
export CODEX_BIN="${CODEX_BIN:-codex}"
for python in "${PYTHON_BIN:-}" python3.12 python3 python3.11; do
  if [[ -n "$python" ]] && "$python" -c 'import tomllib' 2>/dev/null; then
    PYTHON_BIN="$(command -v "$python")"
    break
  fi
  PYTHON_BIN=''
done
: "${PYTHON_BIN:?Install Python 3.11 or newer}"
