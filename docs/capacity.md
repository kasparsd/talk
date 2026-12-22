# Local capacity experiment

`scripts/check-capacity.js` starts a disposable container limited to one CPU and 512 MiB, creates two people per room, and sends Chrome's synthetic microphone and camera streams through Talk. Each listener must receive at least ten audio packets per second on average and all microphones and audio subscriptions must be active at the final scrape. Echo warnings from identical fake microphones are acknowledged during the run. The temporary container and its tmpfs data are removed afterward. TCP uses a Docker-assigned loopback port and UDP uses loopback port 44445; stop if that UDP port is in use.

Install Chrome and the optional `puppeteer-core` dependency, build the local image, then run:

```sh
npm install --no-save --package-lock=false puppeteer-core@26.3.0
docker build -t talk-capacity-local .
CHROME='/path/to/chrome' ROOMS=3 SAMPLE_SECONDS=20 node scripts/check-capacity.js
CHROME='/path/to/chrome' ROOMS=6 SAMPLE_SECONDS=20 node scripts/check-capacity.js
```

`ROOMS` accepts 1–8 and `SAMPLE_SECONDS` 10–120. Set `IMAGE` to test a different local image. Output includes packet counts, app metrics, CPU over the interval and a Docker resource snapshot. The image must support the app's normal environment variables and contain `sh`. CPU is a percentage of one core; Docker memory is a snapshot while worker memory is a peak.

On December 21, 2026, a local Docker Desktop run of `talk:lab-base` with a 20-second interval produced these observations:

| Rooms | People | Packets received per listener | Node CPU | Worker CPU | Container memory | Active audio / video subscriptions |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | 6 | 1,014–1,029 | 0.77% | 8.31% | 35.08 MiB | 6 / 1 |
| 6 | 12 | 1,034–1,060 | 2.49% | 13.43% | 37.95 MiB | 12 / 1 |

These are short observations, not a maximum capacity or production sizing guarantee. Background tabs suspend most video subscriptions, and the synthetic cameras and microphones do not represent all real workloads. The test does not measure video decoding, loss, user experience, sustained load, network bottlenecks, real Internet latency, TURN, or a specific VPS CPU. Chrome runs outside the server container and shares the host with Docker; resource caps do not emulate a VPS's hardware or network. Repeat on the target system with representative room sizes, video, network conditions and duration before planning capacity.
