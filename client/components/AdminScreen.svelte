<script>
  import { t } from '../lib/i18n.svelte.js';
  import Settings from './Settings.svelte';
  import { Admin } from '../lib/admin.svelte.js';
  import { cleanRoom } from '../lib/settings.js';
  import { Suggested } from '../lib/suggested.svelte.js';
  import AdminRoom from './AdminRoom.svelte';

  const admin = new Admin();
  $effect(() => () => admin.stop());

  // Message keys by error code.
  const LOGIN_ERRORS = { bad_password: 'wrongPassword', locked_out: 'lockedOut' };
  const CREATE_ERRORS = { empty: 'noRoomName', short: 'shortPassword', exists: 'roomExists', limit: 'tooManyRooms' };

  let password = $state('');
  let missing = $state(false);
  const room = new Suggested();
  const roomPassword = new Suggested();
  let created = $state(''); // the room just made, shown open with its link to copy
  let createError = $state('');
  let creating = $state(false);
  let passwordInput = $state();
  let roomInput = $state();
  let roomPasswordInput = $state();

  const loginProblem = $derived(
    missing ? 'noAdminPassword' : admin.error && (LOGIN_ERRORS[admin.error] ?? 'loginFailed'),
  );
  const createProblem = $derived(createError && (CREATE_ERRORS[createError] ?? 'notSaved'));
  const createField = $derived(createError === 'short' ? 'password' : 'room');

  async function login(event) {
    event.preventDefault();
    missing = !password;
    if (!missing) await admin.login(password);
    if (admin.rooms) {
      password = '';
      suggest();
    } else passwordInput?.focus();
  }

  // Only fills fields that were not typed in. Without an answer they stay as they are.
  async function suggest() {
    try {
      const next = await admin.request('suggest');
      room.offer(next.room);
      roomPassword.offer(next.password);
    } catch {
      // the button asks again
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
      room.clear();
      roomPassword.clear();
      suggest();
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
    roomInput?.focus();
  }

  const focus = (element) => element.focus();
</script>

<main>
  <Settings />
  {#if admin.rooms === null}
    <h1>{t('admin')}</h1>
    <form onsubmit={login} novalidate>
      <label for="admin-password">{t('adminPassword')}</label>
      <input
        id="admin-password"
        name="password"
        type="password"
        autocomplete="current-password"
        bind:value={password}
        bind:this={passwordInput}
        {@attach focus}
        required
        aria-invalid={loginProblem ? 'true' : 'false'}
        aria-describedby={loginProblem ? 'login-problem' : undefined}
      />
      <div class={loginProblem && 'problem'} id="login-problem" role="alert">
        {#if loginProblem}<strong>{t(loginProblem)[0]}</strong>{t(loginProblem)[1]}{/if}
      </div>
      <button class="primary" type="submit" aria-busy={admin.busy || undefined}>{t(admin.busy ? 'loggingIn' : 'logIn')}</button>
    </form>
    <p class="quiet"><a href="/">{t('back')}</a></p>
  {:else}
    <h1 tabindex="-1" {@attach focus}>{t('rooms')}</h1>
    <p class="notice" role="status">{admin.online ? '' : t('connectionLost')}</p>
    {#if admin.online && admin.stats}
      <details>
        <summary>{t('serverStatus')}</summary>
        <p>{t('roomStats', admin.stats)}</p>
        <p>{t('mediaStats', admin.stats)}</p>
        {#if admin.stats.media_send_bits_per_second != null}<p>{t('serverMedia', admin.stats)}</p>{/if}
        {#if admin.stats.worker_peak_memory_bytes != null}<p>{t('serverMemory', admin.stats)}</p>{/if}
        <p>{t('serverUptime', Math.floor(admin.stats.uptime_seconds / 60))}</p>
      </details>
    {/if}
    {#snippet createCard(field)}
      <div class={[createProblem && createField === field && 'problem']} id="create-{field}-problem" role="alert">
        {#if createProblem && createField === field}<strong>{t(createProblem)[0]}</strong>{t(createProblem)[1]}{/if}
      </div>
    {/snippet}

    <form onsubmit={create} novalidate>
      <label for="new-room">{t('newRoom')}</label>
      <input
        id="new-room"
        bind:value={room.value}
        bind:this={roomInput}
        onfocus={room.select}
        onmouseup={room.hold}
        maxlength="32"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        aria-invalid={createProblem && createField === 'room' ? 'true' : 'false'}
        aria-describedby={createProblem && createField === 'room' ? 'create-room-problem' : undefined}
      />
      {@render createCard('room')}
      <label for="new-room-password">{t('password')}</label>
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
      {@render createCard('password')}
      <button type="button" disabled={!room.replaceable && !roomPassword.replaceable} onclick={suggest}>{t('suggestOthers')}</button>
      <button class="primary" type="submit" aria-busy={creating || undefined}>{t(creating ? 'creating' : 'create')}</button>
    </form>

    {#each admin.rooms as entry (entry.name)}
      <AdminRoom {admin} room={entry} fresh={entry.name === created} ondelete={() => remove(entry.name)} />
    {/each}
  {/if}
</main>
