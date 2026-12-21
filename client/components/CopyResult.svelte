<script>
  let { copier } = $props();

  const selectAll = (input) => {
    input.focus();
    input.select();
  };
</script>

{#if copier.link}
  <div class="problem">
    <p role="alert"><strong>Couldn't copy the link</strong>Copy it from here.</p>
    {#key copier.link}
      <input aria-label="Invite link" readonly value={copier.link} {@attach selectAll} onfocus={(e) => e.currentTarget.select()} />
    {/key}
    <button onclick={() => (copier.link = '')}>Close</button>
  </div>
{/if}
<p class="sr" role="status">{copier.copied ? 'Invite link copied' : ''}</p>
{#if copier.copied}<p class="pill" aria-hidden="true">Invite link copied</p>{/if}
