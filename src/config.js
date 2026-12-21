function integer(env, name, fallback, min, max) {
	const raw = env[name] || String(fallback);
	const value = Number(raw);
	if (!/^\d+$/.test(raw) || value < min || value > max) {
		throw new Error(`${name} must be a whole number from ${min} to ${max}`);
	}
	return value;
}

export function loadConfig(env = process.env) {
	const adminPassword = env.ADMIN_PASSWORD ?? '';
	if (adminPassword.length < 12) throw new Error('ADMIN_PASSWORD is required (at least 12 characters)');
	if (Boolean(env.TLS_CERT) !== Boolean(env.TLS_KEY)) throw new Error('Set both TLS_CERT and TLS_KEY, or neither');

	return {
		adminPassword,
		dataDir: env.DATA_DIR || 'data',
		announcedAddress: env.ANNOUNCED_ADDRESS || '127.0.0.1',
		host: env.HOST || '127.0.0.1',
		port: integer(env, 'PORT', 3000, 0, 65535),
		rtcPort: integer(env, 'RTC_PORT', 44444, 1, 65535),
		rtcListenIp: env.RTC_LISTEN_IP || '0.0.0.0',
		tls: env.TLS_CERT ? { cert: env.TLS_CERT, key: env.TLS_KEY } : null,
		maxPeers: integer(env, 'MAX_PEERS', 8, 1, 100),
		trustProxy: env.TRUST_PROXY === '1',
	};
}
