<script>
  import { t } from '../lib/i18n.svelte.js';
  import { cleanName } from '../lib/settings.js';

  // The popover opened by your own name on your tile.
  let { call } = $props();

  let popover;
  let input;
  let name = $state('');
  let problem = $state(''); // '' or the key of a message
  let busy = $state(false);

  function ontoggle(event) {
    if (event.newState !== 'open') return;
    name = call.name;
    problem = '';
    // The field must have its value before it is selected.
    queueMicrotask(() => input.select());
  }

  async function onsubmit(event) {
    event.preventDefault();
    if (busy) return;
    const next = cleanName(name);
    problem = next ? '' : 'noName';
    if (!next) return input.focus();
    busy = true;
    try {
      if (next !== call.name) await call.rename(next);
      popover.hidePopover();
    } catch {
      problem = 'notSaved';
      input.focus();
    } finally {
      busy = false;
    }
  }
</script>

<div id="rename" class="menu top" popover aria-label={t('changeName')} bind:this={popover} {ontoggle}>
  <form {onsubmit} novalidate>
    <label for="new-name">{t('name')}</label>
    <input
      id="new-name"
      bind:value={name}
      bind:this={input}
      maxlength="20"
      autocomplete="nickname"
      placeholder={t('yourName')}
      aria-invalid={problem ? 'true' : 'false'}
      aria-describedby={problem ? 'rename-problem' : undefined}
    />
    <div class={problem && 'problem'} id="rename-problem" role="alert">
      {#if problem}<strong>{t(problem)[0]}</strong>{t(problem)[1]}{/if}
    </div>
    <button type="submit" aria-busy={busy || undefined}>{t(busy ? 'saving' : 'save')}</button>
  </form>
</div>
