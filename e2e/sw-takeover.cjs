// Rehearses the update path for a phone that still has the 2026 build installed:
// load last year's build (its service worker takes control), deploy the new build to
// the same origin, open the app once, and expect to land on the new build without
// closing and reopening.
//
//   node e2e/sw-takeover.cjs <old-dist> <new-dist>
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const [oldDir, newDir] = process.argv.slice(2).map((p) => path.resolve(p));
const PORT = 4311;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.mjs'), '--dir', oldDir, '--port', String(PORT)], { stdio: 'inherit' });
  await sleep(1500);
  const browser = await chromium.launch();
  let failed = false;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await page.goto(ORIGIN, { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 });
    const oldTitle = await page.title();
    console.log(`old build loaded and controlled by its worker: "${oldTitle}"`);

    await fetch(`${ORIGIN}/__switch?dir=${encodeURIComponent(newDir)}`);
    console.log('new build deployed to the same origin');

    // The person opens the app once. The old worker answers from its cache first.
    const started = Date.now();
    await page.goto(ORIGIN, { waitUntil: 'load' });
    const firstPaintTitle = await page.title();
    console.log(`first paint after deploy: "${firstPaintTitle}"`);

    await page.waitForFunction((t) => document.title !== t, oldTitle, { timeout: 45000 });
    const newTitle = await page.title();
    console.log(`took over after ${Date.now() - started} ms: "${newTitle}"`);

    // And it settles: no reload loop.
    let navigations = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations++; });
    await sleep(5000);
    console.log(`navigations in the next 5 s: ${navigations}`);
    if (navigations > 0) throw new Error('the page kept reloading after the takeover');
    if (newTitle === oldTitle) throw new Error('still on the old build');
  } catch (error) {
    failed = true;
    console.error('FAILED:', error.message);
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(failed ? 1 : 0);
})();
