<script>
  import { Copier } from '../lib/copier.svelte.js';
  import { inviteLink } from '../lib/settings.js';
  import CopyResult from './CopyResult.svelte';
  import Icon from './Icon.svelte';
  import Tile from './Tile.svelte';

  let { call } = $props();

  let screen;
  const copier = new Copier();

  const notice = $derived(
    {
      connecting: 'Not connected yet.',
      reconnecting: 'Connection lost. It comes back by itself.',
    }[call.status] ?? '',
  );

  const playSound = (track) => (audio) => {
    audio.srcObject = new MediaStream([track]);
    audio.play().catch((error) => {
      if (error.name === 'NotAllowedError') call.needsTap = true;
    });
    return () => (audio.srcObject = null);
  };

  function playAll() {
    call.needsTap = false;
    // play() must be called directly inside the tap.
    for (const media of screen.querySelectorAll('audio, video')) media.play().catch(() => (call.needsTap = true));
  }

  function joinCall() {
    playAll(); // this press is a gesture: unblock any sound
    call.joinCall();
  }

  const focus = (element) => element.focus();
</script>

<main class="call" bind:this={screen}>
  <h1 tabindex="-1" {@attach focus}>{call.room}</h1>

  <p class="notice" role="status">{notice}</p>
  <p class="notice" role="status">
    {#if call.micProblem}<strong>Listening only</strong>{call.micProblem}{/if}
  </p>
  <div class={call.camProblem && 'problem'} role="alert">
    {#if call.camProblem}<strong>Camera is off</strong>{call.camProblem}{/if}
  </div>
  {#if call.needsTap}
    <div class="notice">
      <p role="status"><strong>No sound yet</strong></p>
      <button onclick={playAll}>Tap to hear</button>
    </div>
  {/if}
  <CopyResult {copier} />

  <ul class="tiles">
    <Tile
      name={call.name}
      self
      muted={!call.micOn || !call.hasMic}
      video={call.camTrack}
      speaking={call.selfId !== null && call.speakerId === call.selfId && call.micOn}
    />
    {#each call.peers as peer (peer.id)}
      <Tile
        name={peer.name}
        muted={peer.muted}
        video={peer.videoPaused ? null : peer.video}
        speaking={call.speakerId === peer.id && !peer.muted}
      />
    {/each}
  </ul>

  {#each call.peers as peer (peer.id)}
    {#if peer.audio}
      <audio {@attach playSound(peer.audio)}></audio>
    {/if}
  {/each}

  <nav aria-label="Call controls">
    {#if call.joined}
      <button
        {@attach focus}
        class={{ off: !(call.micOn && call.hasMic) }}
        aria-label="Mic"
        aria-pressed={call.micOn && call.hasMic}
        aria-busy={call.micBusy || undefined}
        aria-disabled={call.micBusy || undefined}
        onclick={() => call.toggleMic()}
      >
        <Icon name={call.micOn && call.hasMic ? 'mic' : 'micOff'} />
        {call.micBusy ? 'Starting…' : !call.hasMic ? 'No mic' : call.micOn ? 'Mic on' : 'Mic off'}
      </button>
      <button
        aria-label="Camera"
        aria-pressed={call.camOn}
        aria-busy={call.camBusy || undefined}
        aria-disabled={call.camBusy || undefined}
        onclick={() => call.toggleCam()}
      >
        <Icon name={call.camOn ? 'cam' : 'camOff'} />
        {call.camBusy ? 'Starting…' : call.camOn ? 'Camera on' : 'Camera off'}
      </button>
    {:else}
      <button class="primary" onclick={joinCall}>
        <Icon name="join" />
        Join call
      </button>
    {/if}
    <button onclick={() => copier.copy(inviteLink(call.room, call.password))}>
      <Icon name="invite" />
      Invite
    </button>
    <button onclick={() => call.leave()}>
      <Icon name="leave" />
      Leave
    </button>
  </nav>
</main>
