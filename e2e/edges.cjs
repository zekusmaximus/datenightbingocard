// The awkward moments, one by one, in a real browser against the local Supabase stack:
// two phones on the same square, no signal, a borrowed phone, a link opened by the wrong
// person, an app closed mid-save. Each check makes its own private couple, so they run
// side by side (four at a time) and in any order. The whole set takes about a minute.
//
//   node e2e/edges.cjs --origin=http://127.0.0.1:4199 [--only=text] [--shots=/some/dir]
//
// The origin is a running app: `npm run dev`, or a build served by e2e/serve.mjs.
// Needs the local stack with the 2027 migration applied (e2e/rehearse-upgrade.sh).
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { chromium, phone, sleep, STATE, ROOT } = require('./lib.cjs');

const get = (name, fallback) => {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const ORIGIN = get('origin', 'http://127.0.0.1:8080');
const ONLY = get('only', '').toLowerCase();
const SHOTS = get('shots', path.join(STATE, 'edges'));
const AT_ONCE = Number(get('at-once', '4'));
const API = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
fs.mkdirSync(SHOTS, { recursive: true });

const checks = [];
/** `stage` is how far the couple has got: see e2e/sandbox.mjs. */
const check = (name, stage, run) => checks.push({ name, stage, run });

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
  const as = async (who, { opening = false, at = '/', wait = true, ...options } = {}) => {
    const device = await phone(browser, {
      session: sb[who].session,
      prefs: prefs(sb[who].persona, opening || !sb.nextId ? {} : { openingSeen: { [sb.nextId]: true } }),
      scale: 1,
      ...options,
    });
    contexts.push(device);
    await device.page.goto(ORIGIN + at, { waitUntil: 'load' });
    if (wait && !opening && at === '/') await device.page.locator('[data-position="12"]').waitFor({ timeout: 15000 });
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
    close: () => Promise.all(contexts.map((c) => c.context.close().catch(() => {}))),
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

// ------------------------------------------------------------------ surprises

check('what is being written shows only as "Jeff is writing" until the form is left', 'played', async (t) => {
  const jeff = await t.as('jeff');
  const ashley = await t.as('ashley');
  await tile(jeff.page, 20).click();
  await sheet(jeff.page).getByLabel('The date').fill('Lantern festival');
  await until("Ashley's card to say that Jeff is writing", async () => /Jeff is writing/.test(await tile(ashley.page, 20).innerText()));
  await sleep(900);
  expect((await t.square(20)).title === null, 'the words reached the server while they were being written');
  expect(!(await ashley.page.evaluate(() => document.body.innerText + JSON.stringify(localStorage))).includes('Lantern'), "the words are on Ashley's phone");
  await sheet(jeff.page).getByRole('switch').click();
  await closeSheet(jeff.page);
  await until('foil on her square', async () => (await tile(ashley.page, 20).getAttribute('data-state')) === 'sealed');
  const row = await t.square(20);
  expect(row.title === 'Lantern festival' && row.is_surprise && row.author === 'b', `saved as ${JSON.stringify(row)}`);
});

check('a square left without a word is free again', 'played', async (t) => {
  const jeff = await t.as('jeff');
  const ashley = await t.as('ashley');
  await tile(jeff.page, 20).click();
  await sheet(jeff.page).getByLabel('The date').fill('Something');
  await until('"Jeff is writing"', async () => /Jeff is writing/.test(await tile(ashley.page, 20).innerText()));
  await sheet(jeff.page).getByLabel('The date').fill('');
  await closeSheet(jeff.page);
  await until('the square to be offered again', async () => /Add an/.test(await tile(ashley.page, 20).innerText()));
  const row = await t.square(20);
  expect(row.status === 'empty' && row.title === null && row.author === null, `left as ${JSON.stringify(row)}`);
});

check('undoing the daub on your own sealed square puts the foil back', 'played', async (t) => {
  const jeff = await t.as('jeff');
  await tile(jeff.page, 3).click();
  await holdOn(jeff.page, daubRing(jeff.page), 900);
  await until('the daub to be saved', async () => (await t.square(3)).status === 'completed');
  await jeff.page.getByRole('button', { name: 'Undo' }).click();
  const row = await until('the undo to be saved', async () => {
    const now = await t.square(3);
    return now.status === 'filled' && now;
  });
  expect(row.is_surprise && row.revealed_at === null, 'the seal stayed broken');
});

// ------------------------------------------------------------------ whose phone, whose gift

check('a borrowed phone keeps the surprises sealed until it is given back', 'given', async (t) => {
  const { page } = await t.as('jeff', { at: '/give', reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Play it on this phone' }).click();
  await page.getByRole('button', { name: 'Not Ashley?' }).waitFor();
  await watchOpening(page);
  await page.getByText('Ashley is holding this phone').waitFor();
  expect((await t.board()).opened_at !== null, 'the gift is not marked as opened');
  for (const position of [3, 16, 22]) expect((await tile(page, position).getAttribute('data-state')) === 'sealed', `square ${position} is readable`);
  const text = await page.locator('body').innerText();
  expect(!SECRETS.some((secret) => text.includes(secret)), 'a surprise can be read on the borrowed phone');
  await t.shot(page, 'borrowed');
  await page.getByRole('button', { name: 'Give it back' }).click();
  await until('his own words to be back', async () => (await tile(page, 3).innerText()).includes('Hot air balloon'));
});

check('the giver trying their own link gets out without opening the gift', 'given', async (t) => {
  const link = `/#j=${t.sb.code2027}&p=a`;
  const tester = await t.stranger(link);
  await tester.page.getByRole('button', { name: 'Not Ashley?' }).click({ timeout: 20000 });
  await tester.page.getByText("This phone is Jeff's now.").waitFor();
  await tile(tester.page, 12).waitFor();
  expect((await t.board()).opened_at === null, 'the gift was opened');
  const ashley = await t.as('ashley', { opening: true });
  await ashley.page.locator('.op-open').waitFor({ timeout: 15000 });
});

check('"Skip" on the cover leaves the gift unopened, and it can still be watched', 'given', async (t) => {
  const { page } = await t.as('ashley', { opening: true, reducedMotion: 'reduce' });
  await page.locator('.op-open').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Skip' }).click();
  await tile(page, 12).waitFor();
  await sleep(700);
  expect((await t.board()).opened_at === null, 'the gift was opened');
  await page.goto(`${ORIGIN}/settings`);
  await page.getByRole('link', { name: 'Watch it', exact: true }).click();
  await watchOpening(page);
  await until('the gift to be opened', async () => (await t.board()).opened_at !== null);
  expect((await t.square(12)).status === 'completed', 'the first daub was not saved');
});

check('a reload after the first daub goes to the card, not back to the cover', 'given', async (t) => {
  const { page } = await t.as('ashley', { opening: true, reducedMotion: 'reduce' });
  await watchOpening(page, { stopAt: (now) => now === 'daub' });
  await holdOn(page, page.locator('button[aria-label="Daub it"]'), 1500);
  await until('the gift to be opened', async () => (await t.board()).opened_at !== null);
  await page.reload();
  await tile(page, 12).waitFor({ timeout: 15000 });
  expect(new URL(page.url()).pathname === '/', `at ${page.url()}`);
});

check("a long line from the giver stays on the card's back at any height", 'prepared', async (t) => {
  const words = 'Here is to the burnt fondue, the cold greenhouse, and every square we never got to. I would do all of it again with you, and I cannot wait to see which ones we cross off next. ';
  const lines = [
    ['400 characters', words.repeat(3).slice(0, 400).trim()],
    ['a short poem', 'More of these.\n\nWith you.\n\nAll of them.\n\nEven the ones we burn.\n\nEven the cold ones.\n\nEspecially those.'],
  ];
  await Promise.all(
    [
      // An ordinary iPhone in Safari, where an invitation link opens; and a small one.
      [390, 664],
      [375, 553],
    ].map(async ([width, height]) => {
      const { page } = await t.as('jeff', { at: '/give', reducedMotion: 'reduce', viewport: { width, height } });
      for (const [what, line] of lines) {
        await page.getByLabel('Your line').fill(line);
        await page.getByLabel('Your line').blur();
        await page.getByRole('link', { name: 'Rehearse the opening' }).click();
        await watchOpening(page, { stopAt: () => page.evaluate(() => document.querySelector('.op-flipper')?.classList.contains('is-turned')) });
        await until('the card to be turned over', () => page.evaluate(() => document.querySelector('.op-flipper')?.classList.contains('is-turned')));
        await sleep(700);
        const m = await page.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          const [text, sign, face] = ['.op-dedication', '.op-signature', '.op-back'].map(box);
          return { over: Math.max(face.top - text.top, sign.bottom - face.bottom), size: getComputedStyle(document.querySelector('.op-dedication')).fontSize };
        });
        expect(m.over <= 0, `${what} at ${width}x${height} runs ${Math.round(m.over)}px over the edge at ${m.size}`);
        expect(parseFloat(m.size) >= 15, `${what} at ${width}x${height} is set at ${m.size}`);
        await t.shot(page, `${width}-${what.replace(/ /g, '-')}`);
        await page.getByRole('button', { name: 'Skip' }).click();
        await page.getByLabel('Your line').waitFor();
      }
    }),
  );
});

// ------------------------------------------------------------------ no signal, bad signal, two phones

check('words written without signal give way to newer ones, and are not lost', 'played', async (t) => {
  const { page, context } = await t.as('jeff');
  const edit = async (position, words) => {
    await tile(page, position).click();
    await editIdea(page, words);
    await closeSheet(page);
  };
  await context.setOffline(true);
  await edit(2, 'Cook, from Jeff');
  await edit(17, 'Ice skating, then cocoa');
  await t.change('ashley', 2, { title: 'Cook, from Ashley' });
  await t.change('ashley', 17, { status: 'completed', completed_at: '2027-02-14' });
  await context.setOffline(false);
  await page.getByText(/You both changed/).waitFor({ timeout: 15000 });
  expect((await t.square(2)).title === 'Cook, from Ashley', 'her newer words were overwritten');
  const other = await until('the edit that clashed with nothing', async () => {
    const row = await t.square(17);
    return row.title === 'Ice skating, then cocoa' && row;
  });
  expect(other.status === 'completed' && other.completed_at === '2027-02-14', 'the late edit took her daub off');
  await page.getByRole('button', { name: 'Use mine' }).click();
  await until('his words, once he chose them', async () => (await t.square(2)).title === 'Cook, from Jeff');
});

check('an app closed while a save is on its way still saves', 'played', async (t) => {
  const { page, context } = await t.as('jeff');
  // The request leaves and never arrives: it goes to a server that says nothing.
  const silence = require('node:net').createServer(() => undefined);
  await new Promise((resolve) => silence.listen(0, '127.0.0.1', resolve));
  await context.route('**/rest/v1/squares?**', (route) =>
    route.request().method() === 'PATCH' ? route.continue({ url: `http://127.0.0.1:${silence.address().port}/` }) : route.continue(),
  );
  await tile(page, 4).click();
  await editIdea(page, 'Pho run, extra herbs');
  await sleep(900);
  await page.close();
  await context.unroute('**/rest/v1/squares?**');
  silence.close();
  expect((await t.square(4)).title !== 'Pho run, extra herbs', 'the check is not checking anything');
  const again = await context.newPage();
  await again.goto(`${ORIGIN}/`);
  await until('the words to arrive', async () => (await t.square(4)).title === 'Pho run, extra herbs', 15000);
});

check('a new idea survives the app being closed halfway through it', 'played', async (t) => {
  const { page, context } = await t.as('jeff');
  await tile(page, 20).click();
  await sheet(page).getByLabel('The date').fill('Lantern festival');
  await sleep(700);
  await page.close();
  expect((await t.square(20)).title === null, 'it was sent before it was finished');
  const again = await context.newPage();
  await again.goto(`${ORIGIN}/`);
  await until('the idea to be on the card', async () => (await tile(again, 20).innerText().catch(() => '')).includes('Lantern'), 15000);
});

check('a refresh that was already on its way does not take a daub back', 'played', async (t) => {
  const { page, context } = await t.as('ashley');
  let late = 0;
  await context.route('**/rest/v1/squares?**', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    // The rows are read now and arrive two seconds later.
    const response = await route.fetch();
    late += 1;
    await sleep(2000);
    return route.fulfill({ response });
  });
  await tile(page, 14).click();
  await holdOn(page, daubRing(page), 250);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await until('a refresh to be on its way', () => late > 0);
  await holdOn(page, daubRing(page), 900);
  await until('the ink', async () => (await tile(page, 14).getAttribute('data-state')) === 'done');
  for (let i = 0; i < 40; i += 1) {
    expect((await tile(page, 14).getAttribute('data-state')) === 'done', `the ink came off again after ${i * 0.1}s`);
    await sleep(100);
  }
  expect((await t.square(14)).status === 'completed', 'the daub was not saved');
});

check('a photo whose answer got lost keeps its files', 'played', async (t) => {
  const { page, context } = await t.as('ashley');
  await context.route('**/rest/v1/photos**', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fetch();
    return route.abort('connectionreset');
  });
  await tile(page, 6).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: /photo/i }).first().click()]);
  await chooser.setFiles(path.join(ROOT, 'e2e/fixtures/photo-1.jpg'));
  const { id } = await t.square(6);
  const row = await until('the photo to be recorded', async () => (await t.rest('ashley', 'GET', `photos?square_id=eq.${id}&select=*`))[0], 20000);
  await sleep(1500);
  for (const file of [row.storage_path, row.thumb_path].filter(Boolean)) {
    const response = await fetch(`${API}/storage/v1/object/authenticated/date_bingo_photos/${file}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${t.sb.ashley.session.access_token}` },
    });
    expect(response.ok, `its file is gone (${response.status})`);
  }
});

check('a weak signal shows the saved card within a moment', 'played', async (t) => {
  const { page, context } = await t.as('ashley');
  await sleep(500);
  await context.route(`${API}/**`, () => undefined);
  const started = Date.now();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await tile(page, 12).waitFor({ timeout: 15000 });
  const took = Date.now() - started;
  expect(took < 4000, `it took ${took}ms`);
});

check('an envelope written on one phone reaches the other', 'played', async (t) => {
  const { page } = await t.as('ashley');
  await sleep(1200);
  await t.rest('jeff', 'POST', 'prizes?on_conflict=board_id,rung', { board_id: t.sb.nextId, rung: 'full', giver: 'b', text: 'A week by the sea', sealed_at: new Date().toISOString() });
  await until('it to arrive', () => page.evaluate(() => (localStorage.getItem('datebingo.card') ?? '').includes('A week by the sea')), 9000);
});

// ------------------------------------------------------------------ getting onto the card, and off it

check('an invitation survives a failed first try', 'given', async (t) => {
  const { page, context } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { before: (c) => c.route(`${API}/**`, (route) => route.abort('connectionfailed')) });
  await page.getByRole('heading', { name: "Can't reach the card" }).waitFor({ timeout: 25000 });
  expect(!page.url().includes(t.sb.code2027), 'the code is still in the address');
  await context.unroute(`${API}/**`);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.locator('.op-open').waitFor({ timeout: 20000 });
});

check('an invitation works in a tab where the app is already open', 'given', async (t) => {
  const { page } = await t.stranger('/');
  await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#j=${t.sb.code2027}&p=a`);
  await page.locator('.op-open').waitFor({ timeout: 20000 });
  expect(!page.url().includes(t.sb.code2027), 'the code stayed in the address');
});

check('a phone taken off the card stays off it, until a new invitation', 'played', async (t) => {
  // Not one of the two ready-made phones: those are signed in again at every page load.
  const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=b`);
  await tile(page, 12).waitFor({ timeout: 20000 });
  await page.goto(`${ORIGIN}/settings`);
  await page.getByRole('button', { name: 'Take this phone off' }).click();
  await page.getByRole('button', { name: 'Take it off' }).click();
  await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
  for (const at of ['/', `/?j=${t.sb.code2027}`]) {
    await page.goto(ORIGIN + at);
    await page.reload();
    await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
    await sleep(600);
    expect((await tile(page, 12).count()) === 0, `back on the card at ${at.split('=')[0]}`);
  }
  await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=b`);
  await tile(page, 12).waitFor({ timeout: 20000 });
});

check('links from the 2026 app open the square on the kept card', 'played', async (t) => {
  const old = await t.square(10, t.sb.boardId);
  const { page } = await t.as('ashley', { at: `/idea/${old.id}` });
  await sheet(page).waitFor({ timeout: 15000 });
  expect(page.url().includes(`/kept/${t.sb.boardId}?sq=${old.id}`), `at ${page.url()}`);
  expect(/Botanical/.test(await sheet(page).innerText()), 'another square is open');
});

// ------------------------------------------------------------------ under the thumb

check('a tap on "Bingo!" does not press what is underneath it', 'played', async (t) => {
  const { page } = await t.as('ashley');
  let choosers = 0;
  page.on('filechooser', () => (choosers += 1));
  await tile(page, 14).click();
  await holdOn(page, daubRing(page), 900);
  await page.locator('[data-moment="bingo"]').waitFor({ timeout: 4000 });
  await sleep(700);
  const dabs = await sheet(page).getByRole('radio').nth(2).boundingBox().catch(() => null);
  await page.touchscreen.tap(dabs ? dabs.x + dabs.width / 2 : 122, dabs ? dabs.y + dabs.height / 2 : 348);
  await page.locator('[data-moment="bingo"]').waitFor({ state: 'detached', timeout: 3000 });
  await sleep(700);
  expect(choosers === 0, 'it opened the photo picker');
  const row = await t.square(14);
  expect(row.vibe_rating === null, 'it rated the date');
  expect((await sheet(page).count()) === 1, 'it closed the sheet');
});

check('a sheet takes the focus and gives it back', 'played', async (t) => {
  const { page } = await t.as('ashley');
  for (const open of [
    async () => {
      await tile(page, 2).focus();
      await page.keyboard.press('Enter');
      return '[data-position="2"]';
    },
    async () => {
      const more = page.getByRole('button', { name: 'More', exact: true });
      await more.focus();
      await page.keyboard.press('Enter');
      return null;
    },
  ]) {
    const opener = await open();
    await sheet(page).waitFor();
    await until('focus inside the sheet', () => page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement)), 3000);
    await page.keyboard.press('Escape');
    await sheet(page).waitFor({ state: 'detached' });
    const back = await until(
      'focus to come back',
      () => page.evaluate((s) => (s ? document.activeElement?.matches(s) : document.activeElement?.textContent === 'More'), opener),
      3000,
    );
    expect(back, 'focus was lost');
  }
});

check('the stamp is the real date picker, and a kept 2026 date shows its month alone', 'played', async (t) => {
  const { page } = await t.as('ashley');
  await tile(page, 13).click();
  const picker = sheet(page).locator('.day-picker input[type="date"]');
  await picker.waitFor();
  await sleep(600);
  const box = await picker.boundingBox();
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 40), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(/type="date"/.test(hit ?? ''), `a touch on the stamp lands on ${hit}`);
  await picker.fill('2026-12-20');
  await until('the day to be saved', async () => (await t.square(13)).completed_at === '2026-12-20');
  const old = await t.square(1, t.sb.boardId);
  await page.goto(`${ORIGIN}/kept/${t.sb.boardId}?sq=${old.id}`);
  const stamp = sheet(page).locator('.day-picker');
  await stamp.waitFor({ timeout: 15000 });
  expect((await stamp.innerText()).trim() === 'Aug', `the stamp reads "${await stamp.innerText()}"`);
});

check('the offer to add a photo of the night is made once', 'played', async (t) => {
  const { page } = await t.as('ashley', { at: '/?first=1' });
  await page.getByRole('button', { name: 'Add a photo' }).click({ timeout: 15000 });
  await sheet(page).waitFor();
  await closeSheet(page);
  await tile(page, 12).waitFor();
  await sleep(400);
  expect((await page.getByText('Tonight is your free space').count()) === 0, 'it was made again');
});

check('on an iPhone, files go through the share sheet', 'played', async (t) => {
  const { page, context } = await t.as('ashley', { wait: false, at: '/settings' });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
    window.shared = [];
    let used = false;
    window.addEventListener('pointerdown', () => (used = false), true);
    navigator.canShare = () => true;
    // Straight from a tap, or not at all; and one tap opens it once.
    navigator.share = async ({ files }) => {
      if (used || !navigator.userActivation.isActive) throw new DOMException('no', 'NotAllowedError');
      used = true;
      window.shared.push(files.map((f) => `${f.name} (${f.type}, ${f.size > 0 ? 'full' : 'empty'})`));
    };
  });
  const shared = () => page.evaluate(() => window.shared);
  await page.reload();
  await page.getByRole('button', { name: 'Download the photos' }).click({ timeout: 15000 });
  await until('all photos in one go', async () => (await shared())[0]?.length === 5, 15000);
  await page.getByRole('button', { name: 'Download everything' }).click();
  await until('the copy', async () => /date-bingo-.*json/.test((await shared())[1]?.[0] ?? ''));

  await page.goto(ORIGIN);
  await page.getByLabel('Pencil it in').fill('2027-12-30');
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  await until('the calendar file', async () => /\.ics \(text\/calendar, full\)/.test((await shared())[0]?.[0] ?? ''));

  await page.goto(`${ORIGIN}/keepers`);
  // Making the book takes longer than the tap lasts: it asks for a second one.
  await page.evaluate(() => {
    const real = navigator.share;
    let first = true;
    navigator.share = async (data) => {
      if (first) {
        first = false;
        throw new DOMException('no', 'NotAllowedError');
      }
      return real(data);
    };
  });
  await page.getByRole('button', { name: 'Download the memory book' }).click();
  await page.getByRole('button', { name: 'Save the memory book' }).click({ timeout: 40000 });
  await until('the book', async () => /memory-book\.pdf \(application\/pdf, full\)/.test((await shared())[0]?.[0] ?? ''));
});

check('the memory book says when a photo could not be fetched', 'played', async (t) => {
  // Without the service worker, which would answer for the network.
  const { page, context } = await t.as('ashley', { at: '/keepers', serviceWorkers: 'block' });
  const { id } = await t.square(13);
  const [lost] = await t.rest('ashley', 'GET', `photos?square_id=eq.${id}&select=storage_path`);
  await context.route('**/storage/v1/object/sign/**', (route) => {
    const wanted = route.request().method() === 'GET' && decodeURIComponent(route.request().url()).includes(lost.storage_path);
    return wanted ? route.abort('connectionreset') : route.continue();
  });
  const download = page.waitForEvent('download', { timeout: 40000 });
  await page.getByRole('button', { name: 'Download the memory book' }).click({ timeout: 15000 });
  await page.getByText(/One photo couldn't be fetched and is not in this book/).waitFor({ timeout: 40000 });
  expect(/memory-book\.pdf$/.test((await download).suggestedFilename()), 'no book was saved');
});

// ------------------------------------------------------------------ run

(async () => {
  const wanted = checks.filter((c) => c.name.toLowerCase().includes(ONLY));
  const browser = await chromium.launch();
  const failed = [];
  const started = Date.now();
  let next = 0;

  const worker = async () => {
    while (next < wanted.length) {
      const index = next++;
      const { name, stage, run } = wanted[index];
      const slug = `${String(checks.indexOf(wanted[index]) + 1).padStart(2, '0')}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 36).toLowerCase()}`;
      const sandbox = `edge-${process.pid}-${index}`;
      const began = Date.now();
      let t = null;
      try {
        await promisify(execFile)(process.execPath, [path.join(ROOT, 'e2e/sandbox.mjs'), `--name=${sandbox}`, `--stage=${stage}`], { cwd: ROOT });
        const file = path.join(STATE, `sandbox-${sandbox}.json`);
        t = toolsFor(browser, JSON.parse(fs.readFileSync(file, 'utf8')), slug);
        fs.rmSync(file);
        await run(t);
        const crashes = t.problems().filter((p) => p.startsWith('pageerror'));
        expect(crashes.length === 0, crashes.join('; '));
        console.log(`ok    ${name} (${((Date.now() - began) / 1000).toFixed(1)}s)`);
      } catch (error) {
        await t?.photograph();
        failed.push(name);
        console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split('\n').slice(0, 4).join('\n      ')}`);
      } finally {
        await t?.close();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, wanted.length) }, worker));
  await browser.close();
  console.log(`\n${wanted.length - failed.length} of ${wanted.length} passed in ${((Date.now() - started) / 1000).toFixed(0)}s${failed.length ? `. Screenshots of the others: ${SHOTS}` : ''}`);
  process.exit(failed.length > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
