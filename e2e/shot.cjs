// Opens the app as one of a sandbox's two phones and saves a screenshot.
//
//   node e2e/shot.cjs --sandbox=mine --as=ashley --url=http://127.0.0.1:5173/ --out=/tmp/x.png
//
// Options
//   --sandbox=<name>   which e2e/.state/sandbox-<name>.json to use (see e2e/sandbox.mjs)
//   --as=jeff|ashley|nobody   whose phone (nobody: no session at all)
//   --url=<url>        page to open (your own dev server)
//   --out=<file.png>   where to save
//   --opening=seen|unseen   whether this phone has already watched the 2027 opening (default seen)
//   --wait=<ms>        extra settle time before the shot (default 700)
//   --click=<selector> click something first (repeatable, in order; text=... works)
//   --full             capture the whole page, not just the first screen
//   --reduced          ask for reduced motion
//   --width= --height= viewport (default 390x844)
//   --scale=1|2        device scale factor (default 1: enough for checking your own work)
//   --browser=webkit   Safari's engine instead of Chromium
const path = require('node:path');
const fs = require('node:fs');
const { launch, phone, settle, sleep, STATE } = require('./lib.cjs');

const args = process.argv.slice(2);
const get = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const all = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
const has = (name) => args.includes(`--${name}`);

(async () => {
  const sandbox = JSON.parse(fs.readFileSync(path.join(STATE, `sandbox-${get('sandbox', 'default')}.json`), 'utf8'));
  const who = get('as', 'ashley');
  const person = who === 'nobody' ? null : sandbox[who];
  const seen = get('opening', 'seen') === 'seen';
  const browser = await launch();
  try {
    const { page, problems } = await phone(browser, {
      session: person?.session ?? null,
      prefs: person
        ? { sound: false, activeBoardId: null, openingSeen: seen && sandbox.nextId ? { [sandbox.nextId]: true } : {}, seenDone: {}, callerMood: null, personaHint: person.persona, installCoachDismissed: true, midnightSeen: {} }
        : null,
      scale: Number(get('scale', '1')),
      viewport: { width: Number(get('width', '390')), height: Number(get('height', '844')) },
      reducedMotion: has('reduced') ? 'reduce' : 'no-preference',
    });
    await page.goto(get('url', 'http://127.0.0.1:5173/'), { waitUntil: 'load' });
    await settle(page, Number(get('wait', '700')));
    for (const selector of all('click')) {
      await page.locator(selector).first().click();
      await settle(page, 500);
    }
    const out = get('out', path.join(STATE, 'shot.png'));
    await page.screenshot({ path: out, fullPage: has('full') });
    console.log(JSON.stringify({ out, url: page.url(), title: await page.title(), problems }));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
