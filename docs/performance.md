# Local performance suite

Install the browser test dependencies described in the README and start Docker. Run the suite from the project root:

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/check-performance.js
```

The command builds temporary, uniquely tagged images and runs the browser smoke check, network tests with 2, 4 and 8 participants, a short endurance cycle, and capacity checks with 3 and 6 rooms. It uses synthetic Chrome media and isolated temporary Docker containers. The lab needs Docker's `NET_ADMIN` capability and loopback ports 3894, 3895, 49884, 49885 and 44445 available. Run only one suite at a time.

Each run creates a fresh directory under `performance-results/` with a manifest, logs, raw reports and a summary. Failed cases are recorded and the remaining cases continue; the command exits unsuccessfully if any case fails. Set `PERFORMANCE_DIR` to a new path to choose the results directory. Set `SAMPLE_SECONDS` from 10 to 120 for capacity samples. For an overnight endurance run, set `SOAK_HOURS=8`; the duration is a minimum and a cycle finishes before the test stops. Keep the computer and Docker running throughout.

The network profiles and measurement limits are described in the [README](../README.md#check-degraded-networks-and-endurance). Capacity results reflect this machine and synthetic clients, not a production guarantee; see [capacity](capacity.md).

## Reading a run

Open `summary.md` in the output directory. It links each case to its log. The manifest records the case status and the raw reports contain the individual measurements. To regenerate the summary after an interruption, run `node scripts/performance-summary.js path/to/results`. A case left in the running state has no verified exit status.

The loss-only step separates random packet drops from congestion. In the combined profiles, the shared rate limit and queue can cause more loss than the configured random percentage. The raw report includes the active Linux queue settings. The network table counts intervals where a tab received audio energy from every other microphone. Brief gaps within one interval can still affect speech. Check concealment and loss alongside this count. Profile means use available tab samples and omit missing counters. The recovery time includes the forced signaling reconnect and the browser check interval. A successful recovery does not guarantee uninterrupted audio during the outage.

The two-person test also checks the camera encoder after network recovery. It temporarily supplies outgoing bandwidth estimates of 200 and 1,200 kbit/s in the receiving browser, then verifies that its camera sender applies the 150 and 500 kbit/s caps. It checks that the weak-connection notice appears and clears, then removes the estimate and records the actual server camera score. This exercises the adaptation policy separately because shaping server egress does not control the browser’s upload estimate.

The short soak checks repeated setup and teardown. Compare idle heap usage, resident memory and participant counts across cycles. Garbage collection can change individual readings. Use a longer run to investigate trends and check the recorded cycle count before drawing conclusions.
