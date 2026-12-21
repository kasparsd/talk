# Architecture

## Key decision: a small SFU, not peer-to-peer mesh

| | Mesh (browser to browser) | SFU (server forwards) |
|---|---|---|
| Upload per kid | grows with every person | one stream |
| CPU beside Minecraft | one encode per person | one encode |
| Home routers / NAT | often needs a TURN relay | clients only dial a public server |
| Home IP addresses | shown to other participants | shown to the server only |
| Server complexity | tiny, plus TURN | one media library |

The SFU wins, mainly because it removes TURN and keeps games smooth. We use [mediasoup](https://mediasoup.org): mature, ships a prebuilt worker, and can serve all media on **one port**.

## Shape

```
browser ──HTTPS/WSS──▶ nginx (optional) ──HTTP/WS──▶ node (PORT 3000)
   │                                                   │
   └──────────── SRTP over UDP (TCP fallback) ──▶ mediasoup worker (RTC_PORT 44444)
```

Media never passes through nginx. `RTC_PORT` must be reachable directly.

## Source layout

```
src/index.js       entry: config, worker, HTTP(S) server, shutdown
src/config.js      environment parsing and validation
src/http.js        static files from dist/ (loaded at startup), /healthz, security headers
src/signaling.js   WebSocket: auth, limits, request dispatch
src/room.js        live calls: peers, transports, producers, consumers
src/store.js       saved rooms and their passwords (rooms.json)
client/            Svelte 5 app: App.svelte, components/, lib/{call,admin}.svelte.js, app.css
vite.config.js     Vite build: client/ → dist/
test/              node:test suites
```

Runtime dependencies: `mediasoup`, `ws`, `mediasoup-client` (bundled into the browser code). Build dependencies: `svelte`, `vite`, `@sveltejs/vite-plugin-svelte`. No database: saved rooms live in one JSON file, calls only in memory.

The UI is plain Svelte 5 (runes), not SvelteKit: there are three screens (join, call, admin), no router library and no server rendering, so the build output is a few static files that `src/http.js` serves. In development, `npm run dev` runs Vite with `/ws` proxied to the Node server on port 3000.

## Configuration

Environment variables, optionally from `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `ADMIN_PASSWORD` | required | Manages rooms, at least 12 characters |
| `DATA_DIR` | `data` | Folder for `rooms.json`, must be writable |
| `ANNOUNCED_ADDRESS` | `127.0.0.1` (warns) | Public IP or DNS name browsers send media to |
| `HOST` | `127.0.0.1` | HTTP listen address |
| `PORT` | `3000` | HTTP listen port |
| `RTC_PORT` | `44444` | Media port, UDP and TCP |
| `RTC_LISTEN_IP` | `0.0.0.0` | Media listen address |
| `TLS_CERT`, `TLS_KEY` | unset | PEM paths; set both to serve HTTPS without nginx |
| `MAX_PEERS` | `8` | People per room |
| `TRUST_PROXY` | `0` | `1` to read the client IP from the last `X-Forwarded-For` entry |

## URLs

| URL | Screen |
|---|---|
| `/` | Join |
| `/room/<name>` | Join, room filled in |
| `/room/<name>#<password>` | Invite link |
| `/admin` | Admin |

`src/http.js` serves `index.html` for these paths and answers 404 for anything unknown. The client picks the screen from the path; moving between screens is a normal page load. The password is in the fragment, which browsers never send to a server, so it stays out of access logs.

## Access and storage

Only the admin, who knows `ADMIN_PASSWORD`, can list, create and delete rooms. Each room has any number of labelled join passwords, for example one per household, so one can be revoked without changing the others. A room with no passwords cannot be joined.

Rooms are stored in `DATA_DIR/rooms.json` (mode `0600`), written atomically on every change. Join passwords are stored **readable** on purpose: they are invite codes the admin needs to copy again, and they only open a call. The admin password is never stored. A damaged file stops the server at startup instead of being overwritten.

## Media

- Codecs: Opus (in-band FEC, DTX) and VP8. Every target browser has both.
- Microphone: echo cancellation, noise suppression, auto gain. Muting pauses the producer and disables the track.
- Camera: 640×360, 24 fps, at most 500 kbit/s, one layer. Turning it off closes the producer and stops the track, so the camera light goes out.
- Active speaker: mediasoup `AudioLevelObserver` per room.
- Worst case per person with 8 cameras: about 0.5 Mbit/s up, 3.5 Mbit/s down. The server sends about 30 Mbit/s for one full room.

## Safety and limits

- Passwords are compared in constant time. They travel in the WebSocket `join` or `adminLogin` message, and in invite links only in the URL fragment, which browsers never send to the server. The admin page keeps the admin password in memory only.
- 5 wrong passwords from one IP lock it out for 1 minute, counted separately for joining and for admin.
- A socket that has not joined within 10 s is closed. Messages are capped at 64 KiB.
- If a browser sends an `Origin` header, its host must match `Host`.
- At most `MAX_PEERS` (8) people per room, 50 rooms and 20 passwords per room. One mic and one camera producer per person, two transports per person.
- Strict CSP (`default-src 'self'`), no third-party requests.
- A ping every 20 s removes dead connections.
