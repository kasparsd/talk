import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

export async function launchBrowser({ backgroundTabs = false } = {}) {
	assert.ok(process.env.CHROME, 'Set CHROME to the Chrome executable');
	const browser = await puppeteer.launch({
		executablePath: process.env.CHROME,
		args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'],
		// Let Chrome throttle hidden tabs for call checks. Capacity uses separate visible windows.
		ignoreDefaultArgs: backgroundTabs
			? ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
			: false,
	});
	// Chrome helpers can inherit the log pipes and keep the runner alive after Chrome exits.
	const child = browser.process();
	child.once('exit', () => {
		child.stderr?.destroy();
		child.stdout?.destroy();
	});
	return browser;
}
