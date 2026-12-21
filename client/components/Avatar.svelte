<script>
  import { avatar } from '../lib/avatar.js';

  let { name, face = 0 } = $props();
  const drawing = $derived(avatar(name, face));
</script>

<!-- Decoration: the name is written under it. -->
<svg class="avatar a{drawing.colour}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  {#each drawing.shapes as [kind, d], i (i)}
    <path class={kind} {d} />
  {/each}
</svg>
