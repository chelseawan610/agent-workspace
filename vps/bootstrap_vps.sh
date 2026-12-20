#!/usr/bin/env bash
# Prepare Caddy on a dedicated Ubuntu host. Existing SSH access stays unchanged.
set -euo pipefail
if [[ "$(id -u)" -ne 0 ]]; then
  echo 'Run as root on the VPS.' >&2
  exit 1
fi
DOMAIN="${1:-${DOMAIN:-}}"
if [[ -z "$DOMAIN" ]]; then
  read -r -p 'HTTPS domain (workspace.example.com): ' DOMAIN </dev/tty
fi
if [[ ! "$DOMAIN" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}$ ]]; then
  echo 'Provide a domain name without a scheme, path or port.' >&2
  exit 1
fi
port="${2:-${VPS_FORWARD_PORT:-18000}}"
if [[ ! "$port" =~ ^[1-9][0-9]{0,4}$ ]] || ((port > 65535)); then
  echo 'Invalid tunnel port.' >&2
  exit 1
fi
config=/etc/caddy/Caddyfile
existing=false
if [[ -e "$config" ]]; then existing=true; fi
if ! command -v caddy >/dev/null; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y caddy
fi
site="$(mktemp)"
trap 'rm -f "$site"' EXIT
printf '%s {\n    reverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$port" > "$site"
caddy validate --config "$site" --adapter caddyfile
if [[ "$existing" == true ]] && ! cmp -s "$site" "$config"; then
  echo 'Existing Caddyfile preserved. Merge this site manually and reload Caddy.'
  cat "$site"
  exit 1
fi
install -m 644 "$site" "$config"
systemctl enable --now caddy
systemctl reload caddy
echo "Caddy configured for https://${DOMAIN}/. Check DNS, firewall and the Mac tunnel."
