<script>
  import { roomIcon } from '../lib/room-icon.js';

  let { room } = $props();
  const drawing = $derived(roomIcon(room));
</script>

<!-- Decoration: the room's name is always written beside it. -->
<svg class={['avatar', 'room-icon', drawing.paint]} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  {#each drawing.shapes as [kind, d], i (i)}
    <path class={kind} {d} />
  {/each}
</svg>
