import { isIP } from 'node:net';

function integer(env, name, fallback, min, max) {
	const raw = env[name] || String(fallback);
	const value = Number(raw);
	if (!/^\d+$/.test(raw) || value < min || value > max) {
		throw new Error(`${name} must be a whole number from ${min} to ${max}`);
	}
	return value;
}

// The contact that push services see. Apple rejects localhost, and an address or a
// one-word host name is no contact either, so those fall back to the project's page.
function pushSubject({ PUSH_SUBJECT, ANNOUNCED_ADDRESS: host = '' }) {
	if (PUSH_SUBJECT) {
		if (!/^(https:\/\/|mailto:)./.test(PUSH_SUBJECT)) throw new Error('PUSH_SUBJECT must be an https: URL or a mailto: address');
		return PUSH_SUBJECT;
	}
	const isDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) && !isIP(host) && !host.endsWith('.localhost');
	return isDomain ? `https://${host}` : 'https://github.com/kasparsd/talk';
}

export function loadConfig(env = process.env) {
	const adminPassword = env.ADMIN_PASSWORD ?? '';
	if (adminPassword.length < 12) throw new Error('ADMIN_PASSWORD is required (at least 12 characters)');
	if (Boolean(env.TLS_CERT) !== Boolean(env.TLS_KEY)) throw new Error('Set both TLS_CERT and TLS_KEY, or neither');

	const metricsToken = env.METRICS_TOKEN || '';
	if (metricsToken && (metricsToken === adminPassword || !/^[!-~]{16,}$/.test(metricsToken))) {
		throw new Error('METRICS_TOKEN must be distinct from ADMIN_PASSWORD and contain 16 or more printable ASCII characters without spaces');
	}

	return {
		adminPassword,
		metricsToken,
		// Which commit this image was built from: set by the image build, empty when run from a checkout.
		revision: /^[0-9a-f]{7,40}$/i.test(env.REVISION ?? '') ? env.REVISION.toLowerCase() : '',
		dataDir: env.DATA_DIR || 'data',
		announcedAddress: env.ANNOUNCED_ADDRESS || '127.0.0.1',
		pushSubject: pushSubject(env),
		host: env.HOST || '127.0.0.1',
		port: integer(env, 'PORT', 3000, 0, 65535),
		rtcPort: integer(env, 'RTC_PORT', 44444, 1, 65535),
		rtcListenIp: env.RTC_LISTEN_IP || '0.0.0.0',
		tls: env.TLS_CERT ? { cert: env.TLS_CERT, key: env.TLS_KEY } : null,
		maxPeers: integer(env, 'MAX_PEERS', 8, 1, 100),
		trustProxy: env.TRUST_PROXY === '1',
	};
}
