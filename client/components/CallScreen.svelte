<script>
  import { t } from '../lib/i18n.svelte.js';
  import LanguageSwitcher from './LanguageSwitcher.svelte';
  import { untrack } from 'svelte';
  import { watchEcho } from '../lib/echo-monitor.js';
  import { Copier } from '../lib/copier.svelte.js';
  import { Notifier } from '../lib/notifier.svelte.js';
  import { inviteLink, recentRooms } from '../lib/settings.js';
  import CopyResult from './CopyResult.svelte';
  import Icon from './Icon.svelte';
  import Rename from './Rename.svelte';
  import Tile from './Tile.svelte';

  let { call, onanother } = $props();

  let others = $state.raw([]); // read when the room menu opens

  let screen;
  const copier = new Copier();
  const notifier = new Notifier(untrack(() => call));

  // Tells the server again each time the room is (re)connected.
  $effect(() => {
    if (call.status === 'connected') untrack(() => notifier.resume());
  });

  // Only while the mic is on.
  $effect(() => {
    if (!(call.joined && call.micOn && call.hasMic)) return;
    const others = call.peers.flatMap((peer) => peer.audio ?? []);
    return untrack(() => watchEcho(call.micTrack, others, () => call.muteForEcho()));
  });

  const notifyBusy = $derived(notifier.state === 'starting' || notifier.state === 'stopping');

  const notice = $derived(
    {
      connecting: 'notConnected',
      reconnecting: 'connectionLost',
    }[call.status],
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
  <LanguageSwitcher />
  <header class="row">
    <div>
      <h1 tabindex="-1" {@attach focus}>{call.room}</h1>
      <button class="link" popovertarget="rooms">{t('switchRoom')}</button>
    </div>
    {#if notifier.state !== 'unsupported' && notifier.state !== 'install'}
      <button
        aria-pressed={notifier.state === 'on'}
        aria-busy={notifyBusy || undefined}
        aria-disabled={notifyBusy || (call.status !== 'connected' && notifier.state !== 'blocked') || undefined}
        onclick={(event) => event.currentTarget.ariaDisabled !== 'true' && notifier.toggle()}
      >
        <Icon name={notifier.state === 'blocked' ? 'bellOff' : 'bell'} />
        {t(
          { starting: 'turningOn', stopping: 'turningOff', blocked: 'notifyBlocked' }[notifier.state] ?? 'notifyMe',
        )}
      </button>
    {/if}
  </header>
  <div
    id="rooms"
    class="menu"
    popover
    aria-label={t('switchRoom')}
    onbeforetoggle={() => (others = recentRooms().filter(({ room }) => room !== call.room))}
  >
    {#each others as { room, password } (room)}
      <button onclick={() => location.assign(inviteLink(room, password))}>{room}</button>
    {/each}
    <button onclick={onanother}>{t('anotherRoom')}</button>
  </div>
  <Rename {call} />
  {#if notifier.state === 'install'}
    <p class="hint">{t('addToHomeScreen')}</p>
  {/if}
  <div class={notifier.problem && 'problem'} role="alert">
    {#if notifier.problem}<strong>{t('noNotifications')}</strong>{t(notifier.problem)}{/if}
  </div>

  <p class="notice" role="status">{notice ? t(notice) : ''}</p>
  <p class="notice" role="status">
    {#if call.micProblem}<strong>{t('listeningOnly')}</strong>{t(call.micProblem)}{/if}
  </p>
  <p class="notice" role="status">
    {#if call.echoMuted}<strong>{t('echoMuted')[0]}</strong>{t('echoMuted')[1]}{/if}
  </p>
  <div class={call.camProblem && 'problem'} role="alert">
    {#if call.camProblem}<strong>{t('cameraIsOff')}</strong>{t(call.camProblem)}{/if}
  </div>
  {#if call.needsTap}
    <div class="notice">
      <p role="status"><strong>{t('noSound')}</strong></p>
      <button onclick={playAll}>{t('tapToHear')}</button>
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

  <nav aria-label={t('callControls')}>
    {#if call.joined}
      <button
        {@attach focus}
        class={{ off: !(call.micOn && call.hasMic) }}
        aria-label={t('mic')}
        aria-pressed={call.micOn && call.hasMic}
        aria-busy={call.micBusy || undefined}
        aria-disabled={call.micBusy || undefined}
        onclick={() => call.toggleMic()}
      >
        <Icon name={call.micOn && call.hasMic ? 'mic' : 'micOff'} />
        {t(call.micBusy ? 'starting' : !call.hasMic ? 'noMic' : call.micOn ? 'micOn' : 'micOff')}
      </button>
      <button
        aria-label={t('camera')}
        aria-pressed={call.camOn}
        aria-busy={call.camBusy || undefined}
        aria-disabled={call.camBusy || undefined}
        onclick={() => call.toggleCam()}
      >
        <Icon name={call.camOn ? 'cam' : 'camOff'} />
        {t(call.camBusy ? 'starting' : call.camOn ? 'cameraOn' : 'cameraOff')}
      </button>
    {:else}
      <button class="primary" onclick={joinCall}>
        <Icon name="join" />
        {t('joinCall')}
      </button>
    {/if}
    <button onclick={() => copier.copy(inviteLink(call.room, call.password))}>
      <Icon name="invite" />
      {t('invite')}
    </button>
    <button onclick={() => call.leave()}>
      <Icon name="leave" />
      {t('leave')}
    </button>
  </nav>
</main>
