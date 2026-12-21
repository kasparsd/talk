// Only notifications: there is deliberately no fetch handler, and nothing is cached for offline use.
const TEXTS = {
  en: { in: (name, room) => `${name} is in ${room}`, someone: 'Someone is in your room' },
  lv: { in: (name, room) => `${name} ir istabā ${room}`, someone: 'Kāds ir tavā istabā' },
};

/** The page leaves the chosen language in a cache (lib/i18n.svelte.js). */
async function texts() {
  const chosen = await caches
    .match('/lang')
    .then((response) => response?.text())
    .catch(() => undefined);
  return TEXTS[chosen] ?? TEXTS.en;
}

self.addEventListener('push', (event) => {
  let data;
  try {
    data = event.data.json();
  } catch {
    data = {};
  }
  const { room, name } = data ?? {};
  // Every push must show a notification (iOS takes the permission away otherwise).
  event.waitUntil(
    texts().then((text) =>
      self.registration.showNotification(room && name ? text.in(name, room) : text.someone, {
        icon: '/icon-192.png',
        tag: `${room}/${name}`,
        renotify: true,
        data: { room },
      }),
    ),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { room } = event.notification.data;
  const path = room ? `/room/${room}` : '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).pathname === path);
      return open ? open.focus() : self.clients.openWindow(path);
    })(),
  );
});
