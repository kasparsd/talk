<script>
  import { avatar } from '../lib/avatar.js';

  let { name, face = 0, level = 0 } = $props();
  const drawing = $derived(avatar(name, face, level));
</script>

<!-- Decoration: the name is written under it. -->
<svg class={['avatar', drawing.paint, level > 3 && 'shout']} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  {#each drawing.shapes as [kind, d], i (i)}
    <path class={kind} {d} />
  {/each}
</svg>
