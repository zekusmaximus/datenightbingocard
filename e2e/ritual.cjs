// Rehearses the whole yearly ritual in a real browser, on two phones, against the local
// Supabase stack:
//
//   one phone makes next year's card as a surprise, writes on it and gives it;
//   a brand-new phone opens the invitation, watches the opening and makes the first daub;
//   the two phones then play: a daub and a scratched seal travel live, an edit made
//   without a connection is sent later, a phone that lost its sign-in finds its way back,
//   an old phone from last year picks the new card up by itself, and midnight arrives.
//
//   node e2e/ritual.cjs --origin=http://127.0.0.1:8080 [--shots=/some/dir] [--keep-open]
//
// The origin is a running app: `npm run dev`, or a build served by e2e/serve.mjs.
// Needs the local stack with the 2027 migration applied (e2e/rehearse-upgrade.sh).
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, ENGINE, phone, sleep, goOffline, clearAway, STATE, ROOT } = require('./lib.cjs');

const args = process.argv.slice(2);
const get = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const ORIGIN = get('origin', 'http://127.0.0.1:8080');
const SHOTS = get('shots', path.join(STATE, 'ritual'));
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
let shotCount = 0;

async function shot(page, name) {
  const file = path.join(SHOTS, `${String(++shotCount).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file }).catch(() => {});
  return file;
}

async function step(name, page, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log(`ok    ${name} (${Date.now() - started}ms)`);
  } catch (error) {
    const file = page ? await shot(page, `FAILED-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`) : null;
    results.push({ name, ok: false, error: String(error && error.message ? error.message : error).split('\n')[0], shot: file });
    console.log(`FAIL  ${name}\n      ${String(error && error.message ? error.message : error).split('\n').slice(0, 3).join('\n      ')}${file ? `\n      screenshot: ${file}` : ''}`);
    throw error;
  }
}

/** Press and hold an element for a while, the way a thumb does. */
async function hold(page, locator, ms) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('nothing to hold');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await sleep(ms);
  await page.mouse.up();
}

/** A phone nobody has seen before: a new anonymous sign-in, with its own Supabase client. */
async function freshSignIn(url) {
  const { createClient } = require('@supabase/supabase-js');
  const memory = new Map();
  const client = createClient(url, process.env.SUPABASE_ANON_KEY || 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH', {
    auth: { persistSession: true, autoRefreshToken: false, storage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) } },
  });
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return { client, session: data.session };
}

const prefsFor = (persona, extra = {}) => ({
  sound: false,
  activeBoardId: null,
  openingSeen: {},
  seenDone: {},
  callerMood: null,
  personaHint: persona,
  installCoachDismissed: true,
  midnightSeen: {},
  ...extra,
});

(async () => {
  // A private couple with a lived-in 2026 card and nothing else.
  const name = `ritual-${process.pid}`;
  execFileSync(process.execPath, [path.join(ROOT, 'e2e', 'sandbox.mjs'), `--name=${name}`, '--stage=2026'], { cwd: ROOT, stdio: 'pipe' });
  const sandbox = JSON.parse(fs.readFileSync(path.join(STATE, `sandbox-${name}.json`), 'utf8'));

  const browser = await launch();
  const problems = [];
  const track = (who, list) => problems.push({ who, list });

  // ------------------------------------------------------------------ the giver's phone
  const jeff = await phone(browser, { session: sandbox.jeff.session, prefs: prefsFor('b'), scale: 1 });
  track('jeff', jeff.problems);
  const jp = jeff.page;
  let invitation = '';

  try {
    await step("the giver's phone opens on last year's card, which says nothing of a new one before the year has begun", jp, async () => {
      await jp.goto(`${ORIGIN}/?clock=2026-12-28T20:15:00`, { waitUntil: 'load' });
      await jp.locator('[data-kept-position="1"]').waitFor({ timeout: 15000 });
      await sleep(800);
      if (/2027/.test(await jp.locator('body').innerText())) throw new Error('the card already speaks of 2027');
      await shot(jp, 'giver-2026-home');
    });

    await step('making the 2027 card from the menu, as a gift, carries the open ideas over', jp, async () => {
      await jp.getByRole('button', { name: 'More' }).click();
      await shot(jp, 'giver-menu');
      await jp.getByRole('link', { name: /Make the 2027 card/ }).click();
      await jp.getByRole('heading', { name: /Which ideas still sound good/ }).waitFor();
      await shot(jp, 'deal');
      await jp.getByRole('button', { name: 'Make the card' }).click();
      await jp.getByText(/Only this phone can see this card/).waitFor({ timeout: 15000 });
      // The middle square is the free space; ideas came along.
      await jp.locator('[data-position="12"]').waitFor();
      const written = await jp.locator('[data-position][data-state="idea"]').count();
      if (written < 15) throw new Error(`only ${written} ideas came along`);
      await shot(jp, 'prepared-card');
    });

    await step('a blank square takes a new idea, sealed as a surprise', jp, async () => {
      const blank = jp.locator('[data-position][data-state="blank"]').first();
      await blank.click();
      await jp.getByLabel('The date').fill('Lighthouse walk at dusk');
      await jp.getByLabel('A hint').fill('Wear the warm coat');
      await jp.getByRole('switch').click();
      await shot(jp, 'idea-form');
      // Nothing to press: the words are saved as they are written. Close the sheet.
      await sleep(900);
      await jp.getByRole('button', { name: 'Close' }).first().click();
      await jp.locator('[data-position]', { hasText: 'Lighthouse walk' }).first().waitFor({ timeout: 8000 });
    });

    await step("the giver's other browser can bring the unfinished card over; the other person's phone is shown nothing", null, async () => {
      // Safari and a Home Screen app are separate phones to the web: a new sign-in,
      // on last year's card through its code, that has not said whose it is.
      const other = await freshSignIn(sandbox.url);
      const { error: joinError } = await other.client.rpc('join_board_by_code', { p_couple_code: sandbox.code2026, p_all_years: true });
      if (joinError) throw joinError;
      const second = await phone(browser, { session: other.session, prefs: prefsFor(null), scale: 1 });
      track("giver's other browser", second.problems);
      const sp = second.page;
      await sp.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await sp.locator('[data-kept-position="1"]').waitFor({ timeout: 15000 });
      // Before it says whose phone it is, last year's card and nothing else.
      if (/2027/.test(await sp.locator('body').innerText())) throw new Error('an unknown phone was told about 2027');
      const whose = sp.getByRole('dialog').getByRole('button', { name: 'Jeff' });
      await whose.waitFor({ timeout: 8000 });
      await whose.click();
      await sp.getByText('You started the 2027 card somewhere else.').waitFor({ timeout: 8000 });
      await shot(sp, 'bring-it-over');
      await sp.getByRole('button', { name: 'Bring it to this phone' }).click();
      await sp.getByText(/Only this phone can see this card/).waitFor({ timeout: 15000 });
      await sp.locator('[data-position]', { hasText: 'Lighthouse walk' }).first().waitFor({ timeout: 8000 });
      if (await sp.locator('button.op-open').count()) throw new Error("the opening played on the giver's own phone");
      await second.context.close();

      // The other person's phone, on the new app, before the card is given.
      const partner = await phone(browser, { session: sandbox.ashley.session, prefs: prefsFor('a'), scale: 1 });
      track("other person's phone", partner.problems);
      await partner.page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await partner.page.locator('[data-kept-position="1"]').waitFor({ timeout: 15000 });
      await sleep(1500);
      const seen = await partner.page.locator('body').innerText();
      if (/2027|somewhere else|Bring it/.test(seen)) throw new Error('the surprise shows on the other phone');
      await shot(partner.page, 'other-phone-before-giving');
      await partner.context.close();
    });

    await step('the giver writes a line, checks the list and gives the card', jp, async () => {
      await jp.goto(`${ORIGIN}/give`, { waitUntil: 'load' });
      await jp.getByRole('heading', { name: 'Before you give it' }).waitFor();
      const line = jp.locator('textarea').first();
      await line.fill('Here is to another year of these.');
      await jp.getByText('Your line: written').waitFor({ timeout: 8000 });
      await shot(jp, 'give');
      await jp.getByRole('button', { name: 'Give it' }).click();
      // The question takes no answer in its first second: a double tap gives nothing away.
      await sleep(1300);
      await shot(jp, 'give-question');
      await jp.getByRole('dialog').getByRole('button', { name: 'Give it' }).click();
      await jp.getByText('Admit two').waitFor({ timeout: 15000 });
      await shot(jp, 'invitation');
    });

    await step('the invitation carries a link for the other phone', jp, async () => {
      const code = execFileSync('psql', [process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-At', '-c',
        `select couple_code from public.boards where previous_board_id = '${sandbox.boardId}'`], { encoding: 'utf8' }).trim();
      if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/.test(code)) throw new Error('no code for the new card');
      const shown = (await jp.locator('body').innerText()).replace(/\s+/g, ' ');
      for (const group of code.split('-')) if (!shown.includes(group)) throw new Error('the ticket does not show the code');
      invitation = `${ORIGIN}/#j=${code}&p=a`;
    });

    // -------------------------------------------------------------- the other phone, brand new
    const ashley = await phone(browser, { scale: 1 });
    track('ashley', ashley.problems);
    const ap = ashley.page;

    await step('a brand-new phone opens the invitation and gets the opening', ap, async () => {
      await ap.goto(invitation, { waitUntil: 'load' });
      await ap.locator('button.op-open').waitFor({ timeout: 20000 });
      if (new URL(ap.url()).hash.includes('j=')) throw new Error('the code is still in the address bar');
      await ap.waitForFunction(() => { const b = document.querySelector('button.op-open'); return b && !b.disabled; }, null, { timeout: 15000 });
      await sleep(1200);
      await shot(ap, 'opening-cover');
      const text = await ap.locator('body').innerText();
      if (!/Ashley/.test(text) || !/Jeff/.test(text)) throw new Error('the cover does not name them');
    });

    await step('the opening plays through to the first daub, made by holding the middle square', ap, async () => {
      await ap.locator('button.op-open').click();
      const look = () =>
        ap.evaluate(() => {
          const holdButton = document.querySelector('button[aria-label="Daub it"]');
          return {
            hold: holdButton ? !holdButton.disabled : false,
            ready: document.querySelector('button.op-go')?.getAttribute('aria-disabled') === 'false',
            path: location.pathname,
            text: document.body.innerText,
          };
        });
      // The show ends by going to the card; a look taken during that move is simply retried.
      const probe = async () => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await look();
          } catch (error) {
            if (attempt > 20) throw error;
            await sleep(150);
          }
        }
      };
      let sawLine = false;
      let sawYear = false;
      let daubed = false;
      let sawFirst = false;
      for (let beat = 0; beat < 60; beat++) {
        const began = Date.now();
        let state = await probe();
        while (state.path.startsWith('/opening') && !state.ready && !(state.hold && !daubed)) {
          if (Date.now() - began > 25000) throw new Error(`a beat never settled (beat ${beat})`);
          await sleep(80);
          state = await probe();
        }
        if (/another year of these/.test(state.text)) sawLine = true;
        if (/It starts here|Happy New Year/.test(state.text)) sawYear = true;
        if (/That’s the first one/.test(state.text)) sawFirst = true;
        if (!state.path.startsWith('/opening')) break;
        if (state.hold && !daubed) {
          await sleep(600);
          await shot(ap, 'opening-hold-prompt');
          await hold(ap, ap.locator('button[aria-label="Daub it"]'), 1700);
          daubed = true;
          await sleep(400);
          await shot(ap, 'opening-first-daub');
          continue;
        }
        if (beat === 1 || beat === 3 || beat === 8) await shot(ap, `opening-beat-${beat}`);
        // A tap anywhere moves on.
        await ap.mouse.click(195, 700);
        await sleep(300);
      }
      if (!sawLine) throw new Error("the giver's line never appeared");
      if (!sawYear) throw new Error('the new year never appeared');
      if (!daubed) throw new Error('the hold never came');
      if (!sawFirst) throw new Error('"That’s the first one." never appeared');
      await ap.waitForURL((u) => u.pathname === '/', { timeout: 15000 });
      await ap.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 10000 });
      await sleep(600);
      await shot(ap, 'card-after-opening');
    });

    await step('the opening is recorded: it was opened, and the free space is daubed on both phones', jp, async () => {
      const row = execFileSync('psql', [process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', '-At', '-c',
        `select (b.opened_at is not null)::text || ',' || (select status from public.squares s where s.board_id = b.id and s.position = 12) from public.boards b where b.previous_board_id = '${sandbox.boardId}'`], { encoding: 'utf8' }).trim();
      if (row !== 'true,completed') throw new Error(`database says ${row}`);
      await jp.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await jp.locator('[data-position="12"]').waitFor({ timeout: 10000 });
      await jp.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 10000 });
    });

    // ------------------------------------------------------------------ playing the card
    const DB = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
    const sql = (q) => execFileSync('psql', [DB, '-At', '-c', q], { encoding: 'utf8' }).trim();
    const newBoardId = sql(`select id from public.boards where previous_board_id = '${sandbox.boardId}'`);
    const closeSheet = async (page) => {
      await page.getByRole('button', { name: 'Close' }).first().click();
      await sleep(450);
    };
    const daubByHolding = async (page, position) => {
      await page.locator(`[data-position="${position}"]`).click();
      const ring = page.locator('button[data-phase]').first();
      await ring.waitFor({ timeout: 8000 });
      await sleep(350);
      await hold(page, ring, 1000);
      await page.locator(`[data-position="${position}"][data-state="done"]`).waitFor({ timeout: 8000 });
    };

    // A line through the free space whose other four squares are plain ideas on this phone.
    let line = [];
    await step('there is a line through the middle that can be played', ap, async () => {
      const states = await ap.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-position]')].map((el) => [el.getAttribute('data-position'), el.getAttribute('data-state')])));
      const lines = [[10, 11, 13, 14], [2, 7, 17, 22], [0, 6, 18, 24], [4, 8, 16, 20]];
      line = lines.find((l) => l.every((p) => states[String(p)] === 'idea')) || [];
      if (line.length !== 4) throw new Error(`no playable line through the middle: ${JSON.stringify(states)}`);
    });

    await step('a date daubed on one phone shows on the other within a few seconds', jp, async () => {
      await daubByHolding(ap, line[0]);
      await shot(ap, 'daubed-sheet');
      await jp.locator(`[data-position="${line[0]}"][data-state="done"]`).waitFor({ timeout: 8000 });
      await closeSheet(ap);
    });

    await step("a sealed square shows the other phone foil and a hint, and not the idea, until it is opened", ap, async () => {
      const sealed = ap.locator('[data-position][data-state="sealed"]').first();
      await sealed.waitFor({ timeout: 8000 });
      // On the card itself the words are not in the page at all.
      if (/Lighthouse/.test(await ap.content())) throw new Error('the sealed idea is in the page on the card');
      await sealed.click();
      await ap.getByText('Wear the warm coat').first().waitFor({ timeout: 8000 });
      await sleep(500);
      // On its sheet they lie under the foil: covered, unselectable and hidden from screen readers.
      const state = await ap.evaluate(() => {
        const el = [...document.querySelectorAll('p')].find((p) => /Lighthouse/.test(p.textContent || ''));
        if (!el) return 'absent';
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const hidden = Boolean(el.closest('[aria-hidden="true"]'));
        const style = getComputedStyle(el);
        // Safari goes by the prefixed name, and answers for the other one as if nothing were set.
        const selectable = ![style.userSelect, style.webkitUserSelect].includes('none');
        return hidden && !selectable && top && top.tagName === 'CANVAS' ? 'under foil' : `exposed (hidden=${hidden}, selectable=${selectable}, top=${top && top.tagName})`;
      });
      if (state !== 'under foil' && state !== 'absent') throw new Error(`the sealed idea is ${state}`);
      await shot(ap, 'sealed-sheet');
      await ap.getByRole('button', { name: /Show it without scratching/ }).click();
      const confirm = ap.getByRole('button', { name: /^(Show it|Open it|Yes)/ });
      await sleep(1100);
      if (await confirm.count()) await confirm.last().click();
      await ap.getByText('Lighthouse walk at dusk').first().waitFor({ timeout: 8000 });
      await shot(ap, 'unsealed');
      await closeSheet(ap);
      // The one who sealed it is told.
      await jp.getByText(/scratched one open/).first().waitFor({ timeout: 10000 });
    });

    await step('words written without a connection are kept and sent when it returns', ap, async () => {
      await goOffline(ap);
      await ap.locator(`[data-position="${line[0]}"]`).click();
      const field = ap.getByLabel(/Ashley.s line/).first();
      await field.waitFor({ timeout: 8000 });
      await field.fill('We should do this every month.');
      await field.blur();
      await ap.getByText(/1 change is waiting to be sent/).waitFor({ timeout: 10000 });
      await shot(ap, 'offline-waiting');
      const before = sql(`select coalesce(line_a, '') from public.squares where board_id = '${newBoardId}' and position = ${line[0]}`);
      if (before !== '') throw new Error('the line reached the server while offline');
      await ashley.context.setOffline(false);
      await ap.evaluate(() => window.dispatchEvent(new Event('online')));
      await ap.waitForFunction(() => !/waiting to be sent/.test(document.body.innerText), null, { timeout: 15000 });
      let after = '';
      for (let i = 0; i < 20 && after === ''; i++) {
        await sleep(300);
        after = sql(`select coalesce(line_a, '') from public.squares where board_id = '${newBoardId}' and position = ${line[0]}`);
      }
      if (after !== 'We should do this every month.') throw new Error(`the server has "${after}"`);
      await closeSheet(ap);
    });

    await step('finishing the line calls Bingo on both phones', jp, async () => {
      await daubByHolding(ap, line[1]);
      await closeSheet(ap);
      await daubByHolding(ap, line[2]);
      await closeSheet(ap);
      await jp.locator(`[data-position="${line[2]}"][data-state="done"]`).waitFor({ timeout: 8000 });
      await daubByHolding(jp, line[3]);
      await jp.getByText(/Bingo/).first().waitFor({ timeout: 6000 });
      await sleep(500);
      await shot(jp, 'bingo-giver');
      // The other phone gets the call too, and is told who made it.
      await ap.getByText(/Jeff daubed it/).first().waitFor({ timeout: 8000 });
      await shot(ap, 'bingo-other');
      await sleep(3200);
    });

    await step('a phone that lost its sign-in finds its way back to the card by itself', ap, async () => {
      await ap.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await ap.locator('[data-position="12"]').waitFor({ timeout: 10000 });
      const cookies = await ashley.context.cookies(ORIGIN + '/api/session');
      if (!cookies.some((c) => c.name === 'datebingo_card' && c.httpOnly)) throw new Error('no remembering cookie was set');
      await ap.evaluate(() => localStorage.clear());
      await ap.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await ap.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 15000 });
      if (await ap.locator('button.op-open').count()) throw new Error('the opening played again');
      await shot(ap, 'recovered');
    });

    await step("last year's phone, still on the 2026 card only, picks the new card up and skips the opening", null, async () => {
      const old = await phone(browser, { session: sandbox.ashley.session, prefs: prefsFor('a'), scale: 1 });
      track('old phone', old.problems);
      await old.page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await old.page.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 15000 });
      if (await old.page.locator('button.op-open').count()) throw new Error('the opening played on a second phone');
      await shot(old.page, 'old-phone');
      await old.context.close();
    });

    await step('midnight arrives while the card is open', jp, async () => {
      await jp.goto(`${ORIGIN}/?clock=2026-12-31T23:59:54`, { waitUntil: 'load' });
      await jp.locator('[data-position="12"]').waitFor({ timeout: 10000 });
      await jp.getByText(/Happy New Year/).first().waitFor({ timeout: 15000 });
      await sleep(900);
      await shot(jp, 'midnight');
      await jp.goto(`${ORIGIN}/?clock=real`, { waitUntil: 'load' });
    });

    await step('a phone stranded on a blank stray card is pointed at the real one', null, async () => {
      // The 2026 app made a fresh, empty card whenever a phone lost its sign-in.
      const { client, session: straySession } = await freshSignIn(sandbox.url);
      const { data: strayId, error: createError } = await client.rpc('create_board_with_squares', { p_person_a: 'Ashley', p_person_b: 'Jeff', p_board_title: '2026 Date Bingo' });
      if (createError) throw createError;
      sql(`update public.boards set year = 2026 where id = '${strayId}'`);
      const stray = await phone(browser, { session: straySession, prefs: prefsFor(null), scale: 1 });
      track('stranded phone', stray.problems);
      const sp = stray.page;
      await sp.goto(`${ORIGIN}/`, { waitUntil: 'load' });
      await sp.getByText('This card is blank.').waitFor({ timeout: 15000 });
      // A phone that has never said whose it is gets asked first.
      const whose = sp.getByRole('dialog').getByRole('button', { name: 'Jeff' });
      await whose.waitFor({ timeout: 6000 }).then(() => whose.click()).catch(() => {});
      await sleep(600);
      await shot(sp, 'blank-stray-card');
      const realCode = sql(`select couple_code from public.boards where id = '${newBoardId}'`);
      await sp.getByLabel(/Couple code/).fill(realCode);
      await sp.getByRole('button', { name: 'Join the card' }).click();
      // Their real card wins: the phone lands on the couple's 2027 card.
      await sp.locator('[data-position="12"][data-state="free-done"]').waitFor({ timeout: 15000 });
      await sp.locator('[data-position]', { hasText: 'Lighthouse walk' }).first().waitFor({ timeout: 8000 });
      await shot(sp, 'stray-joined-real');
      await stray.context.close();
    });

    console.log(JSON.stringify({ ok: results.every((r) => r.ok), steps: results.length }, null, 0));
  } catch (error) {
    process.exitCode = 1;
  } finally {
    // Going offline on purpose makes the browser log its failed requests; that is the test working.
    // (WebKit held offline has only this one sentence for it.)
    const expected = /ERR_INTERNET_DISCONNECTED|WebKit encountered an internal error/;
    const noisy = problems
      .map((p) => ({ who: p.who, list: p.list.filter((line) => !expected.test(line)) }))
      .filter((p) => p.list.length)
      .map((p) => `${p.who}: ${p.list.slice(0, 5).join(' | ')}`);
    if (noisy.length) {
      console.log('console problems:\n  ' + noisy.join('\n  '));
      process.exitCode = 1;
    }
    if (!args.includes('--keep-open')) {
      await browser.close();
      await clearAway(sandbox);
      fs.rmSync(path.join(STATE, `sandbox-${name}.json`));
    }
  }
})();
