// A newer build is deployed while the app is open. It has to take over by itself, but
// not in the middle of a sentence and not in the middle of the opening (src/pwa.ts).
// The "newer build" is a copy of the given one with another title and a changed
// revision, so one build is enough.
//
//   node e2e/sw-update.cjs <dist> [--browser=webkit] [--port=4321]
//
// Needs the local Supabase stack, like e2e/edges.cjs. Takes about 40 seconds.
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, phone, sleep, STATE, ROOT, ENGINE } = require('./lib.cjs');

const DIST = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? path.join(ROOT, 'dist'));
const NEWER = fs.mkdtempSync(path.join(os.tmpdir(), 'date-bingo-newer-'));
const TITLE = 'Date Bingo, newer';
// Two servers, on this port and the next. Each engine has its own, so both can be checked at
// the same time.
const PORT = Number((process.argv.find((a) => a.startsWith('--port=')) ?? '').slice('--port='.length)) || (ENGINE === 'webkit' ? 4331 : 4321);

function makeNewer() {
  fs.cpSync(DIST, NEWER, { recursive: true });
  const swap = (file, pattern, replacement) => {
    const at = path.join(NEWER, file);
    const text = fs.readFileSync(at, 'utf8');
    const next = text.replace(pattern, replacement);
    if (next === text) throw new Error(`nothing to change in ${file}`);
    fs.writeFileSync(at, next);
  };
  swap('index.html', /<title>[^<]*<\/title>/, `<title>${TITLE}</title>`);
  swap('sw.js', /(url:"index\.html",revision:")[^"]+/, '$1a-newer-one');
}

const until = async (what, look, ms) => {
  const deadline = Date.now() + ms;
  while (!(await look())) {
    if (Date.now() > deadline) throw new Error(`waited ${ms / 1000}s for ${what}`);
    await sleep(150);
  }
};
const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

/** Runs one visit against its own server, which starts on the older build. */
async function visit(browser, name, stage, port, run) {
  const sandbox = `update-${process.pid}-${port}`;
  execFileSync(process.execPath, [path.join(ROOT, 'e2e/sandbox.mjs'), `--name=${sandbox}`, `--stage=${stage}`], { cwd: ROOT });
  const file = path.join(STATE, `sandbox-${sandbox}.json`);
  const sb = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.rmSync(file);
  const server = spawn(process.execPath, [path.join(ROOT, 'e2e/serve.mjs'), '--dir', DIST, '--port', String(port)], { stdio: 'ignore' });
  const origin = `http://127.0.0.1:${port}`;
  const began = Date.now();
  try {
    await until('the server', () => fetch(origin).then((r) => r.ok, () => false), 8000);
    // Someone else's server on this port would be told to serve another build.
    expect(server.exitCode === null, `port ${port} is taken`);
    const deploy = () => fetch(`${origin}/__switch?dir=${encodeURIComponent(NEWER)}`);
    // Asks for the new worker the way the browser does on its own a while later.
    const lookForUpdate = (page) => page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())?.update()));
    const controlled = (page) => page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 });
    await run({ browser, sb, origin, deploy, lookForUpdate, controlled });
    console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)`);
    return true;
  } catch (error) {
    console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split('\n').slice(0, 3).join('\n      ')}`);
    return false;
  } finally {
    server.kill();
  }
}

(async () => {
  makeNewer();
  const browser = await launch();
  const results = await Promise.all([
    visit(browser, 'a newer build waits for the end of a sentence', 'played', PORT, async ({ sb, origin, deploy, lookForUpdate, controlled }) => {
      const prefs = { sound: false, openingSeen: { [sb.nextId]: true }, seenDone: {}, personaHint: 'b', installCoachDismissed: true, midnightSeen: {}, openedUnsent: {}, activeBoardId: null, callerMood: null };
      const { page } = await phone(browser, { session: sb.jeff.session, prefs, scale: 1 });
      await page.goto(`${origin}/`);
      await controlled(page);
      await page.locator('[data-position="20"]').click();
      const field = page.getByRole('dialog').getByLabel('The date');
      await field.fill('Night swim');
      await deploy();
      await lookForUpdate(page);
      for (let i = 0; i < 9; i += 1) {
        await field.press('End');
        await field.pressSequentially('.');
        await sleep(1000);
        expect((await page.title()) !== TITLE, `it loaded again after ${i + 1}s, over an open square`);
      }
      expect((await field.inputValue()) === 'Night swim.........', `the field reads "${await field.inputValue()}"`);
      await field.fill('Night swim');
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();
      await until('the newer build, with the card at rest', async () => (await page.title().catch(() => '')) === TITLE, 12000);
      await until('the idea on the card', async () => (await page.locator('[data-position="20"]').innerText().catch(() => '')).includes('Night swim'), 9000);
    }),
    visit(browser, 'a newer build waits for the end of the opening', 'given', PORT + 1, async ({ sb, origin, deploy, lookForUpdate, controlled }) => {
      const { page } = await phone(browser, { prefs: null, scale: 1, reducedMotion: 'reduce' });
      await page.goto(`${origin}/#j=${sb.code2027}&p=a`);
      await page.locator('.op-open:not([disabled])').waitFor({ timeout: 20000 });
      await controlled(page);
      await deploy();
      await lookForUpdate(page);
      await page.locator('.op-open').click();
      for (let i = 0; i < 40 && new URL(page.url()).pathname.startsWith('/opening'); i += 1) {
        expect((await page.title()) !== TITLE, 'it loaded again in the middle of the opening');
        const daub = page.locator('button[aria-label="Daub it"]:not([disabled])');
        if ((await daub.count()) > 0) {
          const box = await daub.boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await sleep(1500);
          await page.mouse.up();
        } else await page.locator('.op-go[aria-disabled="false"]').click({ timeout: 1000 }).catch(() => {});
        await sleep(400);
      }
      expect(new URL(page.url()).pathname === '/', `still at ${page.url()}`);
      // The gift page on the way out is a sheet too: whatever is open is closed first.
      await page.keyboard.press('Escape');
      await until('the newer build, once the show is over', async () => (await page.title().catch(() => '')) === TITLE, 15000);
      await page.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 9000 });
    }),
  ]);
  await browser.close();
  fs.rmSync(NEWER, { recursive: true, force: true });
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
