# Deployment

You need a Linux server with Node.js 22 or newer, a DNS name, and a TLS certificate. Browsers only allow the microphone on HTTPS (or `localhost`).

## Docker (recommended)

CI publishes `ghcr.io/kasparsd/talk` ([releases](releases.md)). `edge` follows `main`; to stay on a release, set `TALK_IMAGE=ghcr.io/kasparsd/talk:0.1.0` in `.env`. The server needs only [`compose.yaml`](../compose.yaml) and a `.env`:

```ini
ADMIN_PASSWORD=a-long-password-only-you-know
ANNOUNCED_ADDRESS=talk.example.com
TRUST_PROXY=1
# HTTP_PORT=3010    if 3000 is taken
```

```bash
chmod 600 .env && docker compose pull && docker compose up -d
```

To update, run the last command again. Rooms are kept in the `data` volume. Then set up [the media port](#3-open-the-media-port) and [nginx](#4-nginx) as below, using your `HTTP_PORT` in `proxy_pass`.

Run `docker compose logs -f --no-log-prefix talk` to follow the server. Talk writes one JSON record per event with UTC `time`, `level` and `message`. Lifecycle events go to stdout and warnings and fatal errors go to stderr. The server omits routine request and participant logs. Compose rotates the Docker JSON logs at 10 MiB and retains up to three files. If you use a custom Docker logging driver, replace the service’s `logging` block with your settings.

The runtime contains Node, the compiled media worker, server dependencies and the built client. Run npm commands in a source checkout. When upgrading mediasoup, check that the installer-only packages removed in the Dockerfile are still unused at runtime.

The rest of step 1, step 2 and step 5 are only for running without Docker.

## 1. Install

```bash
git clone <your repo> /opt/talk
cd /opt/talk
npm ci
npm run build
cp .env.example .env
```

`npm ci` downloads a prebuilt mediasoup worker. If none exists for your platform it compiles one, which needs `python3`, `make` and a C++ compiler. If npm reports that mediasoup's install script was blocked, run `npm install-scripts approve mediasoup` and install again.

## 2. Configure

Edit `.env`:

```ini
ADMIN_PASSWORD=a-long-password-only-you-know
ANNOUNCED_ADDRESS=talk.example.com
TRUST_PROXY=1
```

`ANNOUNCED_ADDRESS` must resolve to the address the internet reaches your server on. All settings are listed in [architecture.md](architecture.md#configuration).

After starting the server, open `https://talk.example.com/admin`, log in, create a room and use **Copy link** to invite people.

## 3. Open the media port

Allow **both UDP and TCP** on port 44444, for example:

```bash
sudo ufw allow 44444
```

On a home server behind a router, forward UDP and TCP 44444 to it. Kids on the same home network as the server connect through the public address too, which needs a router that supports hairpin NAT.

With nginx, only ports 443 and 44444 need to be open. Port 3000 stays on localhost.

## 4. nginx

```nginx
server {
    listen 443 ssl;
    server_name talk.example.com;
    ssl_certificate     /etc/letsencrypt/live/talk.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/talk.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $http_connection;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 1h;
    }
}
```

Keep `$http_host`: the server rejects WebSocket connections whose `Origin` does not match `Host`.

### Without nginx

```ini
HOST=0.0.0.0
PORT=443
TLS_CERT=/path/fullchain.pem
TLS_KEY=/path/privkey.pem
TRUST_PROXY=0
```

Ports below 1024 need the capability shown below. The service user must be able to read the key. Restart after the certificate renews.

## 5. Run as a service

`/etc/systemd/system/talk.service`:

```ini
[Unit]
Description=talk
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/talk
ExecStart=/usr/bin/npm start
Restart=always
User=talk
# Only without nginx, on ports below 1024:
# AmbientCapabilities=CAP_NET_BIND_SERVICE

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system talk
```

```bash
sudo install -d -o talk -g talk -m 700 /opt/talk/data
```

```bash
sudo systemctl enable --now talk
```

## Monitoring

Open **Server status** in `/admin` for current room, participant, microphone, camera and screen share counts, uptime, media bandwidth and memory. It refreshes with the room list every five seconds. No monitoring credentials are needed in the browser.

`GET /healthz` is a public process check. To enable the two read-only monitoring endpoints, generate a separate random secret (for example with `openssl rand -hex 32`), set `METRICS_TOKEN` in the server environment and restart Talk. Use HTTPS or loopback. Keep the token out of URLs. Without configuration both endpoints return 404. Missing or invalid authorization returns 401 when enabled.

- `GET /stats` returns JSON. With the token in your shell environment, run `curl -fsS -H "Authorization: Bearer $METRICS_TOKEN" https://talk.example.com/stats`.
- `GET /metrics` exposes the same numbers in Prometheus text format with a `talk_` prefix. Save just the token in a file readable by Prometheus and add this job under `scrape_configs`.

```yaml
- job_name: talk
  scheme: https
  authorization:
    type: Bearer
    credentials_file: /etc/prometheus/talk-token
  static_configs:
    - targets: ["talk.example.com"]
```

Counts are server-wide, with no names or room labels. Active rooms have at least one joined participant. Media counts exclude paused sources. Subscriptions count unpaused forwarding paths, including screen shares under video. They cannot establish that a browser decoded the stream. Node.js and the mediasoup worker have separate cumulative CPU seconds. Memory includes Node.js current RSS, heap used, heap total and external memory, and worker peak RSS. Connection counters count rejected join requests, failed transport creation or connection requests, unauthenticated WebSocket timeouts, and rejected WebSocket origins. They count server-observed failures, not client-side network or media failures; they reset on restart. Import [the Grafana dashboard](grafana-dashboard.json) and select the Prometheus data source used to scrape Talk. Media input and output are the sum of the worker’s transport bitrates, in bits per second. These readings share a one-second cache and can be absent while the worker is unavailable. Use host counters for total network traffic. Per-tab [performance measurements](architecture.md#performance-measurements) remain local.

## Updating

```bash
git pull && npm ci && npm run build && sudo systemctl restart talk
```

Anyone in a call reconnects by themselves. Rooms and passwords are in `data/rooms.json`; notification keys and subscriptions are in `data/push.json`. Back up both; losing `push.json` turns everyone's notifications off.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Names appear but no sound | Media port blocked, or wrong `ANNOUNCED_ADDRESS` |
| Page loads, "cannot connect" | nginx is missing the `Upgrade` headers or sends a different `Host` |
| No microphone prompt | Page opened over plain HTTP |
| Works at home, not at school | That network blocks port 44444; try `RTC_PORT=443` on a server where 443/UDP and TCP are free (without nginx on 443) |
