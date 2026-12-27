<script>
  import { t } from '../lib/i18n.svelte.js';
  import Performance from './Performance.svelte';
  import Settings from './Settings.svelte';
  import { tick, untrack } from 'svelte';
  import { watchEcho } from '../lib/echo-monitor.js';
  import { Copier, selectAll } from '../lib/copier.svelte.js';
  import { Notifier } from '../lib/notifier.svelte.js';
  import { isIOS } from '../lib/platform.js';
  import { inviteLink, load, recentRooms, save } from '../lib/settings.js';
  import CopyResult from './CopyResult.svelte';
  import Float from './Float.svelte';
  import Icon from './Icon.svelte';
  import Rename from './Rename.svelte';
  import RoomIcon from './RoomIcon.svelte';
  import ShareTile from './ShareTile.svelte';
  import Tile from './Tile.svelte';

  // `extra` is what a mock call adds to Settings; it has no notifications.
  let { call, onanother, onswitch, extra } = $props();

  const HOLD = 2000; // how long someone has to talk before the spotlight moves to them
  const VIEWS = ['grid', 'speaker'];

  let view = $state(load('view') === 'speaker' ? 'speaker' : 'grid');
  let spotId = $state(null);

  // Advice that only needs reading once on a device.
  let installSeen = $state(load('installSeen') === 'yes');

  function dismissInstall() {
    installSeen = true;
    save('installSeen', 'yes');
  }

  // Offered until enabled from here, then left to Settings. Later only lasts for this stay in the room.
  let notifyOffered = $state(load('notifyOffered') === 'yes');

  function answerNotifyOffer(yes) {
    notifyOffered = true;
    if (yes) {
      save('notifyOffered', 'yes');
      notifier.toggle(); // still in the press, as the permission prompt needs
    }
    inviteButton?.focus(); // the pressed button is gone
  }

  // The last one who talked for a while, never yourself while others are there.
  const spotlight = $derived(call.peers.find((peer) => peer.id === spotId) ?? call.peers[0]);

  // Someone else's screen takes the large spot in both views. Your own is not shown back to you.
  const sharer = $derived(call.peers.find((peer) => peer.screen));
  const large = $derived(sharer || view === 'speaker');
  const main = $derived(sharer ? null : spotlight);

  $effect(() => {
    const id = call.speakerId;
    if (!call.peers.some((peer) => peer.id === id && !peer.muted)) return;
    const timer = setTimeout(() => (spotId = id), HOLD);
    return () => clearTimeout(timer);
  });

  // For the floating window: whoever is in the spotlight, and yourself while waiting alone.
  const me = {
    get name() { return call.name; },
    get face() { return call.face; },
    get level() { return call.level; },
    get muted() { return !call.micOn || !call.hasMic; },
    get video() { return call.camTrack; },
  };

  // Who just came or went, for a few seconds. Only the latest shows.
  let recent = $state.raw(null);
  $effect(() => {
    const event = call.peerEvent;
    if (!event) return;
    recent = event;
    const timer = setTimeout(() => (recent = null), 3000);
    return () => clearTimeout(timer);
  });
  const peerNote = $derived(recent ? t(recent.key, recent.name) : '');
  // The small window shows them for as long, in place of whoever it was showing.
  const visitor = $derived(recent && { name: recent.name, face: recent.face, level: 0, muted: true, video: null });

  function show(next) {
    view = next;
    save('view', next);
  }

  // Other rooms this device has been in. They do not change during a call.
  const others = recentRooms().filter(({ room }) => room !== untrack(() => call.room));

  function switchRoom(event) {
    const room = event.currentTarget.value;
    event.currentTarget.value = call.room; // for coming back to this page
    const known = others.find((other) => other.room === room);
    if (known && onswitch) onswitch(known);
    else if (known) location.assign(inviteLink(known.room, known.password));
    else onanother();
  }

  let screen;
  const copier = new Copier();

  // The invite notice shows by itself while the room is empty. Invite and × override that.
  let inviting = $state(null);
  let inviteButton = $state();
  const empty = $derived((call.status === 'connected' || call.mock) && !call.peers.length);
  const inviteShown = $derived(inviting ?? empty);
  let inviteInput = $state();

  async function openInvite() {
    inviting = true;
    await tick();
    inviteInput.focus();
  }

  function closeInvite() {
    inviting = false;
    inviteButton?.focus();
  }
  const notifier = new Notifier(untrack(() => call));

  // Tells the server again each time the room is (re)connected.
  $effect(() => {
    if (call.status === 'connected') untrack(() => notifier.resume());
  });

  $effect(() => {
    const event = call.peerEvent;
    if (event?.key === 'peerJoined' && !event.rejoin) untrack(() => notifier.arrived(event.name));
  });

  const hasCameras = $derived(call.peers.some((peer) => peer.video));
  $effect(() => {
    if (call.mock || call.status !== 'connected') return;
    return call.watchAudioLoss();
  });

  // Mouths move only on faces that are showing, and not for those who asked for less motion.
  const hasFaces = $derived(!call.camTrack || call.peers.some((peer) => !peer.video || peer.videoPaused || peer.limited));
  $effect(() => {
    if (call.status !== 'connected' || !hasFaces || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return untrack(() => call.watchLevels());
  });

  // Only while the mic is on. Not on iOS: a second user of the audio there can disturb the call.
  $effect(() => {
    // A disconnect clears the peer list. Wait for the new session before loading the worklet again.
    if (call.status !== 'connected' || isIOS() || !(call.micOn && call.hasMic && call.micTrack)) return;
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

  // iOS pauses sound and video behind another app and does not always start them again.
  function comeBack() {
    if (document.visibilityState === 'visible') playAll();
  }

  function toggleMic() {
    playAll(); // this press is a gesture: unblock any sound
    call.toggleMic();
  }

  const focus = (element) => element.focus();
</script>

<svelte:document onvisibilitychange={comeBack} />
<svelte:window onpageshow={comeBack} />

{#snippet selfTile()}
  <Tile
    name={call.name}
    face={call.face}
    level={call.level}
    self
    muted={!call.micOn || !call.hasMic}
    video={call.camTrack}
    speaking={call.selfId !== null && call.speakerId === call.selfId && call.micOn}
  />
{/snippet}

{#snippet peerTile(peer)}
  <Tile
    name={peer.name}
    face={peer.face}
    level={peer.level}
    muted={peer.muted}
    video={peer.limited || peer.videoPaused ? null : peer.video}
    speaking={call.speakerId === peer.id && !peer.muted}
    onmute={() => call.mutePeer(peer.id)}
    onstop={peer.screen ? () => call.stopShare(peer.id) : undefined}
  />
{/snippet}

<!-- What this screen adds to Settings. -->
{#snippet settingsExtra()}
  <!-- How the call is laid out: changed now and then, so it waits in here rather than in the top bar. -->
  <h2>{t('view')}</h2>
  <div class="choices" role="group" aria-label={t('view')}>
    {#each VIEWS as name (name)}
      <button aria-pressed={view === name} onclick={() => show(name)}><Icon {name} /> {t(name)}</button>
    {/each}
  </div>
  {#if !call.mock && notifier.state !== 'unsupported'}
    <h2>{t('notifications')}</h2>
    {#if notifier.state === 'install'}
      <p>{t('addToHomeScreen')}</p>
    {:else}
      <!-- Said before the button, so the reason it cannot be pressed comes first. -->
      <div class={(notifier.problem || notifier.state === 'blocked') && 'problem'} role="alert">
        {#if notifier.state === 'blocked'}
          <strong>{t('notificationsBlocked')[0]}</strong>{t('notificationsBlocked')[1]}
        {:else if notifier.problem}
          <strong>{t('noNotifications')}</strong>{t(notifier.problem)}
        {/if}
      </div>
      <button
        aria-pressed={notifier.state === 'on'}
        aria-busy={notifyBusy || undefined}
        disabled={notifier.state === 'blocked'}
        aria-disabled={notifyBusy || call.status !== 'connected' || undefined}
        onclick={(event) => event.currentTarget.ariaDisabled !== 'true' && notifier.toggle()}
      >
        <Icon name={notifier.state === 'blocked' ? 'bellOff' : 'bell'} />
        {t({ starting: 'turningOn', stopping: 'turningOff', on: 'notificationsOn' }[notifier.state] ?? 'enableNotifications')}
      </button>
    {/if}
  {/if}
  {#if !call.mock}
    <!-- For whoever runs the server: the admin page, with this room's card open once logged in. -->
    <h2>{t('room')}</h2>
    <button onclick={() => location.assign(`/admin#${encodeURIComponent(call.room)}`)}>{t('manageRoom')}</button>
    <Performance {call} />
  {/if}
  {@render extra?.()}
{/snippet}

<main class={['call', large ? 'speaker' : 'grid']} bind:this={screen}>
  <div class="bar">
    <div class="toolbar">
      <label class="rooms" title={call.room}>
        <RoomIcon room={call.room} />
        <span class="sr">{t('room')}</span>
        <span class="picker">
          <select value={call.room} onchange={switchRoom}>
            <option value={call.room}>{call.room}</option>
            {#each others as { room } (room)}
              <option value={room}>{room}</option>
            {/each}
            <option value="">{t('anotherRoom')}</option>
          </select>
        </span>
      </label>
      <button class="invite" bind:this={inviteButton} aria-label={t('invite')} title={t('invite')} aria-expanded={inviteShown} aria-controls="invite" onclick={openInvite}>
        <Icon name="invite" />
      </button>
      <Settings extra={settingsExtra} />
    </div>
    <h1 class="sr" tabindex="-1" {@attach focus}>{call.room}</h1>
  </div>
  <Rename {call} />
  {#if notifier.state === 'install' && !call.mock && !installSeen}
    <div class="notice">
      <p>{t('addToHomeScreen')}</p>
      <button onclick={dismissInstall}>{t('understood')}</button>
    </div>
  {/if}
  <p class="notice" role="status">{notice ? t(notice) : ''}</p>
  <p class="notice" role="status">
    {#if call.micProblem}<strong>{t('listeningOnly')}</strong>{t(call.micProblem)}{/if}
  </p>
  <p class="notice" role="status">
    {#if call.shareStoppedBy}<strong>{t('shareStoppedBy', call.shareStoppedBy)}</strong>{/if}
  </p>
  <p class="notice" role="status">
    {#if call.videoReduced}<strong>{t('videoReduced')}</strong>{/if}
  </p>
  <div class={call.screenProblem && 'problem'} role="alert">
    {#if call.screenProblem}<strong>{t(call.screenProblem)[0]}</strong>{t(call.screenProblem)[1]}{/if}
  </div>
  <div class={call.camProblem && 'problem'} role="alert">
    {#if call.camProblem}<strong>{t('cameraIsOff')}</strong>{t(call.camProblem)}{/if}
  </div>
  {#if call.downloadLevel === 3 || (call.downloadLevel && (hasCameras || sharer))}
    <div class="notice">
      <p role="status">{t(call.downloadLevel === 3 ? 'voicesOnly' : 'camerasPaused')}</p>
      <button onclick={() => call.resumeCameras()}>{t('resumeCameras')}</button>
    </div>
  {/if}
  {#if call.needsTap}
    <div class="notice">
      <p role="status"><strong>{t('noSound')}</strong></p>
      <button onclick={playAll}>{t('tapToHear')}</button>
    </div>
  {/if}
  <div id="invite">
    {#if inviteShown}
      <div class="notice">
        <p>{t('inviteText')}</p>
        <div class="inset">
          <input bind:this={inviteInput} aria-label={t('inviteLink')} readonly value={inviteLink(call.room, call.password)} onfocus={selectAll} onclick={selectAll} />
          <button onclick={() => copier.copy(inviteLink(call.room, call.password))}>{t('copy')}</button>
        </div>
        <button class="close" aria-label={t('close')} onclick={closeInvite}><Icon name="close" /></button>
      </div>
    {/if}
  </div>
  <!-- Offered while waiting for someone, which is when it means something. -->
  {#if empty && !call.mock && !notifyOffered && notifier.state === 'off'}
    <div class="notice">
      <p>{t('notifyOffer')}</p>
      <div class="choices">
        <button onclick={() => answerNotifyOffer(true)}>{t('enable')}</button>
        <button onclick={() => answerNotifyOffer(false)}>{t('later')}</button>
      </div>
    </div>
  {/if}
  <div class={notifyOffered && notifier.problem && 'problem'} role="alert">
    {#if notifyOffered && notifier.problem}<strong>{t('noNotifications')}</strong>{t(notifier.problem)}{/if}
  </div>
  <CopyResult {copier} />
  <p class="sr" role="status">{peerNote}</p>
  {#if peerNote}<p class="pill" aria-hidden="true">{peerNote}</p>{/if}

  {#if large}
    <div class="stage">
      <ul class="spot">
        {#if sharer}
          <ShareTile paused={call.downloadLevel === 3} name={sharer.name} track={sharer.screen} onstop={() => call.stopShare(sharer.id)} />
        {:else if main}
          <!-- A new tile per person, so an open Mute menu cannot move to someone else. -->
          {#key main.id}
            {@render peerTile(main)}
          {/key}
        {:else}
          {@render selfTile()}
        {/if}
      </ul>
      {#if sharer || main}
        <ul class="strip">
          {@render selfTile()}
          {#each call.peers as peer (peer.id)}
            {#if peer.id !== main?.id}{@render peerTile(peer)}{/if}
          {/each}
        </ul>
      {/if}
    </div>
  {:else}
    <ul class="tiles">
      {@render selfTile()}
      {#each call.peers as peer (peer.id)}
        {@render peerTile(peer)}
      {/each}
    </ul>
  {/if}

  {#each call.peers as peer (peer.id)}
    {#if peer.audio}
      <audio {@attach playSound(peer.audio)}></audio>
    {/if}
  {/each}

  <div class="dock">
    <!-- Someone else turned this mic off: said next to the controls, and stays until it is on again. -->
    <div role="status">
      {#if call.mutedBy || call.echoMuted}
        <div class="snackbar">
          <p>
            {#if call.mutedBy}
              <strong>{t('mutedBy', call.mutedBy)}</strong>
            {:else}
              <strong>{t('echoMuted')[0]}</strong>{t('echoMuted')[1]}
            {/if}
          </p>
          <button onclick={toggleMic}>{t('unmute')}</button>
        </div>
      {/if}
    </div>
    <nav aria-label={t('callControls')}>
      <button
        {@attach focus}
        class={{ off: !call.hasMic && call.micProblem }}
        aria-label={t('mic')}
        aria-pressed={call.micOn && call.hasMic}
        aria-busy={call.micBusy || undefined}
        aria-disabled={call.micBusy || undefined}
        onclick={toggleMic}
      >
        <Icon name={call.micOn && call.hasMic ? 'mic' : 'micOff'} />
        {t(call.micBusy ? 'starting' : !call.hasMic && call.micProblem ? 'noMic' : call.micOn && call.hasMic ? 'micOn' : 'micOff')}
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
      {#if call.canShare}
        <button
          aria-pressed={!!call.screenTrack}
          aria-busy={call.screenBusy || undefined}
          aria-disabled={call.screenBusy || (!!sharer && !call.screenTrack) || undefined}
          onclick={(event) => event.currentTarget.ariaDisabled !== 'true' && call.toggleScreen()}
        >
          <Icon name="screen" />
          {t(call.screenBusy ? 'starting' : call.screenTrack ? 'sharingScreen' : 'shareScreen')}
        </button>
      {/if}
      <Float person={visitor ?? spotlight ?? me} caption={peerNote} paused={!!(visitor ?? spotlight)?.limited} />
      <button onclick={() => call.leave()}>
        <Icon name="leave" />
        {t('leave')}
      </button>
    </nav>
  </div>
</main>
