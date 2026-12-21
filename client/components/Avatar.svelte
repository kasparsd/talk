<script>
  import { avatar } from '../lib/avatar.js';

  let { name } = $props();
  const face = $derived(avatar(name));
</script>

<!-- Decoration: the name is written under it. -->
<svg class="avatar a{face.colour}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  {#each face.shapes as [kind, d], i (i)}
    <path class={kind} {d} />
  {/each}
</svg>
