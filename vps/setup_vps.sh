#!/usr/bin/env bash
set -euo pipefail
apt-get update
apt-get install -y ufw caddy
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
echo 'Base packages installed; configure Caddy and the Mac reverse tunnel before exposing the app.'
