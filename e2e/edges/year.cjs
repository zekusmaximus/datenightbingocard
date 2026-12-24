// Around the turn of the year: last year's card, who makes the new one, midnight, and
// the envelopes and lines that come after.
module.exports = ({ check, expect, until, sleep, tile, sheet, holdOn, daubRing, ORIGIN }) => {
  const DECEMBER = '?clock=2026-12-28T20:00:00';
  const JANUARY = '?clock=2027-01-01T10:00:00';
  const lastYear = (page) => page.locator('[data-kept-position="12"]').waitFor({ timeout: 15000 });
  const words = (page) => page.locator('body').innerText();
  /** Has a phone fetch the cards now. The other phone's changes ring it too, but not to the second. */
  const fetchNow = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')));
  /** Opens the menu. Hands back one of its rows, which may not be there. */
  const more = async (page, row) => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await sheet(page).getByRole('link', { name: /^Settings/ }).waitFor();
    return sheet(page).getByRole('link', { name: row });
  };

  check("last year's card is quiet in December and offers the new one from January 1, on both phones", '2026', async (t) => {
    await Promise.all(
      ['jeff', 'ashley'].map(async (who) => {
        const { page } = await t.as(who, { at: `/${DECEMBER}`, wait: false });
        await lastYear(page);
        await sleep(600);
        expect(!(await words(page)).includes('2027'), `${who}’s phone speaks of 2027 in December`);
        await (await more(page, /Make the 2027 card/)).waitFor();
        await page.goto(`${ORIGIN}/${JANUARY}`);
        await lastYear(page);
        await page.getByRole('link', { name: 'Make the 2027 card' }).waitFor();
      }),
    );
  });

  check('a surprise being made is a secret on every phone but the one that makes it', 'prepared', async (t) => {
    const { page } = await t.as('ashley', { at: `/${DECEMBER}`, wait: false });
    const quiet = async (where) => {
      await lastYear(page);
      await sleep(600);
      expect(!(await words(page)).includes('2027'), `it speaks of 2027 ${where}`);
    };
    await quiet('on the card');
    expect((await (await more(page, /Make the 2027 card/)).count()) === 0, 'the menu offers to make a card that is being made');
    await page.goto(`${ORIGIN}/deal`);
    await quiet('at /deal');
    // In January too: the present may well be late.
    await page.goto(`${ORIGIN}/${JANUARY}`);
    await quiet('in January');
  });

  check('of two who make the new card at once, the second is told and loses nothing', '2026', async (t) => {
    const deal = async (who) => {
      const { page } = await t.as(who, { at: `/deal${DECEMBER}`, wait: false });
      await page.getByRole('button', { name: 'Make the card' }).waitFor({ timeout: 15000 });
      return page;
    };
    const [jeff, ashley] = await Promise.all([deal('jeff'), deal('ashley')]);

    // As a surprise: Ashley's page stays as it is, and only says that nothing came of it.
    await jeff.getByRole('button', { name: 'Make the card' }).click();
    await tile(jeff, 12).waitFor({ timeout: 15000 });
    await sleep(1500);
    await ashley.getByRole('button', { name: 'Make the card' }).click();
    const notice = ashley.locator('[data-sonner-toast]');
    await notice.waitFor();
    expect((await notice.innerText()).trim() === "Couldn’t make the 2027 card. Nothing was changed.", `it says "${await notice.innerText()}"`);

    // Once it is given, there is nothing left to hide.
    const [{ id }] = await t.rest('jeff', 'GET', `boards?previous_board_id=eq.${t.sb.boardId}&select=id`);
    await t.rest('jeff', 'POST', 'rpc/give_board', { p_board_id: id });
    await fetchNow(ashley);
    await ashley.getByText('The 2027 card is already here.').waitFor({ timeout: 15000 });
    await ashley.getByRole('link', { name: 'Open it' }).click();
    await ashley.locator('.op-open').waitFor({ timeout: 15000 });
  });

  check("a phone picked up at three past midnight still gets New Year's Eve", 'played', async (t) => {
    const { page } = await t.as('ashley', { at: '/?clock=2026-12-31T21:56:00', wait: false });
    await tile(page, 12).waitFor({ timeout: 15000 });
    const visible = (state) =>
      page.evaluate((now) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await visible('hidden');
    await page.evaluate(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + (2 * 60 + 7) * 60_000;
    });
    await sleep(300);
    expect((await page.locator('[data-moment]').count()) === 0, 'it played to nobody');
    await visible('visible');
    await page.locator('[data-moment="midnight"]').waitFor({ timeout: 3000 });
  });

  check('the middle square is no date that was daubed while you were away', 'given', async (t) => {
    const { page, context } = await t.as('jeff', { at: '/?clock=2026-12-31T21:40:00', wait: false });
    await tile(page, 12).waitFor({ timeout: 15000 });
    await sleep(1200);
    await page.close();
    // The opening on Ashley's phone daubs it. After that nothing happens until the next day.
    await t.rest('ashley', 'POST', 'rpc/mark_board_opened', { p_board_id: t.sb.nextId });
    await t.change('ashley', 12, { status: 'completed', completed_at: '2026-12-31' });
    const again = await context.newPage();
    await again.goto(`${ORIGIN}/${JANUARY}`);
    await until('the ink on the middle square', async () => (await tile(again, 12).getAttribute('data-state').catch(() => '')) === 'free-done', 15000);
    await sleep(2500);
    const said = await again.locator('[data-sonner-toast]').allInnerTexts();
    expect(!said.some((one) => /while you were away/.test(one)), `it says ${JSON.stringify(said)}`);
  });

  check('a sentence sealed by the other one does not take the envelope out of your hands', 'played', async (t) => {
    const [jeff, ashley] = await Promise.all(['jeff', 'ashley'].map((who) => t.as(who, { at: '/envelopes' })));
    const both = (page) => page.locator('[data-envelope="full"]');
    const inside = async () => (await t.rest('jeff', 'GET', `prizes?board_id=eq.${t.sb.nextId}&rung=eq.full&select=text`))[0]?.text;
    await both(jeff.page).getByRole('textbox').fill('A weekend by the sea.');
    await both(ashley.page).getByRole('textbox').fill('A dog.');
    await both(ashley.page).getByRole('button', { name: 'Seal it' }).click();
    await until("Ashley's to be sealed", async () => (await inside()) === 'A dog.');
    await fetchNow(jeff.page);
    await both(jeff.page).getByText('Ashley just sealed this one.').waitFor({ timeout: 15000 });
    expect((await both(jeff.page).getByRole('textbox').inputValue()) === 'A weekend by the sea.', 'what Jeff has typed is gone');
    expect(!(await words(jeff.page)).includes('A dog'), 'it says what theirs says');
    expect((await inside()) === 'A dog.', 'theirs was replaced without a word');
    await both(jeff.page).getByRole('button', { name: 'Seal mine instead' }).click();
    await until(
      "Jeff's to be sealed",
      async () => {
        expect(!(await words(jeff.page)).includes('A dog'), 'it says what theirs says while this one is on its way');
        return (await inside()) === 'A weekend by the sea.';
      },
      20000,
    );
    await both(jeff.page).getByRole('button', { name: 'Rewrite it' }).waitFor();
  });

  check('a line finished on another card is a notice that names the card, not a call over this one', 'played', async (t) => {
    const daub = async (position) => {
      const { id } = await t.square(position, t.sb.boardId);
      await t.rest('ashley', 'PATCH', `squares?id=eq.${id}`, { status: 'completed', completed_at: '2026-06-01' });
    };
    await daub(11);
    await daub(12);
    const { page } = await t.as('jeff');
    await daub(13);
    await fetchNow(page);
    await page.getByText('Ashley finished the middle row on the 2026 card.').waitFor({ timeout: 15000 });
    expect((await page.locator('[data-moment]').count()) === 0, 'Bingo is called over the 2027 card');
  });

  check('a notice makes way for the call and is there again after it', 'played', async (t) => {
    const { page } = await t.as('ashley');
    const notice = () => page.evaluate(() => Number(getComputedStyle(document.querySelector('[data-sonner-toaster]')).opacity));
    await tile(page, 14).click();
    await holdOn(page, daubRing(page), 900);
    await page.locator('[data-moment]').waitFor();
    await until('the notice to be out of the way', async () => (await notice()) === 0, 1500);
    expect((await page.locator('[data-sonner-toast]').count()) === 1, 'there is no notice to be hidden');
    await page.locator('[data-moment]').waitFor({ state: 'detached', timeout: 12000 });
    await until('the notice to be back', async () => (await notice()) === 1, 1500);
  });

  check('a screen that does not arrive says so, and opens at the next try', 'played', async (t) => {
    const { page } = await t.as('jeff', { serviceWorkers: 'block' });
    await page.route('**/assets/KeepersScreen*', (route) => route.abort('connectionreset'));
    await (await more(page, /^The keepers/)).click();
    await page.getByRole('heading', { name: /Can.t reach the card/ }).waitFor();
    await page.unroute('**/assets/KeepersScreen*');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('heading', { name: 'The keepers' }).waitFor({ timeout: 15000 });
  });
};
