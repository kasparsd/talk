// Remembered settings and invite links. Storage can be unavailable (private
// mode, blocked cookies), in which case nothing is remembered.

export function load(key) {
  try {
    return localStorage.getItem(`talk.${key}`) ?? '';
  } catch {
    return '';
  }
}

export function save(key, value) {
  try {
    if (value) localStorage.setItem(`talk.${key}`, value);
    else localStorage.removeItem(`talk.${key}`);
  } catch {
    // ignore
  }
}

export function cleanRoom(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 32);
}

/** A person's name, or with another limit a password label. */
export function cleanName(value, max = 20) {
  return [...value.replace(/\p{Cc}/gu, '').trim()].slice(0, max).join('').trim();
}

/** The key under which a room's join password is remembered. */
export const passwordKey = (room) => `password.${room}`;
// The name last used in that room: people go by different names in different rooms.
export const nameKey = (room) => `name.${room}`;

function roomNames() {
  try {
    return [...JSON.parse(load('rooms'))];
  } catch {
    return [];
  }
}

/** Rooms this device has been in, newest first, each with its password. */
export function recentRooms() {
  return roomNames()
    .map((room) => ({ room, password: load(passwordKey(room)) }))
    .filter(({ password }) => password);
}

export function rememberRoom(room) {
  save('rooms', JSON.stringify([room, ...roomNames().filter((name) => name !== room)].slice(0, 10)));
}

export function forgetRoom(room) {
  save('rooms', JSON.stringify(roomNames().filter((name) => name !== room)));
}

export function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Reads `/room/<name>#<password>` and removes the password from the address bar;
 * the path stays. The caller remembers the password after a successful join.
 */
export function readInvite() {
  const room = cleanRoom(decode(location.pathname.match(/^\/room\/([^/]+)\/?$/)?.[1] ?? ''));
  const password = decode(location.hash.slice(1));
  if (password) {
    history.replaceState(history.state, '', location.pathname + location.search);
  }
  return { room, password };
}

export function inviteLink(room, password) {
  return `${location.origin}/room/${room}#${encodeURIComponent(password)}`;
}
