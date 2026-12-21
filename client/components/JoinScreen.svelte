<script>
  import { t } from '../lib/i18n.svelte.js';
  import LanguageSwitcher from './LanguageSwitcher.svelte';
  import { untrack } from 'svelte';
  import { cleanName, cleanRoom, load, passwordKey } from '../lib/settings.js';

  let { fields = $bindable(), error, errorCode, onjoin } = $props();

  let missing = $state(null); // an empty field found on submit

  // With a room and password at hand only the name is asked. Decided once, so typing never hides a field.
  let full = $state(untrack(() => errorCode === 'bad_password' || !cleanRoom(fields.room) || !fields.password.trim()));
  let revealed = $state(false); // by the person, who then starts at the room

  const problem = $derived(missing ?? (errorCode ? error : null));

  function onsubmit(event) {
    event.preventDefault();
    const details = {
      name: cleanName(fields.name),
      room: cleanRoom(fields.room),
      password: fields.password.trim(),
    };
    if (!details.name) missing = { field: 'name', key: 'noName' };
    else if (!details.room) missing = { field: 'room', key: 'noRoom' };
    else if (!details.password) missing = { field: 'password', key: 'noPassword' };
    else {
      missing = null;
      onjoin(details);
    }
    if (missing) document.getElementById(missing.field)?.focus();
  }

  // Each room has its own remembered password. Never replaces one that was typed.
  let filled = untrack(() => load(passwordKey(cleanRoom(fields.room))));
  function onroom() {
    const saved = load(passwordKey(cleanRoom(fields.room)));
    if (!fields.password || fields.password === filled) fields.password = saved;
    filled = saved;
  }

  // The short form has one field, so every problem sits under it.
  const at = $derived(problem && (full ? problem.field : 'name'));
  const invalid = (field) => (at === field ? 'true' : 'false');
  const describedBy = (field) => (at === field ? `${field}-problem` : undefined);

  function reveal() {
    full = revealed = true;
  }

  function focusIfRevealed(input) {
    untrack(() => {
      if (revealed) input.focus();
    });
  }

  function focusIfUnknown(input) {
    untrack(() => {
      if (!fields.name) input.focus();
    });
  }
</script>

{#snippet card(field)}
  <div class={[at === field && 'problem']} id="{field}-problem" role="alert">
    {#if at === field}<strong>{t(problem.key)[0]}</strong>{t(problem.key)[1]}{/if}
  </div>
{/snippet}

<main>
  <LanguageSwitcher />
  <h1>{full ? 'Talk' : t('joinTitle', cleanRoom(fields.room))}</h1>
  <form {onsubmit} novalidate>
    <label for="name">{t('name')}</label>
    <input id="name" bind:value={fields.name} {@attach focusIfUnknown} maxlength="20" autocomplete="nickname" placeholder={t('yourName')} required aria-invalid={invalid('name')} aria-describedby={describedBy('name')} />
    {@render card('name')}

    {#if full}
      <label for="room">{t('room')}</label>
      <input id="room" bind:value={fields.room} oninput={onroom} {@attach focusIfRevealed} maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="minecraft" required aria-invalid={invalid('room')} aria-describedby={describedBy('room')} />
      {@render card('room')}

      <label for="password">{t('password')}</label>
      <input id="password" type="password" bind:value={fields.password} autocomplete="off" autocapitalize="none" spellcheck="false" required aria-invalid={invalid('password')} aria-describedby={describedBy('password')} />
      {@render card('password')}
    {/if}

    <button class="primary" type="submit">{t('joinRoom')}</button>
  </form>
  <p class="quiet">
    {#if full}
      <a href="/admin">{t('manageRooms')}</a>
    {:else}
      <button type="button" class="link" onclick={reveal}>{t('otherRoomOrPassword')}</button>
    {/if}
  </p>
</main>
