<script>
  import { t } from '../lib/i18n.svelte.js';
  import Settings from './Settings.svelte';
  import { Admin } from '../lib/admin.svelte.js';
  import { cleanRoom, decode } from '../lib/settings.js';
  import { Suggested } from '../lib/suggested.svelte.js';
  import AdminRoom from './AdminRoom.svelte';
  import Icon from './Icon.svelte';

  const admin = new Admin();
  $effect(() => () => admin.stop());

  // Message keys by error code.
  const LOGIN_ERRORS = { bad_password: 'wrongPassword', locked_out: 'lockedOut' };
  const CREATE_ERRORS = { empty: 'noRoomName', short: 'shortPassword', exists: 'roomExists', limit: 'tooManyRooms' };

  let password = $state('');
  let adminShown = $state(false); // hidden unless asked: it opens every room
  let missing = $state(false);
  const room = new Suggested();
  const roomPassword = new Suggested();
  // The room just made, or the one a call's Manage this room asked for (/admin#room): shown open.
  let created = $state(cleanRoom(decode(location.hash.slice(1))));
  if (location.hash) history.replaceState(history.state, '', location.pathname);
  let createError = $state('');
  let creating = $state(false);
  let passwordInput = $state();
  let roomInput = $state();
  let roomPasswordInput = $state();
  let adding = $state(false); // the form is shown only when asked for, so nothing on screen looks made already
  let addButton = $state();

  const loginProblem = $derived(
    missing ? 'noAdminPassword' : admin.error && (LOGIN_ERRORS[admin.error] ?? 'loginFailed'),
  );
  const createProblem = $derived(createError && (CREATE_ERRORS[createError] ?? 'notSaved'));
  const createField = $derived(createError === 'short' ? 'password' : 'room');

  async function login(event) {
    event.preventDefault();
    missing = !password;
    if (!missing) await admin.login(password);
    if (admin.rooms) password = ''; else passwordInput?.focus();
  }

  // Asked for from the notice: both at once, after which the buttons in the fields change one at a time.
  async function suggestBoth() {
    try {
      const next = await admin.request('suggest');
      room.replace(next.room);
      roomPassword.replace(next.password);
      roomInput?.focus();
    } catch {
      // the button asks again
    }
  }

  // One field at a time, replacing what is there: the press asks for it.
  async function suggestOne(field, input) {
    try {
      const next = await admin.request('suggest');
      field.replace(field === room ? next.room : next.password);
      input?.focus();
    } catch {
      // pressing again asks again
    }
  }

  // The password just removed, kept until closed so Undo can add it back as it was.
  let undo = $state(null); // { room, label, password, failed }

  function offerUndo(name, entry) {
    undo = { room: name, label: entry.label, password: entry.password, failed: false };
  }

  async function restore() {
    const { room: name, label, password: own } = undo;
    try {
      await admin.request('addPassword', { room: name, label, password: own });
      undo = null;
    } catch {
      undo = { ...undo, failed: true };
    }
  }

  async function create(event) {
    event.preventDefault();
    if (creating) return;
    const name = cleanRoom(room.value);
    const own = roomPassword.value.trim();
    createError = !name ? 'empty' : own && own.length < 8 ? 'short' : '';
    if (createError) return (createField === 'password' ? roomPasswordInput : roomInput).focus();
    creating = true;
    created = name; // set first: the new room is on screen before the request returns
    try {
      await admin.request('createRoom', own ? { room: name, password: own } : { room: name });
      closeForm(false);
    } catch (error) {
      created = '';
      createError = error.code ?? 'offline';
      roomInput?.focus();
    } finally {
      creating = false;
    }
  }

  async function remove(name) {
    await admin.request('deleteRoom', { room: name });
    addButton?.focus();
  }

  // Opens empty: nothing is filled in that the admin did not choose or ask for.
  function openForm() {
    adding = true;
    createError = '';
  }

  // After a room is made its card takes the focus, so the button only gets it back on Cancel.
  function closeForm(refocus = true) {
    adding = false;
    createError = '';
    room.clear();
    roomPassword.clear();
    if (refocus) queueMicrotask(() => addButton?.focus());
  }

  const mbps = (bits) => `${(bits / 1e6).toFixed(2)} Mbps`;
  const mib = (bytes) => `${Math.round(bytes / 1048576)} MiB`;

  // One label and value per line. Media and memory figures are only there when the server measures them.
  function statRows(s) {
    return [
      ['statRooms', s.active_rooms],
      ['statPeople', s.participants],
      ['statMics', s.microphones],
      ['statCameras', s.cameras],
      ['statScreens', s.screen_shares],
      s.media_receive_bits_per_second != null && ['statIn', mbps(s.media_receive_bits_per_second)],
      s.media_send_bits_per_second != null && ['statOut', mbps(s.media_send_bits_per_second)],
      s.node_resident_memory_bytes != null && ['statMemory', mib(s.node_resident_memory_bytes)],
      s.worker_peak_memory_bytes != null && ['statWorker', mib(s.worker_peak_memory_bytes)],
      ['statUptime', `${Math.floor(s.uptime_seconds / 60)} min`],
    ].filter(Boolean);
  }

  const focus = (element) => element.focus();
</script>

<main>
  <Settings />
  {#if admin.rooms === null}
    <h1>{t('admin')}</h1>
    <form onsubmit={login} novalidate>
      <label for="admin-password">{t('adminPassword')}</label>
      <div class="inset">
        <input
          id="admin-password"
          name="password"
          type={adminShown ? 'text' : 'password'}
          autocomplete="current-password"
          bind:value={password}
          bind:this={passwordInput}
          {@attach focus}
          required
          aria-invalid={loginProblem ? 'true' : 'false'}
          aria-describedby={loginProblem ? 'login-problem' : undefined}
        />
        <button type="button" aria-pressed={adminShown} onclick={() => (adminShown = !adminShown)}>{t(adminShown ? 'hide' : 'show')}</button>
      </div>
      <div class={loginProblem && 'problem'} id="login-problem" role="alert">
        {#if loginProblem}<strong>{t(loginProblem)[0]}</strong>{t(loginProblem)[1]}{/if}
      </div>
      <button class="primary" type="submit" aria-busy={admin.busy || undefined}>{t(admin.busy ? 'loggingIn' : 'logIn')}</button>
    </form>
    <!-- Only in the installed app: in a browser tab, its own Back does this. -->
    <p class="quiet installed-only"><a href="/">{t('joinARoom')}</a></p>
  {:else}
    <h1 tabindex="-1" {@attach focus}>{t('rooms')}</h1>
    <p class="notice" role="status">{admin.online ? '' : t('connectionLost')}</p>
    {#snippet createCard(field)}
      <div class={[createProblem && createField === field && 'problem']} id="create-{field}-problem" role="alert">
        {#if createProblem && createField === field}<strong>{t(createProblem)[0]}</strong>{t(createProblem)[1]}{/if}
      </div>
    {/snippet}

    {#if !adding}
      <button class="primary" bind:this={addButton} onclick={openForm}>{t('newRoom')}</button>
    {:else}
    <form class="create" onsubmit={create} novalidate aria-labelledby="new-room-title">
      <h2 id="new-room-title">{t('newRoom')}</h2>
      {#if !room.value && !roomPassword.value}
        <div class="notice">
          <p>{t('needIdeas')}</p>
          <button type="button" onclick={suggestBoth}>{t('suggestBoth')}</button>
        </div>
      {/if}
      <label for="new-room">{t('roomName')}</label>
      <div class="inset">
        <input
          id="new-room"
          bind:value={room.value}
          bind:this={roomInput}
          {@attach focus}
          onfocus={room.select}
          onmouseup={room.hold}
          maxlength="32"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          aria-invalid={createProblem && createField === 'room' ? 'true' : 'false'}
          aria-describedby={createProblem && createField === 'room' ? 'create-room-problem' : undefined}
        />
        <button type="button" aria-label={t('suggestRoom')} onclick={() => suggestOne(room, roomInput)}>{t('suggest')}</button>
      </div>
      {@render createCard('room')}
      <label for="new-room-password">{t('password')}</label>
      <div class="inset">
        <input
          id="new-room-password"
          bind:value={roomPassword.value}
          bind:this={roomPasswordInput}
          onfocus={roomPassword.select}
          onmouseup={roomPassword.hold}
          maxlength="64"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          placeholder={t('optional')}
          aria-invalid={createProblem && createField === 'password' ? 'true' : 'false'}
          aria-describedby={createProblem && createField === 'password' ? 'create-password-problem' : undefined}
        />
        <button type="button" aria-label={t('suggestPassword')} onclick={() => suggestOne(roomPassword, roomPasswordInput)}>{t('suggest')}</button>
      </div>
      {@render createCard('password')}
      <button class="primary" type="submit" aria-busy={creating || undefined}>{t(creating ? 'creating' : 'create')}</button>
      <button type="button" onclick={() => closeForm()}>{t('cancel')}</button>
    </form>
    {/if}

    {#each admin.rooms as entry (entry.name)}
      <AdminRoom {admin} room={entry} fresh={entry.name === created} ondelete={() => remove(entry.name)} onremoved={offerUndo} />
    {/each}

    <!-- After the rooms: the page is for managing them, this is for checking on the server. -->
    {#if admin.online && admin.stats}
      <section class="status" aria-labelledby="server-status">
        <h2 id="server-status">{t('serverStatus')}</h2>
        <dl class="stats">
          {#each statRows(admin.stats) as [key, value] (key)}
            <dt>{t(key)}</dt>
            <dd>{value}</dd>
          {/each}
        </dl>
      </section>
    {/if}

    <div class="floating" role="status">
      {#if undo}
        <div class="snackbar">
          <p>
            {#if undo.failed}<strong>{t('notRestored', undo.label)}</strong>{t('notSaved')[1]}
            {:else}<strong>{t('removedPassword', undo.label)}</strong>{/if}
          </p>
          <button onclick={restore}>{t('undo')}</button>
          <button class="close" aria-label={t('close')} onclick={() => (undo = null)}><Icon name="close" /></button>
        </div>
      {/if}
    </div>
  {/if}
</main>
