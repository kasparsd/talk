<script>
  import { Admin } from '../lib/admin.svelte.js';
  import { cleanRoom } from '../lib/settings.js';
  import AdminRoom from './AdminRoom.svelte';

  const admin = new Admin();
  $effect(() => () => admin.stop());

  const LOGIN_ERRORS = {
    bad_password: ['Wrong password', 'Check it and try again.'],
    locked_out: ['Too many wrong passwords', 'Wait one minute, then try again.'],
  };
  const CREATE_ERRORS = {
    empty: ['No room name', 'Use letters and numbers.'],
    exists: ['That room exists', 'Pick another name.'],
    limit: ['Too many rooms', 'Delete one first.'],
  };

  let password = $state('');
  let missing = $state(false);
  let room = $state('');
  let createError = $state('');
  let creating = $state(false);
  let passwordInput = $state();
  let roomInput = $state();

  const loginProblem = $derived(
    missing
      ? ['No password', 'Type the admin password.']
      : admin.error && (LOGIN_ERRORS[admin.error] ?? ['Could not log in', 'Check the connection, then try again.']),
  );
  const createProblem = $derived(createError && (CREATE_ERRORS[createError] ?? ['Not saved', 'Try again.']));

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
  {#if admin.rooms === null}
    <h1>Admin</h1>
    <form onsubmit={login} novalidate>
      <label for="admin-password">Admin password</label>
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
        {#if loginProblem}<strong>{loginProblem[0]}</strong>{loginProblem[1]}{/if}
      </div>
      <button class="primary" type="submit" aria-busy={admin.busy || undefined}>{admin.busy ? 'Logging in…' : 'Log in'}</button>
    </form>
    <p class="quiet"><a href="/">Back</a></p>
  {:else}
    <h1 tabindex="-1" {@attach focus}>Rooms</h1>
    <p class="notice" role="status">{admin.online ? '' : 'Connection lost. It comes back by itself.'}</p>
    <form onsubmit={create} novalidate>
      <label for="new-room">New room</label>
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
        {#if createProblem}<strong>{createProblem[0]}</strong>{createProblem[1]}{/if}
      </div>
      <button class="primary" type="submit" aria-busy={creating || undefined}>{creating ? 'Creating…' : 'Create'}</button>
    </form>

    {#each admin.rooms as entry (entry.name)}
      <AdminRoom {admin} room={entry} ondelete={() => remove(entry.name)} />
    {/each}
  {/if}
</main>
