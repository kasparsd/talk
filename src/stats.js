// Fixed fields only. Neither endpoint exposes room names, peer identifiers or invite data.
export function snapshot(rooms) {
	const cpu = process.cpuUsage();
	const stats = {
		uptime_seconds: Math.floor(process.uptime()),
		node_cpu_seconds_total: (cpu.user + cpu.system) / 1e6,
		node_resident_memory_bytes: process.memoryUsage.rss(),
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
