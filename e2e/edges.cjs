// The awkward moments, one by one, in a real browser against the local Supabase stack:
// two phones on the same square, no signal, a borrowed phone, a link opened by the wrong
// person, an app closed mid-save. Each check makes its own private couple, so they run
// side by side (four at a time) and in any order. The checks are in e2e/edges/, by topic.
//
//   node e2e/edges.cjs --origin=http://127.0.0.1:4199 [--browser=webkit]
//                      [--in=signal,gift] [--only='text|other text'] [--shots=/some/dir] [--at-once=4]
//
// The origin is a running app: `npm run dev`, or a build served by e2e/serve.mjs.
// Needs the local stack with the 2027 migration applied (e2e/rehearse-upgrade.sh).
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { launch, ENGINE, phone, sleep, goOffline, clearAway, STATE, ROOT } = require('./lib.cjs');

const get = (name, fallback) => {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const ORIGIN = get('origin', 'http://127.0.0.1:8080');
const ONLY = get('only', '').toLowerCase().split('|');
const IN = get('in', '').split(',').filter(Boolean);
const SHOTS = get('shots', path.join(STATE, 'edges'));
const AT_ONCE = Number(get('at-once', '4'));
const API = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
fs.mkdirSync(SHOTS, { recursive: true });

const checks = [];
let topic = '';
/** `stage` is how far the couple has got: see e2e/sandbox.mjs. */
const check = (name, stage, run) => checks.push({ topic, name, stage, run });

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

/** Looks until `look` returns something truthy. */
async function until(what, look, ms = 9000) {
  const deadline = Date.now() + ms;
  let last;
  for (;;) {
    last = await look();
    if (last) return last;
    if (Date.now() > deadline) throw new Error(`waited ${ms / 1000}s for ${what}`);
    await sleep(120);
  }
}

/** Everything one check needs: its couple, their phones, and a direct line to the server. */
function toolsFor(browser, sb, slug) {
  const contexts = [];
  const card = sb.nextId ?? sb.boardId;

  const prefs = (persona, extra) => ({
    sound: false,
    activeBoardId: null,
    openingSeen: {},
    seenDone: {},
    callerMood: null,
    personaHint: persona,
    installCoachDismissed: true,
    midnightSeen: {},
    openedUnsent: {},
    ...extra,
  });

  /** One of the two phones. Goes straight to the card unless `opening` is set. */
  const as = async (who, { opening = false, at = '/', wait = true, before, ...options } = {}) => {
    const device = await phone(browser, {
      session: sb[who].session,
      prefs: prefs(sb[who].persona, opening || !sb.nextId ? {} : { openingSeen: { [sb.nextId]: true } }),
      scale: 1,
      ...options,
    });
    contexts.push(device);
    if (before) await before(device.context);
    await device.page.goto(ORIGIN + at, { waitUntil: 'load' });
    if (wait && !opening && at === '/') await device.page.locator('[data-position="12"], [data-kept-position="12"]').first().waitFor({ timeout: 15000 });
    return device;
  };

  /** A browser that has never been here. */
  const stranger = async (at = '/', { before, ...options } = {}) => {
    const device = await phone(browser, { scale: 1, prefs: null, ...options });
    contexts.push(device);
    if (before) await before(device.context);
    await device.page.goto(ORIGIN + at, { waitUntil: 'load' });
    return device;
  };

  const rest = async (who, method, query, body) => {
    const response = await fetch(`${API}/rest/v1/${query}`, {
      method,
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${sb[who].session.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${query}: ${response.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const square = async (position, board = card) => (await rest('jeff', 'GET', `squares?board_id=eq.${board}&position=eq.${position}&select=*`))[0];
  const change = async (who, position, body) => {
    const { id } = await square(position);
    return (await rest(who, 'PATCH', `squares?id=eq.${id}`, body))[0];
  };
  const board = async (id = card) => (await rest('jeff', 'GET', `boards?id=eq.${id}&select=*`))[0];

  return {
    sb,
    as,
    stranger,
    rest,
    square,
    change,
    board,
    shot: (page, name) => page.screenshot({ path: path.join(SHOTS, `${slug}-${name}.png`) }),
    photograph: async () => {
      for (const [i, { page }] of contexts.entries()) {
        if (!page.isClosed()) await page.screenshot({ path: path.join(SHOTS, `FAILED-${slug}-${i + 1}.png`) }).catch(() => {});
      }
    },
    problems: () => contexts.flatMap((c) => c.problems),
    close: () =>
      Promise.all(
        contexts.map(async ({ context }) => {
          // A request a check has held back may still be out when the check is over.
          for (const held of [context, ...context.pages()]) await held.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
          await context.close().catch(() => {});
        }),
      ),
  };
}

// ------------------------------------------------------------------ things people do

const tile = (page, position) => page.locator(`[data-position="${position}"]`);
const sheet = (page) => page.getByRole('dialog');
const closeSheet = async (page) => {
  await sheet(page).getByRole('button', { name: 'Close' }).first().click();
  await sheet(page).waitFor({ state: 'detached', timeout: 5000 });
};

/** From an open idea to its form, through the menu that is always there. */
const editIdea = async (page, words) => {
  await sheet(page).getByRole('button', { name: 'More for this square' }).click();
  await page.getByRole('button', { name: /Edit the idea/ }).click();
  await page.getByLabel('The date').fill(words);
};

/** Press and hold, the way a thumb does. */
async function holdOn(page, locator, ms) {
  await locator.waitFor({ state: 'visible' });
  // The sheet is still sliding up: wait until the ring has stopped moving.
  let box = await locator.boundingBox();
  for (let i = 0; i < 30; i += 1) {
    await sleep(60);
    const next = await locator.boundingBox();
    if (next && box && Math.abs(next.y - box.y) < 0.5) break;
    box = next;
  }
  box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await sleep(ms);
  await page.mouse.up();
}
const daubRing = (page) => page.locator('.square-sheet button[data-phase]');

/** Taps through the opening. Stops where `until` says, or at the card. */
async function watchOpening(page, { stopAt = null } = {}) {
  await page.locator('.op-open:not([disabled])').click({ timeout: 15000 });
  for (let i = 0; i < 40; i += 1) {
    const now = await page
      .waitForFunction(
        () => {
          if (!location.pathname.startsWith('/opening')) return 'left';
          const ring = document.querySelector('button[aria-label="Daub it"]');
          if (ring && !ring.disabled) return 'daub';
          return document.querySelector('.op-go[aria-disabled="false"]') ? 'go' : false;
        },
        null,
        { timeout: 20000 },
      )
      .then((handle) => handle.jsonValue());
    if (now === 'left') return;
    const said = await page.locator('[aria-live="polite"][aria-atomic="true"]').first().textContent();
    if (stopAt && (await stopAt(now, said ?? ''))) return;
    if (now === 'daub') await holdOn(page, page.locator('button[aria-label="Daub it"]'), 1500);
    else await page.locator('.op-go').click();
    await sleep(150);
  }
  throw new Error('the opening never ended');
}

const SECRETS = ['Hot air balloon', 'restaurant from our first date', 'Night train'];

// ------------------------------------------------------------------ run

/** What the files in e2e/edges/ are handed. */
const kit = { check, expect, until, sleep, goOffline, tile, sheet, closeSheet, editIdea, holdOn, daubRing, watchOpening, SECRETS, ORIGIN, API, KEY, ROOT, ENGINE };
for (const file of fs.readdirSync(path.join(__dirname, 'edges')).filter((f) => f.endsWith('.cjs')).sort()) {
  topic = path.basename(file, '.cjs');
  require(path.join(__dirname, 'edges', file))(kit);
}

(async () => {
  const wanted = checks.filter((c) => ONLY.some((text) => c.name.toLowerCase().includes(text)) && (IN.length === 0 || IN.includes(c.topic)));
  const browser = await launch();
  const failed = [];
  const started = Date.now();
  let next = 0;

  const worker = async () => {
    while (next < wanted.length) {
      const index = next++;
      const { name, stage, run } = wanted[index];
      const slug = `${wanted[index].topic}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40).toLowerCase()}`;
      const sandbox = `edge-${process.pid}-${index}`;
      const began = Date.now();
      let t = null;
      try {
        await promisify(execFile)(process.execPath, [path.join(ROOT, 'e2e/sandbox.mjs'), `--name=${sandbox}`, `--stage=${stage}`], { cwd: ROOT });
        const file = path.join(STATE, `sandbox-${sandbox}.json`);
        t = toolsFor(browser, JSON.parse(fs.readFileSync(file, 'utf8')), slug);
        fs.rmSync(file);
        await run(t);
        // WebKit reports a request cut off by leaving the page as an "access control" error.
        const cutOff = (p) => ENGINE === 'webkit' && p.includes('due to access control checks');
        const crashes = t.problems().filter((p) => p.startsWith('pageerror') && !cutOff(p));
        expect(crashes.length === 0, crashes.join('; '));
        console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)`);
      } catch (error) {
        await t?.photograph();
        failed.push(name);
        console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split('\n').slice(0, 4).join('\n      ')}`);
      } finally {
        await t?.close();
        if (t) await clearAway(t.sb);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, wanted.length) }, worker));
  await browser.close();
  console.log(`\n${ENGINE}: ${wanted.length - failed.length} of ${wanted.length} passed in ${((Date.now() - started) / 1000).toFixed(0)}s${failed.length ? `. Screenshots of the others: ${SHOTS}` : ''}`);
  process.exit(failed.length > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
