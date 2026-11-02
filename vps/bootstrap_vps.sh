#!/usr/bin/env bash
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root in the ECS web terminal."
  exit 1
fi

SSH_PUBLIC_KEY="$(head -n 1 /home/chelsea/.ssh/authorized_keys 2>/dev/null || true)"
if [[ -z "$SSH_PUBLIC_KEY" ]]; then
  read -r -p "Mac public SSH key (ssh-ed25519 ...): " SSH_PUBLIC_KEY </dev/tty
else
  echo "Using the existing first public key for chelsea."
fi
DOMAIN="${DOMAIN:-}"

if [[ "$SSH_PUBLIC_KEY" != ssh-* ]]; then
  echo "Invalid public key format. It must start with ssh-ed25519, ssh-rsa, or similar."
  exit 1
fi

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ufw caddy

if ! id chelsea >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash chelsea
fi
usermod -aG sudo chelsea
install -d -m 700 -o chelsea -g chelsea /home/chelsea/.ssh
printf '%s\n' "$SSH_PUBLIC_KEY" > /home/chelsea/.ssh/authorized_keys
chown chelsea:chelsea /home/chelsea/.ssh/authorized_keys
chmod 600 /home/chelsea/.ssh/authorized_keys

ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

if [[ -n "$DOMAIN" ]]; then
  cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
    reverse_proxy 127.0.0.1:18000
}
EOF
else
  cat > /etc/caddy/Caddyfile <<'EOF'
:80 {
    reverse_proxy 127.0.0.1:18000
}
EOF
fi

systemctl enable --now caddy
systemctl reload caddy
echo "VPS ready. Test SSH from the Mac as: ssh chelsea@$(hostname -I | awk '{print $1}')"
echo "The Mac reverse tunnel must be running before the proxy can show the control page."
echo "IMPORTANT: also allow TCP 80 and 443 in the Volcengine ECS security group. UFW alone is not enough."
