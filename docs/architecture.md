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
src/push.js        join notifications: VAPID keys, subscriptions (push.json), sending
client/            Svelte 5 app: App.svelte, components/, lib/{call,admin}.svelte.js, app.css
vite.config.js     Vite build: client/ → dist/
test/              node:test suites
```

Runtime dependencies: `mediasoup`, `ws`, `web-push`, `mediasoup-client` (bundled into the browser code). Build dependencies: `svelte`, `vite`, `@sveltejs/vite-plugin-svelte`. No database: saved rooms live in one JSON file, calls only in memory.

The UI is plain Svelte 5 (runes), not SvelteKit: there are three screens (join, call, admin), no router library and no server rendering, so the build output is a few static files that `src/http.js` serves. At startup the server also prepares Brotli and gzip copies of JavaScript and CSS files of at least 1 KiB, and serves Brotli where the browser accepts it, so a proxy needs no compression setup. In development, `npm run dev` runs Vite with `/ws` proxied to the Node server on port 3000.

## Configuration

Environment variables, optionally from `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `METRICS_TOKEN` | unset | Enables [read-only monitoring](deployment.md#monitoring). At least 16 printable ASCII characters without spaces, distinct from the admin password |
| `ADMIN_PASSWORD` | required | Manages rooms, at least 12 characters |
| `DATA_DIR` | `data` | Folder for `rooms.json` and `push.json`, must be writable |
| `ANNOUNCED_ADDRESS` | `127.0.0.1` (warns) | Public IP or DNS name browsers send media to |
| `HOST` | `127.0.0.1` | HTTP listen address |
| `PORT` | `3000` | HTTP listen port |
| `RTC_PORT` | `44444` | Media port, UDP and TCP |
| `RTC_LISTEN_IP` | `0.0.0.0` | Media listen address |
| `TLS_CERT`, `TLS_KEY` | unset | PEM paths; set both to serve HTTPS without nginx |
| `MAX_PEERS` | `8` | People per room |
| `TRUST_PROXY` | `0` | `1` to read the client IP from the last `X-Forwarded-For` entry and the scheme from `X-Forwarded-Proto` |
| `PUSH_SUBJECT` | `https://<ANNOUNCED_ADDRESS>` | Contact URL (`https:` or `mailto:`) sent to push services. Falls back to the project URL when the address is not a public host name |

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

Rooms are stored in `DATA_DIR/rooms.json` (mode `0600`), written atomically on every change. Join passwords are stored **readable** on purpose: they are invite codes the admin needs to copy again, and they only open a call. The admin password is never stored. Each room also keeps `lastActive`, the time someone last joined or left it, so the admin page can say when it was last used; a failed write of that is logged and never stops a call. A damaged file stops the server at startup instead of being overwritten.

## Screen sharing, views and background

A screen share is a third producer (`screen`) beside `mic` and `cam`, at most one per room, up to 1280×720 at 15 fps and 1.5 Mbit/s, without system sound. A second simulcast layer at one third of each dimension, 2 fps and 96 kbit/s lets individual viewers request occasional pictures. The button exists only where the browser can capture. A full room adds up to 10.5 Mbit/s of video payload on server egress. Sharing a whole screen can show private things to the room, so the button says it is on for as long as it runs.

iPadOS and iOS may suspend a page in the background, which no page can prevent. The client sets the audio session type, and on return reconnects at once, resumes playback and reacquires ended devices without unmuting anyone. The echo monitor is off on iOS. Elsewhere it runs only with a live session and an enabled mic. A disconnect releases its audio context and the next connection starts a fresh monitor. None of this has been tried on a real device.

`?mock=N` on `/` renders the call screen with made-up people from `client/lib/mock-call.svelte.js`, with no server or devices.

## Notifications and previews

`client/public/sw.js` only shows push messages and opens the room when one is tapped; there is no offline cache. Notifications are opt-in per room and device, and go out when someone enters: not on automatic reconnects, not twice for a name within 5 minutes, and never by push to a device that is in the room. A device in the call instead shows its own notification for that room when Talk's window is not focused, by messaging the service worker; the server's 5 minute limit does not apply there. A subscription belongs to the join password that made it and is removed with it or with the room, and when the push service reports it gone. At most 50 per room. The server only sends to known push services. `push.json` (mode `0600`) holds the VAPID keys and subscriptions. iOS offers this only to apps added to the Home Screen (a notification has arrived on an iPhone that way; desktop Safari is not tested yet).

`index.html` carries Open Graph tags with a `%ORIGIN%` placeholder that `src/http.js` fills from the request.

## Media

- Codecs: Opus (in-band FEC, DTX, requested average cap 20 kbit/s and 40 ms packets) and VP8. Every target browser has both.
- Microphone: echo cancellation, noise suppression, auto gain. Muting pauses the producer and disables the track.
- Echo safety net (client only, on top of browser echo cancellation): `client/lib/echo.js` compares the loudness of this mic with what this device is playing. A consistent delayed copy (correlation ≥ 0.85 at 50–1000 ms, five windows in a row) or 3 s of loud narrow-band howl mutes the mic; after the person unmutes it stays out of the way for 2 minutes. It is tuned on synthetic signals only, to miss an echo rather than mute a child who is talking; not yet tried on real speakers.
- Camera: ideally 480×480, 24 fps, at most 500 kbit/s, one layer. Turning it off closes the producer and stops the track, so the camera light goes out.
- A hidden tab pauses its incoming camera and screen subscriptions at the server. Audio, outgoing capture and the speaker window keep working. Returning to the tab resumes video.
- While a camera is being sent, the visible tab samples the selected connection’s available outgoing bitrate every 5 seconds. Two estimates below 400 kbit/s lower the camera cap from 500 to 150 kbit/s; six above 900 kbit/s restore it. After 12 valid low-cap samples it also briefly tries the normal cap, since a low cap can prevent bandwidth estimates from rising. Missing estimates reset the streak. Only Chromium reports the estimate, so other browsers ask the server instead (`cameraScore`): mediasoup does not estimate a sender’s bandwidth here, but it scores the camera it receives from 0 to 10 by what was lost, and a score of 6 or less counts as a low estimate, 9 or more as a high one. That sees loss, not delay, so it reacts later than the browser’s own estimate. While the camera is lowered the call shows a “Weak connection” note. Browsers without encoder controls keep their existing behavior. Audio and screen sharing are unchanged.
- Each listener samples incoming audio every two seconds, including in the background when timers run. Two consecutive elevated readings of at least 20 packets trigger a reduction. At 8% loss, level 1 keeps one speaker camera and requests the small screen layer. At 15%, level 2 removes cameras. At 30%, level 3 pauses the share too and selects up to two recent unmuted remote speakers. The server still observes every mic so a new speaker can take a place. After three readings below 6% loss or with too few packets, the listener tries one level higher quality. If that fails within about 10 seconds, the next try waits twice as long, up to 16 seconds. Each listener decides independently.
- Packets can also be late without being lost, when a router holds them in a long queue. The same sampling compares the time in the server’s RTCP sender reports with when they arrive. More than 300 ms above the quickest report of the last minute, twice in a row and not shrinking, raises the level by one. A reading without a new report neither counts nor starts over. Quality returns only once the delay is back under that. Only the change matters, so the two clocks need not agree, and a busy upload does not count. A lasting change of route becomes the new normal within a minute. A browser that does not report sender reports keeps the loss rules alone.
- Active speaker: mediasoup `AudioLevelObserver` per room.
- Worst case per person with 8 cameras: about 0.5 Mbit/s up, 3.5 Mbit/s down. The server sends about 30 Mbit/s for one full room.

## Performance measurements

The optional **Performance** panel samples the two WebRTC transports about every two seconds, even with Settings closed. It keeps the last 1,800 samples (about an hour) in memory until the next run or leaving. Hidden tabs can sample less often. Neither the server nor other participants receive browser diagnostics. Only the latest sample is available as a `talk-performance` User Timing mark while running. The export excludes raw WebRTC reports, network addresses, identifiers, display names, room names and credentials.

- `time` is Unix time in milliseconds. Each record includes connection state, participant count, successful reconnects since joining, visibility, small window, capture, mute and camera fallback state. `download_level` runs from 0 (normal) through 3 (voices only). Intentionally paused microphone subscriptions are excluded from audio metrics. A null `media` means the transport is unavailable or warming up after starting or reconnecting.
- Rates use the elapsed time between WebRTC reports for each matching stream. Send and receive are RTP payload kilobits per second. Frame rates sum all streams. Camera and screen counts require decoded frames. Audio streams require received packets and audible streams require increasing audio energy. Neither guarantees speaker output.
- Audio and video loss are packet-weighted. Concealment is the percentage of incoming audio samples the browser replaced. Jitter and round trip are the highest reported values across active audio streams and nominated connections respectively. Unavailable percentages and timing readings show as a dash. Drops, freezes and codec work in milliseconds cover the sample interval. Missing event counters contribute zero.
- The [browser check](../README.md#measure-a-call) waits for a complete interval in each scenario, using `interval_start` and `time` in milliseconds to exclude samples that began in the previous one. It combines one sample per tab with [server measurements](deployment.md#monitoring) and process CPU during each scenario. 100% CPU means one core. Chrome RSS sums processes and can double count shared pages. It is null where process statistics are unavailable. Keep hardware, participants and scenarios consistent when comparing runs. Check the exit status because a failed run can leave a partial report. Identical simulated microphones can trigger echo protection. In report mode the runner uses the in-app echo flag to press **Unmute**, records the intervention under `echoEvents`, and repeats the media assertions. It leaves intentionally muted microphones alone.

## Safety and limits

- Passwords are compared in constant time. They travel in the WebSocket `join` or `adminLogin` message, and in invite links only in the URL fragment, which browsers never send to the server. The browser removes the fragment immediately and only remembers a new join password once connected. The admin page keeps the admin password in memory only.
- 5 wrong passwords from one IP lock it out for 1 minute, counted separately for joining and for admin.
- A socket that has not joined within 10 s is closed. Messages are capped at 64 KiB.
- If a browser sends an `Origin` header, its host must match `Host`.
- At most `MAX_PEERS` (8) people per room, 50 rooms and 20 passwords per room. One mic and one camera producer per person, two transports per person.
- Strict CSP (`default-src 'self'`), no third-party requests from the browser. The server's only outside requests are push notifications.
- A ping every 20 s removes dead connections.
