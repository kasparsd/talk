// Takes the README's screenshots from the app as it is now, in English: node tools/screenshots.js
// The call is the made-up one (/?mock), so no Talk server, camera or microphone is needed.
// Needs Playwright, which is not a dependency of the app (see the README).
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const { chromium, devices } = await import('playwright').catch(() => {
  console.error('Playwright is missing: npm install --no-save --package-lock=false playwright');
  process.exit(1);
});

const root = new URL('..', import.meta.url);
const out = fileURLToPath(new URL('docs/screenshots/', root));

const shots = {
  // An invite link: the room and password are known, only the name is asked.
  join: { path: '/room/minecraft#falcon-eagle', ready: 'form' },
  // Alone in a room: the invite link is showing.
  invite: { path: '/?mock=1', ready: '#invite input' },
  // Four people, some with their camera on.
  call: { path: '/?mock=4', ready: '.tiles' },
};

process.chdir(fileURLToPath(root));
const server = await createServer({ logLevel: 'error', server: { port: 5173 } });
await server.listen();
const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch();

try {
  for (const [name, { path, ready }] of Object.entries(shots)) {
    // A new context each time, so nothing is remembered from the shot before.
    const context = await browser.newContext({ ...devices['iPhone 13'], locale: 'en-GB', colorScheme: 'dark' });
    const page = await context.newPage();
    await page.goto(origin + path);
    await page.locator(ready).first().waitFor();
    if (name === 'join') await page.getByRole('textbox').fill('Anna');
    await page.evaluate(() => document.activeElement.blur()); // no focus outlines
    await page.screenshot({ path: `${out}${name}.png` });
    await context.close();
    console.log(`docs/screenshots/${name}.png`);
  }
} finally {
  await browser.close();
  await server.close();
}
