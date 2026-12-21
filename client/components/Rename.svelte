<script>
  import { t } from '../lib/i18n.svelte.js';
  import { hasLightDismiss, invoke } from '../lib/platform.js';
  import { FACES } from '../lib/avatar.js';
  import { cleanName } from '../lib/settings.js';
  import Avatar from './Avatar.svelte';

  // The dialog opened by pressing your own tile: your name and your creature.
  let { call } = $props();

  let dialog;
  let input;
  let name = $state('');
  let face = $state(0);
  let problem = $state(''); // '' or the key of a message
  let busy = $state(false);

  function reset() {
    name = call.name;
    face = call.face;
    problem = '';
  }
  $effect(reset); // and again after closing, so it opens with the current name

  // Where closedby is missing: only a press on the backdrop has the dialog itself as its target.
  let pressedOutside = false;
  const dismiss = hasLightDismiss()
    ? {}
    : {
        onpointerdown: (event) => (pressedOutside = event.target === dialog),
        onclick: (event) => pressedOutside && event.target === dialog && dialog.close(),
      };

  async function onsubmit(event) {
    event.preventDefault();
    if (busy) return;
    const next = cleanName(name);
    problem = next ? '' : 'noName';
    if (!next) return input.focus();
    busy = true;
    try {
      if (next !== call.name || face !== call.face) await call.rename(next, face);
      dialog.close();
    } catch {
      problem = 'notSaved';
      input.focus();
    } finally {
      busy = false;
    }
  }
</script>

<dialog id="rename" closedby="any" aria-labelledby="rename-title" bind:this={dialog} onclose={reset} {...dismiss}>
  <form {onsubmit} novalidate>
    <label id="rename-title" for="new-name">{t('changeName')}</label>
    <!-- svelte-ignore a11y_autofocus (a dialog puts the focus on it) -->
    <input
      id="new-name"
      bind:value={name}
      bind:this={input}
      onfocus={() => input.select()}
      autofocus
      maxlength="20"
      autocomplete="nickname"
      placeholder={t('yourName')}
      aria-invalid={problem ? 'true' : 'false'}
      aria-describedby={problem ? 'rename-problem' : undefined}
    />
    <div class={problem && 'problem'} id="rename-problem" role="alert">
      {#if problem}<strong>{t(problem)[0]}</strong>{t(problem)[1]}{/if}
    </div>
    <fieldset class="faces">
      <legend>{t('yourFace')}</legend>
      {#each { length: FACES }, i (i)}
        <label>
          <input type="radio" name="face" value={i} bind:group={face} aria-label={t('faceNumber', i + 1)} />
          <Avatar name={cleanName(name) || call.name} face={i} />
        </label>
      {/each}
    </fieldset>
    <button type="submit" aria-busy={busy || undefined}>{t(busy ? 'saving' : 'save')}</button>
    <button type="button" {...invoke('close', 'rename')}>{t('cancel')}</button>
  </form>
</dialog>
