<script>
  import { language, LANGUAGES, setLanguage, t } from '../lib/i18n.svelte.js';
</script>

<div class="languages" role="group" aria-label={t('language')}>
  {#each LANGUAGES as { code, short, label } (code)}
    <button type="button" lang={code} aria-label={label} aria-pressed={language() === code} onclick={() => setLanguage(code)}>
      {short}
    </button>
  {/each}
</div>
