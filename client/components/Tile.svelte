<script>
  import Icon from './Icon.svelte';

  let { name, self = false, muted, video, speaking } = $props();

  // A colour that stays the same for a name, on every device.
  const color = $derived([...name].reduce((sum, c) => sum + c.codePointAt(0), 0) % 8);
  const initial = $derived([...name][0]?.toUpperCase() ?? '?');

  const show = (track) => (element) => {
    element.muted = true; // sound comes from the <audio> elements
    element.srcObject = new MediaStream([track]);
    element.play().catch(() => {});
    return () => (element.srcObject = null);
  };
</script>

<li class="tile" data-speaking={speaking || undefined}>
  <div class="picture">
    {#if video}
      <video class={{ mirrored: self }} autoplay playsinline muted {@attach show(video)}></video>
    {:else}
      <span class={['initial', `c${color}`]} aria-hidden="true">{initial}</span>
    {/if}
  </div>
  <p class="name">
    <span>{name}{self ? ' (you)' : ''}</span>
    {#if muted}
      <span role="img" aria-label="Muted"><Icon name="micOff" /></span>
    {:else if speaking}
      <span class="sr">talking</span>
    {/if}
  </p>
</li>
