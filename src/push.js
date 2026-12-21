import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { warn } from './log.js';
import { RequestError } from './room.js';
import { writePrivateJson } from './store.js';

const MAX_PER_ROOM = 50;
const COOLDOWN = 5 * 60_000;
// "Someone is here" is stale after a few minutes, so the push service need not keep it longer.
const SEND_OPTIONS = { TTL: COOLDOWN / 1000, urgency: 'high', timeout: 10_000 };

const invalid = () => new RequestError('bad_request', 'Invalid subscription');
const isKey = (value, bytes) => typeof value === 'string' && /^[\w-]+$/.test(value) && Buffer.from(value, 'base64url').length === bytes;

// Only known push services, so a subscription cannot make the server request arbitrary URLs.
function isPushEndpoint(value) {
	if (typeof value !== 'string' || value.length > 1000) return false;
	const url = URL.parse(value);
	if (!url || url.protocol !== 'https:' || url.port || url.username || url.password) return false;
	const { hostname } = url;
	return (
		hostname === 'fcm.googleapis.com' ||
		hostname === 'updates.push.services.mozilla.com' ||
		hostname.endsWith('.push.apple.com') ||
		hostname.endsWith('.notify.windows.com')
	);
}

// The parts of a browser's PushSubscription that are kept, or throws.
function parseSubscription(value) {
	const { endpoint, keys } = value ?? {};
	if (!isPushEndpoint(endpoint) || !isKey(keys?.p256dh, 65) || !isKey(keys?.auth, 16)) throw invalid();
	return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

function load(path) {
	let text;
	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		if (error.code === 'ENOENT') return null;
		throw error;
	}
	try {
		const { vapid, subscriptions } = JSON.parse(text);
		if (!isKey(vapid?.publicKey, 65) || !isKey(vapid?.privateKey, 32)) throw invalid();
		return {
			vapid,
			subscriptions: subscriptions.map(({ room, passwordId, ...subscription }) => ({ room, passwordId, ...parseSubscription(subscription) })),
		};
	} catch {
		// The parser's own message could quote the private key into the log.
		throw new Error(`${path} is damaged; repair it or delete it (everyone then has to turn notifications on again)`);
	}
}

// Who to tell when someone enters a room. `send` has the signature of web-push's sendNotification.
export function createPush({ dir, subject, send = sendNotification }) {
	const path = join(dir, 'push.json');
	const stored = load(path);
	const vapid = stored?.vapid ?? generateVAPIDKeys();
	// Never changed in place, so a failed write changes nothing.
	let subscriptions = stored?.subscriptions ?? [];
	const notified = new Map(); // "room name" → when

	function save(next) {
		writePrivateJson(path, { vapid, subscriptions: next });
		subscriptions = next;
	}

	function remove(unwanted) {
		const next = subscriptions.filter((entry) => !unwanted(entry));
		if (next.length < subscriptions.length) save(next);
	}

	if (!stored) save(subscriptions);

	async function deliver({ endpoint, keys }, payload) {
		try {
			await send({ endpoint, keys }, payload, { ...SEND_OPTIONS, vapidDetails: { subject, ...vapid } });
		} catch (error) {
			// The endpoint is a secret of the device, so only the service's name is logged.
			warn('Push failed', { service: new URL(endpoint).hostname, status: error.statusCode, error: error.name });
			if (error.statusCode !== 404 && error.statusCode !== 410) return;
			try {
				remove((entry) => entry.endpoint === endpoint);
			} catch (failure) {
				warn('Could not drop a subscription', { code: failure.code });
			}
		}
	}

	return {
		publicKey: vapid.publicKey,

		// One per endpoint and room. Returns the endpoint.
		subscribe(room, passwordId, value) {
			const entry = { room, passwordId, ...parseSubscription(value) };
			const same = (other) => other.room === room && other.endpoint === entry.endpoint;
			const existing = subscriptions.find(same);
			if (JSON.stringify(existing) === JSON.stringify(entry)) return entry.endpoint;
			if (!existing && subscriptions.filter((other) => other.room === room).length >= MAX_PER_ROOM) {
				throw new RequestError('limit', 'Too many devices want notifications for this room');
			}
			save([...subscriptions.filter((other) => !same(other)), entry]);
			return entry.endpoint;
		},

		unsubscribe(room, endpoint) {
			if (typeof endpoint !== 'string') throw invalid();
			remove((entry) => entry.room === room && entry.endpoint === endpoint);
		},

		// Drops subscriptions whose password or room is gone.
		prune: (valid) => remove((entry) => !valid(entry.room, entry.passwordId)),

		// Tells the room's subscribers, except `present` endpoints, that `name` came in.
		// Callers do not wait for the result, which never rejects.
		async notify(room, name, present) {
			const now = Date.now();
			for (const [key, at] of notified) {
				if (now - at >= COOLDOWN) notified.delete(key);
			}
			const key = `${room} ${name}`;
			if (notified.has(key)) return;
			notified.set(key, now);
			const payload = JSON.stringify({ room, name });
			const targets = subscriptions.filter((entry) => entry.room === room && !present.has(entry.endpoint));
			await Promise.all(targets.map((entry) => deliver(entry, payload)));
		},
	};
}
