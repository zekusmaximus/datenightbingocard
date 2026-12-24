// Shared helpers for browser runs against the local Supabase stack.
const playwright = require('playwright');
const { chromium, devices } = playwright;
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const STATE = path.join(__dirname, '.state');
const STORAGE_KEY = 'sb-127-auth-token';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Which browser a run uses: Chromium, or `--browser=webkit` for the engine every browser
 * on an iPhone is built on (once: `npx playwright install webkit`). It is Safari's engine
 * and not an iPhone: no keyboard, share sheet or vibration of its own.
 */
const ENGINE = (process.argv.find((a) => a.startsWith('--browser=')) ?? '--browser=chromium').slice('--browser='.length);
if (!['chromium', 'webkit'].includes(ENGINE)) throw new Error(`--browser is chromium or webkit, not ${ENGINE}`);
const launch = () => playwright[ENGINE].launch();

const DB_URL = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

/**
 * Takes a couple whose check is over off the local database again, with every card its two
 * phones are on. Reading the squares means looking at every row there is, so thousands of
 * old couples slow each later run down. The replication role is needed because kept cards
 * refuse to be deleted; it switches the cascades off as well, hence table by table. Without
 * psql they simply stay.
 */
async function clearAway({ jeff, ashley, others = [] }) {
  const users = [jeff, ashley, ...others].map((who) => who?.session?.user?.id).filter((id) => /^[0-9a-f-]{36}$/.test(id ?? ''));
  if (users.length === 0) return;
  const tables = ['photos', 'prizes', 'squares', 'board_members'].map((table) => `delete from public.${table} where board_id in (select id from over_with);`);
  const sql = `set local session_replication_role = replica;
    create temp table over_with on commit drop as select distinct board_id as id from public.board_members where user_id in ('${users.join("','")}');
    ${tables.join('\n')}
    delete from public.boards where id in (select id from over_with);`;
  await promisify(execFile)('psql', [DB_URL, '-q', '-1', '-v', 'ON_ERROR_STOP=1', '-c', sql]).catch(() => {});
}

function readSeed() {
  return JSON.parse(fs.readFileSync(path.join(STATE, 'seed.json'), 'utf8'));
}

/** Starts the production-like server for a built app. Resolves with { origin, stop }. */
async function serve({ dir = path.join(ROOT, 'dist'), port = 4173 } = {}) {
  const child = spawn(process.execPath, [path.join(__dirname, 'serve.mjs'), '--dir', dir, '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 20000);
    child.stdout.on('data', (d) => {
      if (String(d).includes('serving')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.on('exit', (code) => reject(new Error(`server exited ${code}`)));
  });
  return { origin: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

/**
 * A browser context that is already signed in as one of the seeded devices.
 * options.prefs is merged into the app's own remembered preferences. options.proxy is an
 * address everything the phone asks for goes through (for a line that breaks).
 */
async function phone(browser, { session = null, prefs = null, scale = 2, viewport = PHONE.viewport, reducedMotion = 'no-preference', timezoneId = 'America/New_York', locale = 'en-US', serviceWorkers = 'allow', proxy = null } = {}) {
  const line = proxy ? { proxy: { server: proxy } } : {};
  const context = await browser.newContext({ ...PHONE, viewport, deviceScaleFactor: scale, reducedMotion, timezoneId, locale, serviceWorkers, ...line });
  await context.addInitScript(
    ({ key, session, prefs }) => {
      try {
        if (session && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
        if (prefs && !localStorage.getItem('datebingo.prefs')) {
          localStorage.setItem('datebingo.prefs', JSON.stringify({ state: prefs, version: 1 }));
        }
      } catch (e) {}
    },
    { key: STORAGE_KEY, session, prefs },
  );
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 300)}`);
  });
  return { context, page, problems };
}

async function settle(page, ms = 600) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await sleep(ms);
}

/**
 * Cuts the phone off. If a request was on its way, a strip that says so comes in at the top
 * and pushes the page down: a tap at that very moment would land beside its button.
 */
async function goOffline(page) {
  await page.context().setOffline(true);
  await page.getByText('No connection').first().waitFor({ timeout: 2500 }).catch(() => {});
}

module.exports = { chromium, launch, ENGINE, devices, serve, phone, readSeed, settle, sleep, goOffline, clearAway, ROOT, STATE, PHONE };
