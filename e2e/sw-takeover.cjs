// Rehearses the update path for a phone that still has the 2026 build installed:
// load last year's build (its service worker takes control), deploy the new build to
// the same origin, open the app once, and expect to land on the new build without
// closing and reopening.
//
//   node e2e/sw-takeover.cjs <old-dist> <new-dist> [--invitation=<couple code>] [--session=<sandbox>:<jeff|ashley>]
//                            [--browser=webkit] [--port=4311]
//
// With --invitation, the first thing opened after the deploy is an invitation link (the
// way it happens when the link arrives in a message): the old build answers first, and
// the new one must still receive the invitation and start the opening. --session puts a
// sandbox phone's sign-in in the browser first (see e2e/sandbox.mjs).
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { launch, ENGINE } = require('./lib.cjs');

const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const flag = (name) => (flags.find((a) => a.startsWith(`--${name}=`)) || '').slice(name.length + 3) || null;
const [oldDir, newDir] = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((p) => path.resolve(p));
const INVITATION = flag('invitation');
const SESSION = flag('session');
const PORT = Number(flag('port') ?? 4311);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.mjs'), '--dir', oldDir, '--port', String(PORT)], { stdio: 'inherit' });
  await sleep(1500);
  // Someone else's server on this port would be told to serve another build.
  if (server.exitCode !== null) throw new Error(`Port ${PORT} is taken. Choose another with --port=`);
  const browser = await launch();
  let failed = false;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    if (SESSION) {
      const [sandboxName, who] = SESSION.split(':');
      const sandbox = JSON.parse(fs.readFileSync(path.join(__dirname, '.state', `sandbox-${sandboxName}.json`), 'utf8'));
      await context.addInitScript((session) => {
        if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session));
      }, sandbox[who].session);
    }
    // Counts whole-page loads in each tab. The app's own moves between screens are not among them.
    await context.addInitScript(() => sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads')) + 1)));
    const loads = async () => Number(await page.evaluate(() => sessionStorage.getItem('loads')));
    let page = await context.newPage();

    await page.goto(ORIGIN, { waitUntil: 'load' });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 });
    const oldTitle = await page.title();
    console.log(`${ENGINE}: old build loaded and controlled by its worker: "${oldTitle}"`);

    await fetch(`${ORIGIN}/__switch?dir=${encodeURIComponent(newDir)}`);
    console.log('new build deployed to the same origin');

    // The person opens the app once. The old worker answers from its cache first.
    const started = Date.now();
    if (INVITATION) {
      // A link tapped in a message opens a new tab; the app was not open.
      await page.close();
      page = await context.newPage();
      await page.goto(`${ORIGIN}/#j=${INVITATION}&p=a`, { waitUntil: 'load' });
    } else {
      await page.goto(ORIGIN, { waitUntil: 'load' });
    }
    const firstPaintTitle = await page.title();
    console.log(`first paint after deploy: "${firstPaintTitle}"`);

    await page.waitForFunction((t) => document.title !== t, oldTitle, { timeout: 45000 });
    const newTitle = await page.title();
    console.log(`took over after ${Date.now() - started} ms: "${newTitle}"`);

    // And it settles: no reload loop.
    const until = await loads();
    await sleep(5000);
    const more = (await loads()) - until;
    console.log(`loads in the next 5 s: ${more}`);
    if (more > 0) throw new Error('the page kept reloading after the takeover');
    if (newTitle === oldTitle) throw new Error('still on the old build');

    if (INVITATION) {
      // The invitation must have survived the hop from the old build to the new one.
      // (Its words wait for their type, for four seconds at most.)
      const cover = await page.locator('button.op-open').waitFor({ timeout: 10000 }).then(() => true, () => false);
      const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120);
      console.log(`after the takeover: ${page.url()} shows "${text}"`);
      if (!cover) throw new Error('the invitation did not lead to the opening');
      if (page.url().includes('j=')) throw new Error('the code is still in the address bar');
      if (page.url().includes('updated')) throw new Error('the takeover left its mark in the address bar');
    }
  } catch (error) {
    failed = true;
    console.error('FAILED:', error.message);
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(failed ? 1 : 0);
})();
