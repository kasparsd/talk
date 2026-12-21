import { writeSync } from 'node:fs';

function record(level, message, fields) {
	return JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
}

export function info(message, fields) {
	console.log(record('info', message, fields));
}

export function warn(message, fields) {
	console.warn(record('warn', message, fields));
}

// Flush the last record before exiting, even when stderr is a pipe.
export function fatal(message, error) {
	writeSync(2, record('error', message, { reason: error.message }) + '\n');
	process.exit(1);
}
