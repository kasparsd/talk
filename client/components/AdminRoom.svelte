<script>
  import { t, language } from '../lib/i18n.svelte.js';
  import { Copier } from '../lib/copier.svelte.js';
  import { cleanName, inviteLink } from '../lib/settings.js';
  import { Suggested } from '../lib/suggested.svelte.js';
  import { untrack } from 'svelte';
  import CopyResult from './CopyResult.svelte';
  import RoomIcon from './RoomIcon.svelte';

  let { admin, room, fresh = false, ondelete, onremoved } = $props();

  // Message keys by error code.
  const ADD_ERRORS = { label: 'noLabel', short: 'shortPassword', exists: 'usedPassword', limit: 'tooManyPasswords' };

  const copier = new Copier();
  const id = $props.id();

  let label = $state('');
  const password = new Suggested();
  let addError = $state('');
  let failed = $state(false); // a deletion did not happen
  let removeFailed = $state(''); // the label of a password that could not be removed
  let busy = $state(''); // 'add', 'remove' or 'delete'
  let asking = $state(null); // a password id, or 'room'
  let returnTo = null; // whose button gets the focus back after Cancel
  let summary;
  let labelInput;
  let passwordInput;

  // In a call now, or how long since someone was.
  const activity = $derived(room.people.length ? t('inCallNow', room.people.join(', ')) : room.lastActive ? t('lastUsed', ago(room.lastActive)) : t('neverUsed'));

  function ago(time) {
    const minutes = Math.round((Date.now() - time) / 60000);
    const format = new Intl.RelativeTimeFormat(language(), { numeric: 'auto' });
    if (minutes < 60) return format.format(-minutes, 'minute');
    if (minutes < 60 * 24) return format.format(-Math.round(minutes / 60), 'hour');
    return format.format(-Math.round(minutes / 60 / 24), 'day');
  }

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
      } catch (error) {
        addError = error.code ?? 'offline';
      } finally {
        busy = '';
      }
    }
    (addError && addField === 'password' ? passwordInput : labelInput)?.focus();
  }

  // Asked for: a new one even over what was typed.
  async function suggestAgain() {
    try {
      password.replace((await admin.request('suggest')).password);
      passwordInput?.focus();
    } catch {
      // pressing again asks again
    }
  }

  // A room that was just made opens at its Copy link.
  const reveal = (details) =>
    untrack(() => {
      if (!fresh) return;
      details.open = true;
      details.querySelector('button').focus();
    });

  // At once, without asking: the snack bar's Undo puts it back.
  async function removePassword(entry) {
    if (busy) return;
    busy = 'remove';
    removeFailed = '';
    try {
      await admin.request('removePassword', { room: room.name, passwordId: entry.id });
      summary?.focus();
      onremoved?.(room.name, entry);
    } catch {
      removeFailed = entry.label;
    } finally {
      busy = '';
    }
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
  <span role="alert">{failed ? `${t('notSaved')[0]}. ${t('notSaved')[1]}` : text}</span>
  <button aria-disabled={running || undefined} onclick={cancel} {@attach focus}>{t('cancel')}</button>
  <button class="destructive" aria-busy={running || undefined} onclick={() => confirm(action)}>{running ? busyText : verb}</button>
{/snippet}

<details class="card room" {@attach reveal}>
  <summary bind:this={summary}><RoomIcon room={room.name} /><strong>{room.name}</strong> <span class={room.people.length && 'live'}>{activity}</span></summary>

  <div class="body">
    <!-- Who can join: each password is a key for one household, and the form adds another. -->
    <section class="group" aria-labelledby="{id}-passwords">
      <h3 id="{id}-passwords">{t('joinPasswords')}</h3>
      <ul class="list">
        {#each room.passwords as entry (entry.id)}
          <li>
            <span><strong>{entry.label}</strong>{entry.password}</span>
            <button aria-label={t('copyLinkFor', entry.label)} onclick={() => copier.copy(inviteLink(room.name, entry.password))}>{t('copyLink')}</button>
            <button aria-label={t('removeNamed', entry.label)} aria-disabled={busy === 'remove' || undefined} onclick={() => removePassword(entry)}>{t('remove')}</button>
          </li>
        {/each}
      </ul>
      <div class={removeFailed && 'problem'} role="alert">
        {#if removeFailed}<strong>{t('notRemoved', removeFailed)}</strong>{t('notSaved')[1]}{/if}
      </div>
      <CopyResult {copier} />

      <form class="add" onsubmit={add} novalidate aria-labelledby="{id}-new">
        <h4 id="{id}-new">{t('newPassword')}</h4>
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
        <div class="inset">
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
          <button type="button" aria-label={t('suggestPassword')} onclick={suggestAgain}>{t('suggest')}</button>
        </div>
        <div class={addProblem && 'problem'} role="alert">
          {#if addProblem}<strong>{t(addProblem)[0]}</strong>{t(addProblem)[1]}{/if}
        </div>
        <button type="submit" aria-busy={busy === 'add' || undefined}>{t(busy === 'add' ? 'adding' : 'addPassword')}</button>
      </form>
    </section>

    <!-- What concerns the whole room, apart from its passwords. -->
    <section class="group" aria-labelledby="{id}-room">
      <h3 id="{id}-room">{t('room')}</h3>
      {#if room.passwords.length}
        <!-- With the first password, usually the one the room was made with. -->
        <a class="button" href={inviteLink(room.name, room.passwords[0].password)}>{t('joinThisRoom')}</a>
      {/if}

      {#if asking === 'room'}
        <div class="row">{@render question(t('deleteAsk', room.name), t('delete'), t('deleting'), ondelete)}</div>
      {:else}
        <button class="destructive" onclick={() => ask('room')} {@attach takeFocus('room')}>{t('deleteRoom')}</button>
      {/if}
    </section>
  </div>
</details>
