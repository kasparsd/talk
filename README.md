# talk

Tiny self-hosted voice and video rooms, so cousins can chat while playing Minecraft. One Node.js process, one Svelte page, no accounts, no database, no third parties.

- Voice on, camera off by default
- An admin creates rooms; each has its own join passwords, shared as invite links
- Up to 8 people per room
- Screen sharing from computers; join notifications; English and Latvian

<p>
  <img src="docs/screenshots/join.png" width="30%" alt="Joining from an invite link: only the name is asked">
  <img src="docs/screenshots/invite.png" width="30%" alt="Alone in a room, with the invite link to copy">
  <img src="docs/screenshots/call.png" width="30%" alt="A call with four people">
</p>

## Try it locally

Needs Node.js 22 or newer.

```bash
npm install
```

```bash
npm run build
```

```bash
ADMIN_PASSWORD=local-admin-password npm start
```

Open <http://localhost:3000/admin>, log in, create a room and copy its invite link into two tabs. Use headphones, or the two tabs will echo.

To let other people in, follow the [deployment guide](docs/deployment.md).

## Develop

```bash
npm start
```

```bash
npm run dev
```

Run these in two terminals with `ADMIN_PASSWORD` set in `.env`, then open the address Vite prints. `npm test` runs the server tests.

### Update the screenshots

Run this after a change to how the app looks, and commit the images. The script starts its own Vite server and uses a made-up call.

```bash
npm install --no-save --package-lock=false playwright@1.63.0
npx playwright install chromium
node tools/screenshots.js
```

### Check a live call locally

The optional browser check uses an isolated server, a temporary Chrome profile and three participants with simulated microphones, cameras and screen capture. It checks incoming audio energy and decoded frames in background tabs, reconnects the sharer, restarts the server, checks mute and share controls, then verifies that leaving stops capture. No physical devices or running Talk server are needed.

Set `PEOPLE=8` on the last command to exercise a full room. The check verifies that hidden tabs still receive audio and that incoming video pauses unless a picture-in-picture window is open.

With Node.js 22.12 or newer and Chrome installed, run the following from the project root. Set `CHROME` to your browser executable.

```bash
npm install --no-save --package-lock=false puppeteer-core@26.3.0
npm run build
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/check-call.js
```

### Measure a call

During a real call, open **Settings → Performance → Start measuring**. Keep the call open, try a scenario, then choose **Stop measuring** and **Download JSON**. Measurements stay in that tab. Download before leaving or starting another run. See [performance measurements](docs/architecture.md#performance-measurements) for the fields and limits.

To compare test runs, add `REPORT` to the browser check above. Use a new filename each time. The runner reads the same in-app measurements, queries its own isolated server and adds Chrome process measurements.

```bash
PEOPLE=8 REPORT=/tmp/talk-before.json CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/check-call.js
```

### Run the performance suite

Run the smoke, network, endurance and capacity checks together with the [local performance suite](docs/performance.md).

### Check degraded networks and endurance

After installing the browser test dependencies above, export `CHROME` and run these commands with Docker. The test image adds Linux traffic control to an isolated local Talk server. Only this test container gets `NET_ADMIN`. The app uses temporary rooms and loopback ports 3894 and 49884, 3895 and 49885 for endurance runs, or 3896 and 49886 for the single-viewer test.

```bash
docker build -t talk:lab-base .
docker build -f scripts/lab.Dockerfile -t talk:lab .
VIEWER_NETWORK=1 PEOPLE=3 LAB_IMAGE=talk:lab REPORT=/tmp/talk-viewer.jsonl node scripts/check-call.js
for n in 2 4 8; do
  PEOPLE=$n LAB_IMAGE=talk:lab REPORT=/tmp/talk-$n.jsonl node scripts/check-call.js
done
SOAK_HOURS=8 PEOPLE=2 LAB_IMAGE=talk:lab REPORT=/tmp/talk-soak.jsonl node scripts/check-call.js
```

Use new report paths each time. During screen sharing, the lab measures an unshaped baseline, 5% packet loss alone and three combined profiles with 1%, 5% and 10% loss, 50–500 ms added delay, 10–50 ms jitter and 5 Mbit/s down to 256 kbit/s. These are aggregate server egress limits shared by all participants, including signaling. Compare the per-tab samples in each JSONL record for audible streams, loss, concealment and decoded frames. Passing the recovery check means media returned after a five-second outage and a forced signaling reconnect. It does not imply uninterrupted audio during congestion.

The endurance run repeats light impairment, screen sharing, outage, reconnect and teardown against one server. Compare the empty-room samples for memory growth. Keep Docker and the computer running for the duration. See [the capacity experiment](docs/capacity.md) for concurrent rooms.

## Documentation

This README is the root; everything else lives in [docs/](docs/).

| Document | Contents |
|---|---|
| [Performance](docs/performance.md) | Reproducible local performance suite |
| [Product](docs/product.md) | Who it is for, scope and trust model |
| [Architecture](docs/architecture.md) | Design decisions, layout, configuration, limits |
| [Protocol](docs/protocol.md) | WebSocket signaling contract |
| [Interface](docs/ui.md) | Look, layout and copy rules |
| [Deployment](docs/deployment.md) | Docker or Node setup, nginx, TLS, firewall, monitoring, troubleshooting |
| [Releases](docs/releases.md) | Release notes, versions and the published image |

Inspired by [MiroTalk SFU](https://github.com/miroslavpejic85/mirotalksfu), written from scratch and much smaller.

## License

[MIT](LICENSE)
