// Shared helpers for browser runs against the local Supabase stack.
const playwright = require('playwright');
const { chromium, devices } = playwright;
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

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
 * options.prefs is merged into the app's own remembered preferences.
 */
async function phone(browser, { session = null, prefs = null, scale = 2, viewport = PHONE.viewport, reducedMotion = 'no-preference', timezoneId = 'America/New_York', locale = 'en-US', serviceWorkers = 'allow' } = {}) {
  const context = await browser.newContext({ ...PHONE, viewport, deviceScaleFactor: scale, reducedMotion, timezoneId, locale, serviceWorkers });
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

module.exports = { chromium, launch, ENGINE, devices, serve, phone, readSeed, settle, sleep, ROOT, STATE, PHONE };
