<script>
  import { untrack } from 'svelte';
  import { cleanName, cleanRoom, load, passwordKey } from '../lib/settings.js';

  let { fields = $bindable(), error, errorCode, onjoin } = $props();

  let missing = $state(null); // an empty field found on submit

  const problem = $derived(missing ?? (errorCode ? error : null));

  function onsubmit(event) {
    event.preventDefault();
    const details = {
      name: cleanName(fields.name),
      room: cleanRoom(fields.room),
      password: fields.password.trim(),
    };
    if (!details.name) missing = { field: 'name', title: 'No name yet', text: 'Type your name.' };
    else if (!details.room) missing = { field: 'room', title: 'No room', text: 'Ask a grown-up for its name.' };
    else if (!details.password) missing = { field: 'password', title: 'No password', text: 'Ask a grown-up for it.' };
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

  const invalid = (field) => (problem?.field === field ? 'true' : 'false');
  const describedBy = (field) => (problem?.field === field ? `${field}-problem` : undefined);

  function focusIfUnknown(input) {
    untrack(() => {
      if (!fields.name) input.focus();
    });
  }
</script>

{#snippet card(field)}
  <div class={[problem?.field === field && 'problem']} id="{field}-problem" role="alert">
    {#if problem?.field === field}<strong>{problem.title}</strong>{problem.text}{/if}
  </div>
{/snippet}

<main>
  <h1>Talk</h1>
  <form {onsubmit} novalidate>
    <label for="name">Name</label>
    <input id="name" bind:value={fields.name} {@attach focusIfUnknown} maxlength="20" autocomplete="nickname" placeholder="Alex" required aria-invalid={invalid('name')} aria-describedby={describedBy('name')} />
    {@render card('name')}

    <label for="room">Room</label>
    <input id="room" bind:value={fields.room} oninput={onroom} maxlength="32" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="minecraft" required aria-invalid={invalid('room')} aria-describedby={describedBy('room')} />
    {@render card('room')}

    <label for="password">Password</label>
    <input id="password" type="password" bind:value={fields.password} autocomplete="off" autocapitalize="none" spellcheck="false" required aria-invalid={invalid('password')} aria-describedby={describedBy('password')} />
    {@render card('password')}

    <button class="primary" type="submit">Open room</button>
  </form>
  <p class="quiet"><a href="/admin">Manage rooms</a></p>
</main>
