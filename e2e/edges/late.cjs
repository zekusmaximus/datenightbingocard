// What arrives late. A phone was out of signal, or its answers were slow, and the card has
// moved on meanwhile: a save never lands on an idea it was not made for, and nobody loses
// words without being told.
const path = require('node:path');

module.exports = ({ check, expect, until, sleep, goOffline, tile, sheet, closeSheet, editIdea, holdOn, daubRing, ORIGIN, API, ROOT }) => {
  const BLANK = { title: null, teaser: null, description: null, tags: [], status: 'empty', author: null, is_surprise: false, revealed_at: null, carried_from: null };
  const more = async (page, name) => {
    await sheet(page).getByRole('button', { name: 'More for this square' }).click();
    await page.getByRole('button', { name }).click();
  };
  const told = (page, words) => page.getByText(words).first().waitFor({ timeout: 20000 });

  /** Daubs a square while the phone has no signal, with a line about it. */
  const daubWithoutSignal = async (page, position, line) => {
    await goOffline(page);
    await tile(page, position).click();
    await holdOn(page, daubRing(page), 1000);
    if (line) {
      const field = sheet(page).getByRole('textbox', { name: /^Ashley.s line$/ });
      await field.fill(line);
      await field.blur();
    }
    await closeSheet(page);
  };

  check('a daub made without signal on an idea that was cleared brings the idea back', 'played', async (t) => {
    const { page, context } = await t.as('ashley');
    await sleep(1200);
    await daubWithoutSignal(page, 18, 'We laughed the whole way home.');
    await t.change('jeff', 18, BLANK);
    await context.setOffline(false);
    await told(page, 'Jeff had cleared “Road trip, no map”. It is back on the card.');
    const row = await until('the date', async () => {
      const now = await t.square(18);
      return now.status === 'completed' && now;
    });
    expect(row.title === 'Road trip, no map' && row.line_a === 'We laughed the whole way home.', `saved as ${JSON.stringify(row)}`);
  });

  check('a daub made without signal leaves the surprise that was put there since alone', 'played', async (t) => {
    const { page, context } = await t.as('ashley');
    await sleep(1200);
    await daubWithoutSignal(page, 18);
    await t.change('jeff', 18, { ...BLANK, title: 'Weekend at the lighthouse', teaser: 'Bring a coat', status: 'filled', author: 'b', is_surprise: true });
    await context.setOffline(false);
    await told(page, 'Something else is in that square now. “Road trip, no map” is in the B column.');
    const surprise = await t.square(18);
    expect(surprise.status === 'filled' && surprise.revealed_at === null && surprise.completed_at === null, `the surprise became ${JSON.stringify(surprise)}`);
    // The one square that was blank.
    const date = await t.square(20);
    expect(date.title === 'Road trip, no map' && date.status === 'completed', `the date became ${JSON.stringify(date)}`);
    expect((await tile(page, 18).getAttribute('data-state')) === 'sealed', 'the foil is off');
    expect(!/lighthouse/i.test(await page.locator('body').innerText()), 'Ashley can read it');
  });

  check('a plan opened on older words does not write over newer ones', 'played', async (t) => {
    let dead = false;
    const { page, context } = await t.as('jeff', { serviceWorkers: 'block' });
    await sleep(1200);
    // Requests fail and nothing says so: the browser takes itself to be online.
    await context.route(`${API}/**`, (route) => (dead ? route.abort('connectionfailed') : route.continue()).catch(() => undefined));
    await tile(page, 7).click();
    await more(page, /Edit the idea/);
    const plan = sheet(page).getByLabel('The plan');
    const before = await plan.inputValue();
    dead = true;
    await t.change('ashley', 7, { description: 'The hill is closed. We go to the lake road.' });
    await plan.fill(`${before} Bring gloves.`);
    await sleep(1500);
    dead = false;
    await closeSheet(page);
    await told(page, 'You both changed “Stargazing”. Ashley’s words are on the card.');
    await told(page, /Bring gloves\./);
    expect((await t.square(7)).description === 'The hill is closed. We go to the lake road.', `the plan is ${JSON.stringify((await t.square(7)).description)}`);
    await page.getByRole('button', { name: 'Use mine' }).click();
    await until("Jeff's plan, once chosen", async () => (await t.square(7)).description === `${before} Bring gloves.`);
  });

  check('"Clear this square?" is taken back when the date has been daubed meanwhile', 'played', async (t) => {
    const { page } = await t.as('jeff');
    await sleep(1200);
    await tile(page, 18).click();
    await more(page, /Clear this square/);
    const yes = page.getByRole('button', { name: 'Clear it' });
    await yes.waitFor();
    await t.change('ashley', 18, { status: 'completed', completed_at: '2027-01-02' });
    await until('the question to go', async () => (await yes.count()) === 0, 15000);
    const row = await t.square(18);
    expect(row.title === 'Road trip, no map' && row.status === 'completed', `left as ${JSON.stringify(row)}`);
  });

  check('an open form goes along with an idea that has to move', 'played', async (t) => {
    await t.change('jeff', 24, BLANK);
    const { page, context } = await t.as('jeff');
    await sleep(1200);
    await goOffline(page);
    await tile(page, 20).click();
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await closeSheet(page);
    await t.change('ashley', 20, { title: 'Pizza at home', description: 'Dough the night before.', status: 'filled', author: 'a' });
    // The plan is being written when the signal is back.
    await tile(page, 20).click();
    await sheet(page).getByRole('button', { name: /Add the plan/ }).click();
    const plan = sheet(page).getByLabel('The plan');
    await plan.click();
    await page.keyboard.type('Meet at the pier at eight. ', { delay: 30 });
    const said = told(page, '“Lantern festival” is in the O column now.');
    await context.setOffline(false);
    await page.keyboard.type('Bring the blue blanket and two cups for the soup from the stall.', { delay: 90 });
    await said;
    await closeSheet(page);
    const moved = await until('the plan', async () => {
      const now = await t.square(24);
      return now.description?.endsWith('from the stall.') && now;
    });
    expect(moved.title === 'Lantern festival' && moved.description.startsWith('Meet at the pier'), `moved as ${JSON.stringify(moved)}`);
    const theirs = await t.square(20);
    expect(theirs.title === 'Pizza at home' && theirs.description === 'Dough the night before.', `Ashley's became ${JSON.stringify(theirs)}`);
  });

  check('notes on a 2026 date, written over an older copy of them, do not replace newer ones', 'played', async (t) => {
    const old = t.sb.boardId;
    const { page, context } = await t.as('jeff', { at: `/kept/${old}`, serviceWorkers: 'block' });
    const kept = page.locator('[data-kept-position="10"]');
    await kept.waitFor({ timeout: 15000 });
    await sleep(1200);
    await context.route(`${API}/**`, (route) => route.abort('connectionfailed'));
    const { id, date_notes: before } = await t.square(10, old);
    await t.rest('ashley', 'PATCH', `squares?id=eq.${id}`, { date_notes: `${before ?? ''} Ashley was here.` });
    await kept.click();
    const notes = sheet(page).getByLabel('Notes');
    await notes.fill(`${before ?? ''} Jeff was here.`);
    await notes.blur();
    await sleep(1500);
    await context.unroute(`${API}/**`);
    await closeSheet(page);
    await told(page, /You both changed/);
    expect(((await t.square(10, old)).date_notes ?? '').endsWith('Ashley was here.'), 'the newer notes are gone');
    await page.getByRole('button', { name: 'Use mine' }).click();
    await until("Jeff's notes, once chosen", async () => ((await t.square(10, old)).date_notes ?? '').endsWith('Jeff was here.'));
  });

  // ---------------------------------------------------------------- the sign-in

  const signIn = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? 'null')?.user?.id ?? null);
  /** As it is an hour later: due for renewal, with a token the server does or does not know. */
  const anHourLater = (page, token) =>
    page.evaluate((refresh) => {
      const session = JSON.parse(localStorage.getItem('sb-127-auth-token'));
      const next = { ...session, expires_at: Math.floor(Date.now() / 1000) - 60, ...(refresh ? { refresh_token: refresh } : {}) };
      localStorage.setItem('sb-127-auth-token', JSON.stringify(next));
    }, token);

  check('a server that is having a bad minute does not sign the phone out', 'played', async (t) => {
    const { page } = await t.as('ashley', { serviceWorkers: 'block' });
    await sleep(1200);
    const before = await signIn(page);
    const answers = [500, 429, 540];
    let asked = 0;
    await page.route('**/auth/v1/token**', (route) => {
      const status = answers[asked];
      asked += 1;
      return status ? route.fulfill({ status, contentType: 'application/json', body: '{"error_code":"unexpected_failure","msg":"Something went wrong"}' }) : route.continue();
    });
    await anHourLater(page);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await until('the renewal to be tried until it works', () => asked > answers.length, 40000);
    await sleep(1500);
    expect(before !== null && (await signIn(page)) === before, 'the phone has another sign-in now');
    await tile(page, 12).waitFor();
  });

  check('a lost sign-in keeps what was waiting on the phone', 'prepared', async (t) => {
    const { page, context } = await t.as('jeff', { serviceWorkers: 'block' });
    await sleep(1200);
    // The giving page is looked at once with a signal, so that it is there without one.
    await page.locator('a[href="/give"]').first().click();
    await page.getByLabel('Your line').waitFor({ timeout: 15000 });
    await page.goBack();
    await tile(page, 12).waitFor();
    await goOffline(page);
    await tile(page, 20).click();
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await closeSheet(page);
    await page.locator('a[href="/give"]').first().click();
    await page.getByLabel('Your line').fill('You laughed so hard at the ferry.');
    await page.getByLabel('Your line').blur();
    await sleep(700);
    await page.goBack();
    await tile(page, 12).waitFor();
    // Signed in afresh, and cut off again before the phone is back on the card.
    const before = await signIn(page);
    await anHourLater(page, 'gone-for-good');
    let cut = 0;
    await page.route('**/rpc/join_board_by_code*', (route) => {
      cut += 1;
      return cut < 3 ? route.abort('connectionfailed') : route.continue();
    });
    await context.setOffline(false);
    await until('a new sign-in', async () => (await signIn(page)) !== before, 25000);
    await until('the idea and the line on the card', async () => (await t.rest('ashley', 'GET', `boards?id=eq.${t.sb.nextId}&select=id`)).length === 0 && (await t.square(20)).title === 'Lantern festival' && (await t.board()).dedication === 'You laughed so hard at the ferry.', 60000);
    await tile(page, 20).getByText('Lantern festival').waitFor({ timeout: 15000 });
  });

  check('starting the card over takes what was still waiting for it along', 'played', async (t) => {
    const { page } = await t.as('jeff', { serviceWorkers: 'block' });
    await sleep(1200);
    let busy = true;
    await page.route('**/storage/v1/object/date_bingo_photos/**', (route) =>
      busy && route.request().method() === 'POST' ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"statusCode":"503","error":"Busy","message":"try later"}' }) : route.continue(),
    );
    await tile(page, 12).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'Add a photo' }).click()]);
    await chooser.setFiles(path.join(ROOT, 'e2e/fixtures/photo-2.jpg'));
    await sleep(2500);
    await closeSheet(page);
    await page.goto(`${ORIGIN}/settings`);
    await page.getByRole('button', { name: 'Clear the 2027 card' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('CLEAR');
    await sleep(1100);
    await page.getByRole('dialog').getByRole('button', { name: 'Clear the card' }).click();
    await told(page, 'The 2027 card is clear.');
    busy = false;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await sleep(9000);
    const { id } = await t.square(12);
    const photos = await t.rest('jeff', 'GET', `photos?square_id=eq.${id}&select=id`);
    expect(photos.length === 0, `${photos.length} came back onto the cleared card`);
  });
};
