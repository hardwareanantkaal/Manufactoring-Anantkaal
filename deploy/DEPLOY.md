# Deploying to the Contabo VPS (Ubuntu 22.04)

The site needs **HTTPS**: browsers only allow Web Serial (the Flash Station) on secure pages.

## 1. One-time server setup

```bash
# Docker
curl -fsSL https://get.docker.com | sh
# Nginx + certificates
apt-get install -y nginx certbot python3-certbot-nginx
```

DNS: point an `A` record for `manufacturing.anantkaal.com` to the VPS IP.

## 2. Get the code and settings

```bash
git clone <repo-url> /opt/manufacturing && cd /opt/manufacturing
cp .env.example .env
nano .env
```

Set in `.env`:

```
POSTGRES_PASSWORD=<long random>
ADMIN_EMAIL=<admin email>
ADMIN_PASSWORD=<admin password>
SESSION_SECRET=<openssl rand -hex 32>
PUBLIC_API_BASE=https://manufacturing.anantkaal.com/api/v1
# The broker that already runs on the VPS, seen from inside Docker:
MQTT_URL=mqtt://host.docker.internal:1883
MQTT_USERNAME=<broker user>
MQTT_PASSWORD=<broker password>
MQTT_PUBLIC_HOST=<host devices connect to>
MQTT_PUBLIC_PORT=1883
```

`DATABASE_URL` is set by `docker-compose.yml`, you do not need it in `.env`.

If the broker only listens on `127.0.0.1`, make it also listen on the Docker bridge (for Mosquitto add `listener 1883 0.0.0.0` with a password file, and block port 1883 in the firewall if devices should not reach it from outside).

## 3. Start

```bash
docker compose up -d --build
docker compose logs -f web worker
```

## 4. Nginx + HTTPS

```bash
cp deploy/nginx.conf /etc/nginx/sites-available/manufacturing.anantkaal.com
ln -s /etc/nginx/sites-available/manufacturing.anantkaal.com /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d manufacturing.anantkaal.com
```

## Updating

```bash
cd /opt/manufacturing && git pull && docker compose up -d --build
```

## Backups

```bash
docker compose exec db pg_dump -U anantkaal manufacturing | gzip > backup-$(date +%F).sql.gz
```
