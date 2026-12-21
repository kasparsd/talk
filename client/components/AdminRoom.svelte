<script>
  import { Copier } from '../lib/copier.svelte.js';
  import { cleanName, inviteLink } from '../lib/settings.js';
  import CopyResult from './CopyResult.svelte';

  let { admin, room, ondelete } = $props();

  const ADD_ERRORS = {
    label: ['No label', 'Say who it is for.'],
    short: ['Password too short', 'Use at least 8 characters.'],
    exists: ['Password already used', 'Pick another one.'],
    limit: ['Too many passwords', 'Remove one first.'],
  };

  const copier = new Copier();
  const id = $props.id();

  let label = $state('');
  let password = $state('');
  let addError = $state('');
  let failed = $state(false); // a removal or deletion did not happen
  let busy = $state(''); // 'add', 'remove' or 'delete'
  let asking = $state(null); // a password id, or 'room'
  let returnTo = null; // whose button gets the focus back after Cancel
  let summary;
  let labelInput;
  let passwordInput;

  const addProblem = $derived(addError && (ADD_ERRORS[addError] ?? ['Not saved', 'Try again.']));
  const addField = $derived(addError === 'short' || addError === 'exists' ? 'password' : 'label');
  const running = $derived(busy === 'remove' || busy === 'delete'); // a confirmed action

  async function add(event) {
    event.preventDefault();
    if (busy) return;
    const data = { room: room.name, label: cleanName(label, 30) };
    const own = password.trim();
    addError = !data.label ? 'label' : own && own.length < 8 ? 'short' : '';
    if (!addError) {
      if (own) data.password = own;
      busy = 'add';
      try {
        await admin.request('addPassword', data);
        label = password = '';
      } catch (error) {
        addError = error.code ?? 'offline';
      } finally {
        busy = '';
      }
    }
    (addError && addField === 'password' ? passwordInput : labelInput)?.focus();
  }

  function ask(what) {
    failed = false;
    asking = what;
  }

  function cancel() {
    if (running) return;
    returnTo = asking;
    ask(null);
  }

  async function confirm(action) {
    if (busy) return;
    busy = asking === 'room' ? 'delete' : 'remove';
    failed = false;
    try {
      await action();
      asking = null;
      summary?.focus();
    } catch {
      failed = true;
    } finally {
      busy = '';
    }
  }

  const focus = (element) => element.focus();
  const takeFocus = (what) => (element) => {
    if (returnTo !== what) return;
    returnTo = null;
    element.focus();
  };
</script>

{#snippet question(text, verb, busyText, action)}
  <span role="alert">{failed ? 'Not saved. Try again.' : text}</span>
  <button aria-disabled={running || undefined} onclick={cancel} {@attach focus}>Cancel</button>
  <button class="destructive" aria-busy={running || undefined} onclick={() => confirm(action)}>{running ? busyText : verb}</button>
{/snippet}

<details>
  <summary bind:this={summary}><strong>{room.name}</strong> <span>{room.people.join(', ')}</span></summary>

  <ul class="list">
    {#each room.passwords as entry (entry.id)}
      <li>
        {#if asking === entry.id}
          {@render question(`Remove ${entry.label}?`, 'Remove', 'Removing…', () =>
            admin.request('removePassword', { room: room.name, passwordId: entry.id }),
          )}
        {:else}
          <span><strong>{entry.label}</strong>{entry.password}</span>
          <button aria-label="Copy link for {entry.label}" onclick={() => copier.copy(inviteLink(room.name, entry.password))}>Copy link</button>
          <button aria-label="Remove {entry.label}" onclick={() => ask(entry.id)} {@attach takeFocus(entry.id)}>Remove</button>
        {/if}
      </li>
    {/each}
  </ul>
  <CopyResult {copier} />

  <form onsubmit={add} novalidate>
    <label for="{id}-label">Label</label>
    <input
      id="{id}-label"
      bind:value={label}
      bind:this={labelInput}
      maxlength="30"
      autocomplete="off"
      placeholder="Grandma"
      aria-invalid={addProblem && addField === 'label' ? 'true' : 'false'}
    />
    <label for="{id}-password">Password</label>
    <input
      id="{id}-password"
      bind:value={password}
      bind:this={passwordInput}
      maxlength="64"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      placeholder="Optional"
      aria-invalid={addProblem && addField === 'password' ? 'true' : 'false'}
    />
    <div class={addProblem && 'problem'} role="alert">
      {#if addProblem}<strong>{addProblem[0]}</strong>{addProblem[1]}{/if}
    </div>
    <button type="submit" aria-busy={busy === 'add' || undefined}>{busy === 'add' ? 'Adding…' : 'Add'}</button>
  </form>

  {#if asking === 'room'}
    <div class="row">{@render question(`Delete ${room.name}?`, 'Delete', 'Deleting…', ondelete)}</div>
  {:else}
    <button onclick={() => ask('room')} {@attach takeFocus('room')}>Delete room</button>
  {/if}
</details>
