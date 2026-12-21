<script>
  import { language, LANGUAGES, setLanguage, t } from '../lib/i18n.svelte.js';
  import Icon from './Icon.svelte';

  // The gear in the top right of every screen. `extra` adds the test controls of a mock call.
  let { extra } = $props();
</script>

<div class="settings">
  <button popovertarget="settings" aria-label={t('settings')} title={t('settings')}><Icon name="settings" /></button>
  <div id="settings" class="menu" popover>
    <h2>{t('language')}</h2>
    <div class="choices" role="group" aria-label={t('language')}>
      {#each LANGUAGES as { code, label } (code)}
        <button lang={code} aria-pressed={language() === code} onclick={() => setLanguage(code)}>{label}</button>
      {/each}
    </div>
    {@render extra?.()}
  </div>
</div>
