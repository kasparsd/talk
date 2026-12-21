<script>
  import { t } from '../lib/i18n.svelte.js';
  let { copier } = $props();

  const selectAll = (input) => {
    input.focus();
    input.select();
  };
</script>

{#if copier.link}
  <div class="problem">
    <p role="alert"><strong>{t('copyFailed')[0]}</strong>{t('copyFailed')[1]}</p>
    {#key copier.link}
      <input aria-label={t('inviteLink')} readonly value={copier.link} {@attach selectAll} onfocus={(e) => e.currentTarget.select()} />
    {/key}
    <button onclick={() => (copier.link = '')}>{t('close')}</button>
  </div>
{/if}
<p class="sr" role="status">{copier.copied ? t('linkCopied') : ''}</p>
{#if copier.copied}<p class="pill" aria-hidden="true">{t('linkCopied')}</p>{/if}
