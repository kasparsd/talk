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
    grid: ['M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z', ''],
    speaker: ['M4 4h16v10H4Z', 'M4 19h3M10.5 19h3M17 19h3'],
    room: ['M6 21V4h12v17M3 21h18M14.5 12.5h.01'],
    screen: ['M3 4h18v12H3Z', 'M8 20h8M12 16v4'],
    settings: [
      'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
      'M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4.4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4.4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5a7 7 0 0 0 .1-1.2Z',
    ],
    leave: ['', 'M10 4H4v16h6M9 12h12M17 8l4 4-4 4'],
  };

  let { name } = $props();
  const [body, lines] = $derived(PATHS[name]);
</script>

<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path class="body" d={body} />
  <path d={lines} />
</svg>
