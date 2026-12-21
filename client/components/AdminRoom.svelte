<script>
  import { t } from '../lib/i18n.svelte.js';
  import { Copier } from '../lib/copier.svelte.js';
  import { cleanName, inviteLink } from '../lib/settings.js';
  import { Suggested } from '../lib/suggested.svelte.js';
  import { untrack } from 'svelte';
  import CopyResult from './CopyResult.svelte';

  let { admin, room, fresh = false, ondelete } = $props();

  // Message keys by error code.
  const ADD_ERRORS = { label: 'noLabel', short: 'shortPassword', exists: 'usedPassword', limit: 'tooManyPasswords' };

  const copier = new Copier();
  const id = $props.id();

  let label = $state('');
  const password = new Suggested();
  let addError = $state('');
  let failed = $state(false); // a removal or deletion did not happen
  let busy = $state(''); // 'add', 'remove' or 'delete'
  let asking = $state(null); // a password id, or 'room'
  let returnTo = null; // whose button gets the focus back after Cancel
  let summary;
  let labelInput;
  let passwordInput;

  const addProblem = $derived(addError && (ADD_ERRORS[addError] ?? 'notSaved'));
  const addField = $derived(addError === 'short' || addError === 'exists' ? 'password' : 'label');
  const running = $derived(busy === 'remove' || busy === 'delete'); // a confirmed action

  async function add(event) {
    event.preventDefault();
    if (busy) return;
    const data = { room: room.name, label: cleanName(label, 30) };
    const own = password.value.trim();
    addError = !data.label ? 'label' : own && own.length < 8 ? 'short' : '';
    if (!addError) {
      if (own) data.password = own;
      busy = 'add';
      try {
        await admin.request('addPassword', data);
        label = '';
        password.clear();
        suggest();
      } catch (error) {
        addError = error.code ?? 'offline';
      } finally {
        busy = '';
      }
    }
    (addError && addField === 'password' ? passwordInput : labelInput)?.focus();
  }

  async function suggest() {
    try {
      password.offer((await admin.request('suggest')).password);
    } catch {
      // empty is fine: the server then makes one
    }
  }

  // A room that was just made opens at its Copy link.
  const reveal = (details) =>
    untrack(() => {
      if (!fresh) return;
      details.open = true;
      details.querySelector('button').focus();
    });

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
  <span role="alert">{failed ? `${t('notSaved')[0]}. ${t('notSaved')[1]}` : text}</span>
  <button aria-disabled={running || undefined} onclick={cancel} {@attach focus}>{t('cancel')}</button>
  <button class="destructive" aria-busy={running || undefined} onclick={() => confirm(action)}>{running ? busyText : verb}</button>
{/snippet}

<details {@attach reveal} ontoggle={(e) => e.currentTarget.open && !password.value && suggest()}>
  <summary bind:this={summary}><strong>{room.name}</strong> <span>{room.people.join(', ')}</span></summary>

  <ul class="list">
    {#each room.passwords as entry (entry.id)}
      <li>
        {#if asking === entry.id}
          {@render question(t('removeAsk', entry.label), t('remove'), t('removing'), () =>
            admin.request('removePassword', { room: room.name, passwordId: entry.id }),
          )}
        {:else}
          <span><strong>{entry.label}</strong>{entry.password}</span>
          <button aria-label={t('copyLinkFor', entry.label)} onclick={() => copier.copy(inviteLink(room.name, entry.password))}>{t('copyLink')}</button>
          <button aria-label={t('removeNamed', entry.label)} onclick={() => ask(entry.id)} {@attach takeFocus(entry.id)}>{t('remove')}</button>
        {/if}
      </li>
    {/each}
  </ul>
  <CopyResult {copier} />

  <form onsubmit={add} novalidate>
    <label for="{id}-label">{t('label')}</label>
    <input
      id="{id}-label"
      bind:value={label}
      bind:this={labelInput}
      maxlength="30"
      autocomplete="off"
      placeholder={t('labelExample')}
      aria-invalid={addProblem && addField === 'label' ? 'true' : 'false'}
    />
    <label for="{id}-password">{t('password')}</label>
    <input
      id="{id}-password"
      bind:value={password.value}
      bind:this={passwordInput}
      onfocus={password.select}
      onmouseup={password.hold}
      maxlength="64"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      placeholder={t('optional')}
      aria-invalid={addProblem && addField === 'password' ? 'true' : 'false'}
    />
    <div class={addProblem && 'problem'} role="alert">
      {#if addProblem}<strong>{t(addProblem)[0]}</strong>{t(addProblem)[1]}{/if}
    </div>
    <button type="submit" aria-busy={busy === 'add' || undefined}>{t(busy === 'add' ? 'adding' : 'add')}</button>
  </form>

  {#if asking === 'room'}
    <div class="row">{@render question(t('deleteAsk', room.name), t('delete'), t('deleting'), ondelete)}</div>
  {:else}
    <button onclick={() => ask('room')} {@attach takeFocus('room')}>{t('deleteRoom')}</button>
  {/if}
</details>
