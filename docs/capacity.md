# Local capacity experiment

`scripts/check-capacity.js` starts a disposable container limited to one CPU and 512 MiB, creates two people per room, and sends Chrome's synthetic microphone and camera streams through Talk. Each participant has a separate browser window so incoming cameras stay active. Each listener must receive at least ten audio packets per second on average and decode new video frames. The final scrape must show one active microphone and one incoming audio and video subscription per listener. Echo warnings from identical fake microphones are acknowledged during the run. The temporary container and its tmpfs data are removed afterward. TCP uses a Docker-assigned loopback port and UDP uses loopback port 44445; stop if that UDP port is in use.

Install Chrome and the optional `puppeteer-core` dependency, build the local image, then run:

```sh
npm install --no-save --package-lock=false puppeteer-core@26.3.0
docker build -t talk-capacity-local .
CHROME='/path/to/chrome' ROOMS=3 SAMPLE_SECONDS=20 node scripts/check-capacity.js
CHROME='/path/to/chrome' ROOMS=6 SAMPLE_SECONDS=20 node scripts/check-capacity.js
```

`ROOMS` accepts 1–8 and `SAMPLE_SECONDS` 10–120. Set `IMAGE` to test a different local image. Output includes packet and decoded frame counts, app metrics, CPU over the interval and a Docker resource snapshot. The image must support the app's normal environment variables and contain `sh`. CPU is a percentage of one core; Docker memory is a snapshot while worker memory is a peak.

The results describe a local workload. A short run cannot establish maximum capacity, sustained call quality or performance on a specific VPS. Chrome shares the host with Docker. Keep the hardware, sample duration and room count consistent when comparing runs.

In a local ARM64 Docker run on December 22, 2026, all listeners received audio and decoded video during each ten-second sample. Three rooms sustained six incoming video paths at a minimum of 19.9 frames/s per viewer, with 44.6 MiB of container memory. Six rooms sustained twelve paths at a minimum of 19.7 frames/s, with 49.2 MiB. The media worker averaged 4.4% and 8.1% of one core respectively.
