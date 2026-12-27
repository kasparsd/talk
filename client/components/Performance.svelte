<script>
  import { isFloating } from '../lib/platform.js';
  import { t } from '../lib/i18n.svelte.js';

  let { call } = $props();
  let running = $state(false);
  let latest = $state.raw(null);
  const history = [];
  const mark = 'talk-performance';

  $effect(() => {
    if (!running) return;
    const sample = call.performanceSampler();
    let stopped = false;
    let timer;
    let previousTime = null;
    async function read() {
      const data = await sample().catch(() => null);
      if (stopped) return;
      latest = {
        time: Date.now(), interval_start: previousTime, status: call.status, reconnects: call.reconnects,
        participants: call.status === 'connected' ? call.peers.length + 1 : null,
        hidden: document.hidden, small_window: isFloating(),
        echo_muted: call.echoMuted, muted_by_peer: !!call.mutedBy,
        mic: call.micOn && call.hasMic, camera: call.camOn, sharing: !!call.screenTrack,
        download_level: call.downloadLevel, cameras_paused: call.camerasPaused, media: data,
      };
      previousTime = latest.time;
      history.push(latest);
      if (history.length > 1800) history.shift();
      performance.clearMarks(mark);
      performance.mark(mark, { detail: latest });
      timer = setTimeout(read, 2000);
    }
    read();
    return () => {
      stopped = true;
      clearTimeout(timer);
      performance.clearMarks(mark);
    };
  });

  function toggle() {
    if (!running) {
      history.length = 0;
      latest = null;
    }
    running = !running;
  }

  function download() {
    const link = document.createElement('a');
    link.download = 'talk-performance.json';
    link.href = URL.createObjectURL(new Blob([JSON.stringify(history)], { type: 'application/json' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  const rows = [
    ['receive', 'receive_kbps', 'kbps'], ['send', 'send_kbps', 'kbps'],
    ['roundTrip', 'rtt_ms', 'ms'], ['jitter', 'jitter_ms', 'ms'],
    ['audioLoss', 'audio_loss_pct', '%'], ['concealment', 'concealed_pct', '%'],
    ['decoded', 'decoded_fps', 'fps'], ['encoded', 'encoded_fps', 'fps'],
  ];
  const number = (value) => value == null ? '—' : value.toFixed(1);
  const media = $derived(latest?.media);
</script>

<details class="performance">
  <summary>{t('performance')}{running ? ' •' : ''}</summary>
  <p>{t('performanceHint')}</p>
  <button aria-pressed={running} onclick={toggle}>{t(running ? 'stopMeasuring' : 'startMeasuring')}</button>
  {#if media}
    <dl>
      {#each rows as [label, key, unit]}
        <dt>{t(label)}</dt><dd>{number(media[key])} {unit}</dd>
      {/each}
    </dl>
  {:else if running}
    <p>{t('measuring')}</p>
  {/if}
  {#if latest}
    <button onclick={download}>{t('downloadStats')}</button>
  {/if}
  {#if call.server}
    <dl>
      <dt>{t('serverVersion')}</dt><dd>{call.server.version}</dd>
      {#if call.server.revision}<dt>{t('revision')}</dt><dd title={call.server.revision}>{call.server.revision.slice(0, 7)}</dd>{/if}
    </dl>
  {/if}
</details>
