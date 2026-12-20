#!/usr/bin/env bash
set -euo pipefail
apt-get update
apt-get install -y caddy
echo 'Caddy installed. Configure HTTPS and check your firewall before connecting the Mac.'
