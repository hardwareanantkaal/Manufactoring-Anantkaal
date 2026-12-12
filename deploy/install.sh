#!/usr/bin/env bash
# One-command setup for manufacturing.anantkaal.com on a fresh Ubuntu server.
#   curl -fsSL https://raw.githubusercontent.com/hardwareanantkaal/Manufactoring-Anantkaal/main/deploy/install.sh | sudo bash
# Safe to run again: it keeps your existing passwords and data.
set -euo pipefail

REPO="https://github.com/hardwareanantkaal/Manufactoring-Anantkaal.git"
DIR="/opt/manufacturing"
DOMAIN="${DOMAIN:-manufacturing.anantkaal.com}"
APP_PORT="${APP_PORT:-3000}"

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ask() { # ask "Question" default -> answer (reads from the terminal even when piped)
  local q="$1" def="${2:-}" a=""
  if [ -r /dev/tty ]; then read -r -p "$q${def:+ [$def]}: " a </dev/tty || true; fi
  echo "${a:-$def}"
}
rand() { openssl rand -hex "${1:-24}"; }

[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

say "Installing packages (git, Docker, Nginx, Certbot)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl openssl nginx certbot python3-certbot-nginx >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

say "Getting the code"
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone "$REPO" "$DIR"; fi
cd "$DIR"

ENV="$DIR/.env"
get() { [ -f "$ENV" ] && grep -E "^$1=" "$ENV" | head -1 | cut -d= -f2- || true; }

if [ -f "$ENV" ] && [ -n "$(get POSTGRES_PASSWORD)" ] && [ "$(get SESSION_SECRET)" != "replace-with-a-long-random-string" ]; then
  say "Keeping the existing settings in $ENV"
else
  [ -f "$ENV" ] && cp "$ENV" "$ENV.bak.$(date +%s)"
  say "A few questions (press Enter to accept the value in brackets)"
  ADMIN_EMAIL=$(ask "Admin login email" "$(get ADMIN_EMAIL)")
  ADMIN_PASSWORD=$(ask "Admin login password" "$(get ADMIN_PASSWORD)")
  [ -z "$ADMIN_PASSWORD" ] && ADMIN_PASSWORD=$(rand 8) && echo "Generated admin password: $ADMIN_PASSWORD"
  if ss -ltn | grep -q ":$APP_PORT "; then APP_PORT=3010; echo "Port 3000 is busy, using $APP_PORT"; fi
  MQTT_PORT=$(ask "MQTT broker port on this server" "1883")
  MQTT_USERNAME=$(ask "MQTT username (Enter if none)" "")
  MQTT_PASSWORD=""
  [ -n "$MQTT_USERNAME" ] && MQTT_PASSWORD=$(ask "MQTT password" "")
  PUBLIC_IP=$(curl -fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  MQTT_PUBLIC_HOST=$(ask "Address devices use for MQTT" "$PUBLIC_IP")

  cat > "$ENV" <<CONF
# Written by deploy/install.sh. Passwords below were generated automatically.
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD=$ADMIN_PASSWORD
SESSION_SECRET=$(rand 32)
POSTGRES_PASSWORD=$(rand 24)
DB_PORT=5433
APP_PORT=$APP_PORT
PUBLIC_API_BASE=https://$DOMAIN/api/v1
MQTT_URL=mqtt://127.0.0.1:$MQTT_PORT
MQTT_USERNAME=$MQTT_USERNAME
MQTT_PASSWORD=$MQTT_PASSWORD
MQTT_PUBLIC_HOST=$MQTT_PUBLIC_HOST
MQTT_PUBLIC_PORT=$MQTT_PORT
CONF
  chmod 600 "$ENV"
fi

say "Building and starting (first time takes a few minutes)"
docker compose up -d --build

say "Setting up Nginx for $DOMAIN"
APP_PORT=$(get APP_PORT); APP_PORT=${APP_PORT:-3000}
sed "s/127.0.0.1:3000/127.0.0.1:$APP_PORT/; s/server_name .*/server_name $DOMAIN;/" deploy/nginx.conf > "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t && systemctl reload nginx

say "Getting an HTTPS certificate"
if ! certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$(get ADMIN_EMAIL)" --redirect; then
  echo "!! HTTPS failed. Make sure the DNS A record of $DOMAIN points to this server, then run: certbot --nginx -d $DOMAIN"
fi

say "Turning on automatic updates (checks GitHub every 5 minutes)"
cat > /etc/systemd/system/manufacturing-update.service <<UNIT
[Unit]
Description=Update manufacturing.anantkaal.com from GitHub
[Service]
Type=oneshot
ExecStart=/bin/bash $DIR/deploy/update.sh
UNIT
cat > /etc/systemd/system/manufacturing-update.timer <<UNIT
[Unit]
Description=Check GitHub for updates every 5 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now manufacturing-update.timer

say "Done"
echo "Open:  https://$DOMAIN"
echo "Login: $(get ADMIN_EMAIL)  (password is in $ENV)"
echo "Logs:  cd $DIR && docker compose logs -f web worker"
