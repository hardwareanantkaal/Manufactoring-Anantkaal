#!/usr/bin/env bash
# Pulls new code from GitHub and rebuilds only when something changed.
# Run by the manufacturing-update.timer every 5 minutes; you can also run it by hand.
set -euo pipefail
cd /opt/manufacturing
git fetch -q origin main
if [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && [ "${1:-}" != "--force" ]; then
  exit 0
fi
echo "$(date -Is) updating to $(git rev-parse --short origin/main)"
git reset -q --hard origin/main
docker compose up -d --build
docker image prune -f >/dev/null
