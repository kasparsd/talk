import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { accessSync, closeSync, constants, fchmodSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RequestError } from './room.js';

const MAX_ROOMS = 50;
const MAX_PASSWORDS = 20;

const WORDS = `
	apple banana berry cherry lemon mango melon peach pear plum carrot pumpkin
	bread cookie honey waffle muffin noodle pickle cheese tiger lion panda koala
	otter beaver rabbit turtle dolphin whale shark penguin parrot falcon eagle robin
	puppy kitten pony zebra giraffe monkey hippo badger hedgehog squirrel dragon unicorn
	river lake ocean island forest meadow mountain valley desert canyon beach garden
	cloud rainbow thunder snow sunny breeze comet planet rocket moon star meteor
	castle bridge tower cabin wagon train boat canoe kite balloon drum flute
	piano robot wizard knight pirate ninja explorer captain marble pebble crystal diamond
	emerald ruby amber silver golden purple orange yellow green blue crimson violet
`.trim().split(/\s+/);

export const digest = (value) => createHash('sha256').update(value).digest();
export const isRoomName = (value) => /^[a-z0-9-]{1,32}$/.test(value);

const invalid = (message) => new RequestError('bad_request', message);
const hasControl = (value) => /\p{Cc}/u.test(value);
const length = (value) => [...value].length;

// Each returns the normalised value, or throws.
export function roomName(value) {
	const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
	if (!isRoomName(name)) throw invalid('Invalid room name');
	return name;
}

function labelText(value) {
	const label = typeof value === 'string' ? value.trim() : '';
	if (!label || length(label) > 30 || hasControl(label)) throw invalid('Invalid label');
	return label;
}

const normalizePassword = (value) => value.trim().toLowerCase();

function passwordText(value) {
	const password = typeof value === 'string' ? normalizePassword(value) : '';
	if (length(password) < 8 || length(password) > 64 || hasControl(password)) {
		throw invalid('A password needs 8 to 64 characters');
	}
	return password;
}

// Three different words: a repeat reads like a typo.
function generatePassword() {
	const words = new Set();
	while (words.size < 3) words.add(WORDS[randomInt(WORDS.length)]);
	return `${[...words].join('-')}-${randomInt(10, 100)}`;
}

// Two different words, so a room name can be read out and typed.
function generateRoomName() {
	const first = randomInt(WORDS.length);
	const second = (first + 1 + randomInt(WORDS.length - 1)) % WORDS.length;
	return `${WORDS[first]}-${WORDS[second]}`;
}

const newEntry = (label, password = generatePassword()) => ({ id: randomUUID(), label, password });

// Throws on anything this program would not have written itself.
function parse(text) {
	const check = (ok) => {
		if (!ok) throw new Error('unexpected content');
	};
	const rooms = new Map();
	const active = new Map();
	const data = JSON.parse(text);
	check(Array.isArray(data?.rooms) && data.rooms.length <= MAX_ROOMS);
	for (const { name, passwords, lastActive } of data.rooms) {
		check(roomName(name) === name && !rooms.has(name));
		check(lastActive === undefined || Number.isSafeInteger(lastActive));
		if (lastActive !== undefined) active.set(name, lastActive);
		check(Array.isArray(passwords) && passwords.length <= MAX_PASSWORDS);
		const ids = new Set();
		rooms.set(
			name,
			passwords.map(({ id, label, password }) => {
				check(typeof id === 'string' && id && !ids.has(id));
				check(labelText(label) === label && passwordText(password) === password);
				ids.add(id);
				return { id, label, password };
			}),
		);
	}
	return { rooms, active };
}

function load(path) {
	let text;
	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		if (error.code === 'ENOENT') return { rooms: new Map(), active: new Map() };
		throw error;
	}
	try {
		return parse(text);
	} catch {
		// The parser's own message could quote passwords into the log.
		throw new Error(`${path} is damaged; repair it or restore a backup`);
	}
}

// Replaces the file in one step, readable by this user only.
export function writePrivateJson(path, data) {
	const temporary = `${path}.tmp`;
	const file = openSync(temporary, 'w', 0o600);
	try {
		fchmodSync(file, 0o600); // the mode above is ignored if the file was left over
		writeFileSync(file, `${JSON.stringify(data, null, '\t')}\n`);
		fsyncSync(file);
	} finally {
		closeSync(file);
	}
	renameSync(temporary, path);
}

// Saved rooms. The map and its arrays are never changed in place, so a failed write changes nothing.
export function createStore(dir) {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	accessSync(dir, constants.W_OK);
	const path = join(dir, 'rooms.json');
	let { rooms, active } = load(path);

	// active: when someone was last in each room, in milliseconds since 1970.
	function save(next, nextActive = active) {
		const data = { rooms: [...next].map(([name, passwords]) => ({ name, lastActive: nextActive.get(name), passwords })) };
		writePrivateJson(path, data);
		rooms = next;
		active = nextActive;
	}

	function passwordsOf(name) {
		const passwords = rooms.get(name);
		if (!passwords) throw invalid('Unknown room');
		return passwords;
	}

	return {
		list: () =>
			[...rooms].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, passwords]) => ({ name, passwords, lastActive: active.get(name) ?? null })),

		// Someone joined or left: the room was in use just now. A room deleted meanwhile is left alone.
		markActive(name, now = Date.now()) {
			if (rooms.has(name)) save(rooms, new Map(active).set(name, now));
		},

		// The id of the matching password, or undefined. Always does the same amount of work,
		// so timing does not tell whether the room exists or how many passwords it has.
		match(name, password) {
			const passwords = rooms.get(name) ?? [];
			const given = digest(normalizePassword(password));
			let found;
			for (let i = 0; i < MAX_PASSWORDS; i++) {
				const equal = timingSafeEqual(given, digest(passwords[i]?.password ?? ''));
				if (equal && passwords[i]) found = passwords[i].id;
			}
			return found;
		},

		has: (name, passwordId) => Boolean(rooms.get(name)?.some(({ id }) => id === passwordId)),

		// A free room name and a password to start a new room with.
		suggest() {
			let room = generateRoomName();
			while (rooms.has(room)) room = generateRoomName();
			return { room, password: generatePassword() };
		},

		createRoom(value, password) {
			const name = roomName(value);
			if (rooms.has(name)) throw new RequestError('exists', 'That room already exists');
			if (rooms.size >= MAX_ROOMS) throw new RequestError('limit', 'Too many rooms');
			const entry = newEntry('Family', password === undefined ? undefined : passwordText(password));
			save(new Map(rooms).set(name, [entry]));
		},

		deleteRoom(value) {
			const name = roomName(value);
			passwordsOf(name);
			const next = new Map(rooms);
			next.delete(name);
			const nextActive = new Map(active);
			nextActive.delete(name);
			save(next, nextActive);
		},

		addPassword(value, label, password) {
			const name = roomName(value);
			const passwords = passwordsOf(name);
			const entry = newEntry(labelText(label), password === undefined ? undefined : passwordText(password));
			if (passwords.some((other) => other.password === entry.password)) {
				throw new RequestError('exists', 'The room already has that password');
			}
			if (passwords.length >= MAX_PASSWORDS) throw new RequestError('limit', 'Too many passwords');
			save(new Map(rooms).set(name, [...passwords, entry]));
		},

		removePassword(value, passwordId) {
			const name = roomName(value);
			const passwords = passwordsOf(name);
			const remaining = passwords.filter(({ id }) => id !== passwordId);
			if (remaining.length === passwords.length) throw invalid('Unknown password');
			save(new Map(rooms).set(name, remaining));
		},
	};
}
