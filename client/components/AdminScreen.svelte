<script>
  import { t } from '../lib/i18n.svelte.js';
  import LanguageSwitcher from './LanguageSwitcher.svelte';
  import { Admin } from '../lib/admin.svelte.js';
  import { cleanRoom } from '../lib/settings.js';
  import AdminRoom from './AdminRoom.svelte';

  const admin = new Admin();
  $effect(() => () => admin.stop());

  // Message keys by error code.
  const LOGIN_ERRORS = { bad_password: 'wrongPassword', locked_out: 'lockedOut' };
  const CREATE_ERRORS = { empty: 'noRoomName', exists: 'roomExists', limit: 'tooManyRooms' };

  let password = $state('');
  let missing = $state(false);
  let room = $state('');
  let createError = $state('');
  let creating = $state(false);
  let passwordInput = $state();
  let roomInput = $state();

  const loginProblem = $derived(
    missing ? 'noAdminPassword' : admin.error && (LOGIN_ERRORS[admin.error] ?? 'loginFailed'),
  );
  const createProblem = $derived(createError && (CREATE_ERRORS[createError] ?? 'notSaved'));

  async function login(event) {
    event.preventDefault();
    missing = !password;
    if (!missing) await admin.login(password);
    if (admin.rooms) password = '';
    else passwordInput?.focus();
  }

  async function create(event) {
    event.preventDefault();
    if (creating) return;
    const name = cleanRoom(room);
    createError = name ? '' : 'empty';
    if (!name) return roomInput.focus();
    creating = true;
    try {
      await admin.request('createRoom', { room: name });
      room = '';
    } catch (error) {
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
  <LanguageSwitcher />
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
    <form onsubmit={create} novalidate>
      <label for="new-room">{t('newRoom')}</label>
      <input
        id="new-room"
        bind:value={room}
        bind:this={roomInput}
        maxlength="32"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
        placeholder="minecraft"
        aria-invalid={createProblem ? 'true' : 'false'}
        aria-describedby={createProblem ? 'create-problem' : undefined}
      />
      <div class={createProblem && 'problem'} id="create-problem" role="alert">
        {#if createProblem}<strong>{t(createProblem)[0]}</strong>{t(createProblem)[1]}{/if}
      </div>
      <button class="primary" type="submit" aria-busy={creating || undefined}>{t(creating ? 'creating' : 'create')}</button>
    </form>

    {#each admin.rooms as entry (entry.name)}
      <AdminRoom {admin} room={entry} ondelete={() => remove(entry.name)} />
    {/each}
  {/if}
</main>
