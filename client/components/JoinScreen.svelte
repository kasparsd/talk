<script>
  import { t } from '../lib/i18n.svelte.js';
  import RoomIcon from './RoomIcon.svelte';
  import Settings from './Settings.svelte';
  import { tick, untrack } from 'svelte';
  import { cleanName, cleanRoom, load, nameKey, passwordKey } from '../lib/settings.js';

  // `source` says where the password came from: 'link', 'saved' or '' (typed or none).
  let { fields = $bindable(), error, errorCode, source = '', onjoin } = $props();

  // Decided once, so typing never moves a field. With a room and its password at hand (and the last
  // join not failed) only the name is asked. Otherwise the whole form is, so the problem can be fixed.
  const room = untrack(() => cleanRoom(fields.room));
  const failed = untrack(() => ['bad_password', 'removed', 'locked_out', 'room_full'].includes(errorCode));
  // "Use another room" is the one switch from the short form to the whole one.
  let other = $state(false);
  const full = $derived(other || untrack(() => !room || !fields.password.trim() || failed));
  // Shown in clear when it came from a link, so it can be compared with what the sender reads out.
  let shown = $state(untrack(() => source === 'link'));

  let missing = $state(null); // an empty field found on submit
  let dismissed = $state(false); // the last join's problem, once the person acts on it

  const problem = $derived(missing ?? (errorCode && !dismissed ? stale(error) : null));

  // A remembered password that stopped working says so, instead of blaming what was typed.
  function stale(error) {
    return errorCode === 'bad_password' && source === 'saved' && room ? { ...error, key: 'staleSaved' } : error;
  }

  function onsubmit(event) {
    event.preventDefault();
    const details = {
      name: cleanName(fields.name),
      room: cleanRoom(fields.room),
      password: fields.password.trim(),
    };
    if (details.room) fields.room = details.room; // shows what is actually joined
    if (!details.name) missing = { field: 'name', key: 'noName' };
    else if (!details.room) missing = { field: 'room', key: 'noRoom' };
    else if (!details.password) missing = { field: 'password', key: 'noPassword' };
    else {
      missing = null;
      // A reload after a failed join then asks for the room that was typed.
      history.replaceState(history.state, '', `/room/${details.room}`);
      onjoin(details);
    }
  }

  // Each room has its own remembered password. Never replaces one that was typed.
  let filled = untrack(() => load(passwordKey(cleanRoom(fields.room))));
  function onroom() {
    const known = load(nameKey(cleanRoom(fields.room)));
    if (known && (!fields.name.trim() || fields.name === load('name'))) fields.name = known; // never over a name just typed
    const saved = load(passwordKey(cleanRoom(fields.room)));
    if (!fields.password || fields.password === filled) fields.password = saved;
    filled = saved;
  }

  // The field with the problem gets the focus.
  $effect(() => {
    const field = problem?.field;
    if (field) tick().then(() => document.getElementById(field)?.focus());
  });

  const invalid = (field) => (problem?.field === field ? 'true' : 'false');
  const describedBy = (field) => (problem?.field === field ? `${field}-problem` : undefined);

  const typedRoom = $derived(cleanRoom(fields.room));
  const label = $derived(typedRoom ? t('joinTitle', typedRoom) : t('joinRoom'));

  // A blank form, name kept. The URL no longer names the room that was left.
  function useAnotherRoom() {
    other = true;
    missing = null;
    dismissed = true;
    shown = false;
    fields.room = '';
    fields.password = '';
    filled = '';
    history.replaceState(history.state, '', '/');
    tick().then(() => document.getElementById('room')?.focus());
  }

  // Enter joins when nothing is missing. Otherwise the first empty field, unless a problem has it.
  function focusStart(button) {
    untrack(() => {
      if (problem) return;
      const empty = (full ? ['name', 'room', 'password'] : ['name']).find((id) => !fields[id].trim());
      (empty ? document.getElementById(empty) : button)?.focus();
    });
  }
</script>

{#snippet card(field)}
  <div class={[problem?.field === field && 'problem']} id="{field}-problem" role="alert">
    {#if problem?.field === field}<strong>{t(problem.key)[0]}</strong>{t(problem.key)[1]}{/if}
  </div>
{/snippet}

{#snippet adminLink()}
  <!-- For whoever runs the server, wherever this screen starts. -->
  <h2>{t('admin')}</h2>
  <a class="button" href="/admin">{t('manageRooms')}</a>
{/snippet}

<main>
  <Settings extra={adminLink} />
  {#if full}
    <h1>{t('joinARoom')}</h1>
  {:else}
    <h1 class="sr">{room}</h1>
  {/if}
  <form {onsubmit} novalidate>
    {#if !full}<RoomIcon {room} />{/if}
    <label for="name" class={[!full && 'lead']}>{t(full ? 'name' : 'chooseAName')}</label>
    <input id="name" bind:value={fields.name} maxlength="20" autocomplete="nickname" placeholder={t('yourName')} required aria-invalid={invalid('name')} aria-describedby={describedBy('name')} />
    {@render card('name')}

    {#if full}
      <label for="room">{t('room')}</label>
      <input id="room" bind:value={fields.room} oninput={onroom} maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" required aria-invalid={invalid('room')} aria-describedby={describedBy('room')} />
      {@render card('room')}

      <label for="password">{t('password')}</label>
      <div class="inset">
        <input id="password" type={shown ? 'text' : 'password'} bind:value={fields.password} oninput={() => (dismissed = true)} autocomplete="off" autocapitalize="none" spellcheck="false" required aria-invalid={invalid('password')} aria-describedby={describedBy('password')} />
        <button type="button" aria-pressed={shown} onclick={() => (shown = !shown)}>{t(shown ? 'hide' : 'show')}</button>
      </div>
      {#if room && !other && !fields.password.trim()}<p class="hint">{t('passwordInLink')}</p>{/if}
      {@render card('password')}
    {/if}

    <button class="primary" type="submit" {@attach focusStart}>{label}</button>
  </form>
  {#if !full}
    <p class="quiet"><button class="link" type="button" onclick={useAnotherRoom}>{t('useAnotherRoom')}</button></p>
  {:else if !room}
    <p class="quiet"><a href="/admin">{t('manageRooms')}</a></p>
  {/if}
</main>

<style>
  .hint {
    margin: 0;
    color: var(--quiet);
  }
  .lead {
    font-size: 1.25rem;
  }
</style>
