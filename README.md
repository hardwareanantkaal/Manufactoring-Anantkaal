# Anantkaal Manufacturing panel

`manufacturing.anantkaal.com`: one admin panel for Anantkaal IoT projects.

Every **project** has two parts:

| Part | What it does |
| --- | --- |
| **Flash Station** | Flash ESP32 / ESP8266 (and S2/S3/C3/C6/H2) `.bin` files from Chrome or Edge over USB serial. Reads chip and MAC, runs serial tests after flashing (Wi-Fi provisioning, self test, read version…), and logs every device. |
| **APIs & MQTT** | Developers create custom HTTP endpoints (`/api/v1/<project>/<endpoint>`) and MQTT topics with their own JSON fields. Data is checked and stored the way you choose: every message, 5-minute (or any) averages, one sample per interval, or latest value only. Live dashboard with drag-and-drop widgets, history explorer, CSV export, generated ESP32 code. |

Stack: Next.js 16 + Node.js, PostgreSQL (Drizzle ORM), MQTT.js, esptool-js (Web Serial).

## Local development (Windows + WSL)

PostgreSQL runs in WSL Ubuntu; the app runs with Node on Windows so Chrome can use Web Serial on `http://localhost:3000`.

```powershell
# 1. one time: install PostgreSQL in WSL and create the database
wsl -d Ubuntu-22.04 -u root -- bash -c "apt-get update && apt-get install -y postgresql"
wsl -d Ubuntu-22.04 -u root -- bash scripts/setup-local-db.sh

# 2. one time: settings and tables
copy .env.example .env.local   # then edit ADMIN_EMAIL / ADMIN_PASSWORD
npm install
npm run db:migrate

# 3. every day (keep WSL running so PostgreSQL stays up)
wsl -d Ubuntu-22.04 -u root -- service postgresql start
npm run dev        # web on :3000 + background worker
```

`npm run dev` starts both the web app and the worker. The worker subscribes to MQTT topics, builds averages every 30 s and deletes old history.

## How the pieces fit

```
Browser (Chrome/Edge) ── Web Serial ──> ESP board on USB
        │
        ▼
Next.js (panel pages + /api/admin/* + public /api/v1/*)  ──┐
                                                           ├──> PostgreSQL
Worker (MQTT subscribe, averages, retention) ──────────────┘
        ▲
        └── existing MQTT broker on the VPS
```

### Device API

* `POST /api/v1/<project>/<endpoint>`: one JSON object, or an array of up to 500. Header `x-api-key: <key>` when the endpoint requires a key. Device id comes from the JSON key (default `deviceId`), the `x-device-id` header or `?device=`.
* `GET /api/v1/<project>/<endpoint>?device=&from=&to=&limit=`: stored history.
* `GET /api/v1/<project>/<endpoint>/latest?device=`: newest value per device.

Replies: `200` ok, `401` wrong key, `404` unknown endpoint, `422` JSON does not match the fields.

### MQTT topics

A topic pattern like `anantkaal/smart-lock/{device}/status` subscribes to `anantkaal/smart-lock/+/status`; the `{device}` part becomes the device id. Payloads must be JSON. Commands can be published from **Settings & keys → Send an MQTT message**.

### Storage modes

| Mode | Stored |
| --- | --- |
| all | every message |
| average | one row per device per interval, numeric fields averaged, other fields = last value |
| sample | first message per device per interval |
| latest | nothing in history, only the live value |

Each stream also has a retention in days (0 = forever).

### Flash Station serial tests

Steps run after flashing at the firmware's monitor baud: **Send** a line, **Expect** a line matching a regex (named groups like `(?<ip>[\d.]+)` are saved in the log), **Delay**. `{{ssid}}`, `{{password}}` or any `{{name}}` becomes an input for the operator; `{{mac}}` is filled automatically.

Merged images (`Merged.ino.bin` from Arduino IDE "Export compiled binary") go at `0x0`. Separate files use the usual offsets: ESP32 bootloader `0x1000` (S3/C3: `0x0`), partitions `0x8000`, boot_app0 `0xe000`, app `0x10000`.

## Production on the Contabo VPS

One command on the server (details in [deploy/DEPLOY.md](deploy/DEPLOY.md)):

```bash
curl -fsSL https://raw.githubusercontent.com/hardwareanantkaal/Manufactoring-Anantkaal/main/deploy/install.sh | bash
```

After that the server updates itself from GitHub every 5 minutes.
