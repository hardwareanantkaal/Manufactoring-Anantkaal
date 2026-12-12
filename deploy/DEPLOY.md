# Deploying to the Contabo VPS

## First time (one command)

SSH into the server as root and run:

```bash
curl -fsSL https://raw.githubusercontent.com/hardwareanantkaal/Manufactoring-Anantkaal/main/deploy/install.sh | bash
```

It asks for the admin email and password and your MQTT login (press Enter to skip if none). Everything else is automatic:

* installs Docker, Nginx and Certbot
* generates the database password and the login cookie secret
* builds and starts the site, database and background worker
* sets up Nginx and a free HTTPS certificate for manufacturing.anantkaal.com
  (the DNS A record must point to the server first)
* turns on **automatic updates**: every 5 minutes the server checks GitHub and
  rebuilds when there is new code. Pushing to `main` is all a deploy needs.

Settings live in `/opt/manufacturing/.env`. Run the installer again any time; it keeps your passwords and data.

## Useful commands

```bash
cd /opt/manufacturing
docker compose logs -f web worker      # live logs
bash deploy/update.sh --force          # update right now
systemctl list-timers manufacturing-update.timer
docker compose exec db pg_dump -U anantkaal manufacturing | gzip > backup-$(date +%F).sql.gz
```

## How it connects to MQTT

The web app and worker use the server's own network, so they reach the broker that already runs on the VPS at `127.0.0.1:1883`. No broker changes are needed.
