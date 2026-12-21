// Fixed fields only. Neither endpoint exposes room names, peer identifiers or invite data.
export function snapshot(rooms) {
	const cpu = process.cpuUsage();
	const memory = process.memoryUsage();
	const stats = {
		uptime_seconds: Math.floor(process.uptime()),
		node_cpu_seconds_total: (cpu.user + cpu.system) / 1e6,
		node_resident_memory_bytes: memory.rss,
		node_heap_used_bytes: memory.heapUsed,
		node_heap_total_bytes: memory.heapTotal,
		node_external_memory_bytes: memory.external,
		active_rooms: 0,
		participants: 0,
		microphones: 0,
		cameras: 0,
		screen_shares: 0,
		audio_subscriptions: 0,
		video_subscriptions: 0,
	};
	for (const room of rooms) {
		let active = false;
		for (const peer of room.peers) {
			if (!peer.joined) continue;
			active = true;
			stats.participants++;
			for (const [source, producer] of peer.producers) {
				if (producer.paused || producer.closed) continue;
				if (source === 'mic') stats.microphones++;
				if (source === 'cam') stats.cameras++;
				if (source === 'screen') stats.screen_shares++;
			}
			for (const consumer of peer.consumers.values()) {
				if (consumer.paused || consumer.producerPaused || consumer.closed) continue;
				if (consumer.kind === 'audio') stats.audio_subscriptions++;
				else stats.video_subscriptions++;
			}
		}
		if (active) stats.active_rooms++;
	}
	return stats;
}

export function prometheus(stats) {
	return Object.entries(stats).map(([name, value]) => {
		const type = name.endsWith('_total') ? 'counter' : 'gauge';
		return `# TYPE talk_${name} ${type}\ntalk_${name} ${value}\n`;
	}).join('');
}

// Collect on demand. Share the worker round trips across simultaneous scrapes and admin polls.
export function mediaStats(worker, rooms) {
	let next = 0;
	let pending;
	async function read() {
		const transports = [];
		for (const room of rooms.values()) {
			for (const peer of room.peers) {
				for (const transport of peer.transports.values()) transports.push(transport);
			}
		}
		const [usage, ...reports] = await Promise.all([
			worker.getResourceUsage(),
			...transports.map((transport) => transport.getStats().catch(() => [])),
		]);
		const stats = {
			worker_cpu_seconds_total: (usage.ru_utime + usage.ru_stime) / 1000,
			worker_peak_memory_bytes: usage.ru_maxrss * 1024,
			media_receive_bits_per_second: 0,
			media_send_bits_per_second: 0,
		};
		for (const report of reports.flat()) {
			stats.media_receive_bits_per_second += report.recvBitrate;
			stats.media_send_bits_per_second += report.sendBitrate;
		}
		return stats;
	}

	return () => {
		if (performance.now() >= next) {
			next = performance.now() + 1000;
			pending = read().catch(() => ({}));
		}
		return pending;
	};
}
