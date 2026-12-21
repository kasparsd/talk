<script>
  // [shape that fills when a button is on, lines that never fill]
  const PATHS = {
    mic: ['M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z', 'M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8'],
    micOff: ['', 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8M3 3l18 18'],
    cam: ['M3 7h12v10H3ZM15 10l6-3v10l-6-3Z', ''],
    camOff: ['', 'M3 7h12v10H3ZM15 10l6-3v10l-6-3M3 3l18 18'],
    join: ['', 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z'],
    invite: ['', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M19 8v6M16 11h6'],
    bell: ['M6 17v-6a6 6 0 0 1 12 0v6Z', 'M4 17h16M10 21h4'],
    bellOff: ['', 'M6 17v-6a6 6 0 0 1 12 0v6ZM4 17h16M10 21h4M3 3l18 18'],
    edit: ['', 'M4 20h4L19 9l-4-4L4 16ZM13 7l4 4'],
    leave: ['', 'M10 4H4v16h6M9 12h12M17 8l4 4-4 4'],
  };

  let { name } = $props();
  const [body, lines] = $derived(PATHS[name]);
</script>

<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path class="body" d={body} />
  <path d={lines} />
</svg>
