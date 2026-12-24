// The evening the card is given, on a thumb that is too quick and a signal that is not
// there: it is never given by accident, never twice, and never without a word of it.
module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, ORIGIN }) => {
  const giveIt = (page) => page.getByRole('button', { name: 'Give it', exact: true });
  const ticket = (page) => page.getByText('Given. Now hand Ashley the ticket.');
  const notices = (page) => page.locator('[data-sonner-toast]').count();
  /** "Give it" on the page, and then on the sheet once the sheet takes an answer. */
  const press = async (page) => {
    if ((await sheet(page).count()) === 0) {
      await giveIt(page).click();
      await sheet(page).getByText('This cannot be taken back.').waitFor();
      await sleep(1100);
    }
    await sheet(page).getByRole('button', { name: 'Give it', exact: true }).click();
  };
  const given = async (t) => (await t.board()).released_at !== null;

  // Checks that hold a request back run without the service worker: in WebKit a request
  // cannot be held back once the worker is in between.
  const plain = { at: '/give', serviceWorkers: 'block' };

  check('a double tap on "Give it" gives nothing, and Enter a moment later gives it', 'prepared', async (t) => {
    const { page } = await t.as('jeff', { at: '/give' });
    await giveIt(page).waitFor();
    // What was pressed and when, by the page's own clock.
    await page.evaluate(() => {
      window.presses = [];
      addEventListener('click', (e) => window.presses.push({ at: performance.now(), on: e.target.closest('[role=dialog]') ? 'sheet' : 'page' }), true);
    });
    for (const gap of [300, 700, 850]) {
      await until(`two taps ${gap} ms apart`, async () => {
        await giveIt(page).scrollIntoViewIfNeeded();
        const box = await giveIt(page).boundingBox();
        const at = [box.x + box.width * 0.72, box.y + box.height / 2];
        await page.touchscreen.tap(...at);
        await sleep(gap - 40);
        await page.touchscreen.tap(...at);
        await sleep(500);
        expect(!(await given(t)), `given by two taps ${gap} ms apart`);
        await sheet(page).getByRole('button', { name: 'Cancel' }).click();
        await sheet(page).waitFor({ state: 'detached' });
        // On a busy machine the second tap comes late, and then it was no double tap.
        const presses = await page.evaluate(() => window.presses.splice(0));
        return presses.length === 3 && presses[1].on === 'sheet' && presses[1].at - presses[0].at < 950;
      }, 20000);
    }
    await giveIt(page).click();
    await sleep(1100);
    await sheet(page).getByRole('button', { name: 'Give it', exact: true }).focus();
    await page.keyboard.press('Enter');
    await ticket(page).waitFor();
    expect(await given(t), 'the ticket is there and the card was not given');
  });

  check('giving it cannot be walked away from, and a lost answer still ends at the ticket', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    let letGo;
    const held = new Promise((resolve) => (letGo = resolve));
    await page.route('**/rpc/give_board*', async (route) => {
      await route.fetch();
      await held;
      await route.abort('connectionreset');
    });
    await press(page);
    const working = sheet(page).getByRole('button', { name: 'Giving it' });
    await working.waitFor();
    await page.keyboard.press('Escape');
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    const box = await sheet(page).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.9, { steps: 8 });
    await page.mouse.up();
    await sleep(700);
    expect(await sheet(page).getByRole('button', { name: 'Cancel' }).isDisabled(), '"Cancel" can be pressed');
    expect(await working.isVisible(), 'the question is gone while the card is being given');
    letGo();
    await ticket(page).waitFor();
    expect((await notices(page)) === 0, 'it reports an error for a card that was given');
  });

  check('when nobody can say if it was given, the page says that, and finds out', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    let silent = false;
    await page.route('**/rest/v1/**', async (route) => {
      if (route.request().url().includes('give_board')) {
        await route.fetch();
        silent = true;
      }
      return silent ? route.abort('connectionreset') : route.continue();
    });
    await press(page);
    await sheet(page).getByText(/isn't known yet if the card was given/).waitFor({ timeout: 15000 });
    expect(await sheet(page).getByRole('button', { name: 'Give it', exact: true }).isEnabled(), 'it cannot be pressed again');
    silent = false;
    await ticket(page).waitFor({ timeout: 15000 });
  });

  check('what is not sent yet holds the card back once, and says so', 'prepared', async (t) => {
    const { page } = await t.as('jeff', { serviceWorkers: 'block' });
    await page.route('**/rest/v1/squares?**', (route) => (route.request().method() === 'PATCH' ? route.abort('connectionreset') : route.continue()));
    await tile(page, 20).click();
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await closeSheet(page);
    await page.getByRole('link', { name: 'Get it ready' }).click();
    await press(page);
    await sheet(page).getByText(/Some changes haven't been sent yet/).waitFor({ timeout: 15000 });
    expect(!(await given(t)), 'it was given without the last change');
    await press(page);
    await ticket(page).waitFor({ timeout: 15000 });
  });

  check('a line typed without a signal outlives the app, and goes to the card by itself', 'prepared', async (t) => {
    const { page, context } = await t.as('jeff', { at: '/give' });
    await page.getByLabel('Your line').waitFor();
    await context.setOffline(true);
    await page.getByLabel('Your line').fill('For every square we never got to.');
    await page.getByText('Kept on this phone.').waitFor();
    expect(await page.getByText('Your line: not saved yet').isVisible(), 'the page says that the line is written');
    await page.close();
    await context.setOffline(false);
    const again = await context.newPage();
    // Not the page it was typed on: the app sends it from wherever it is opened.
    await again.goto(`${ORIGIN}/envelopes`);
    await until('the line to be on the card', async () => (await t.board()).dedication === 'For every square we never got to.', 15000);
    await again.goto(`${ORIGIN}/give`);
    await again.getByText('Your line: written').waitFor();
  });

  check('a line changed in another browser is not replaced by the one still on this phone', 'prepared', async (t) => {
    const { page, context } = await t.as('jeff', { at: '/give' });
    await page.getByLabel('Your line').waitFor();
    await context.setOffline(true);
    await page.getByLabel('Your line').fill('From the phone.');
    await page.getByText('Kept on this phone.').waitFor();
    await t.rest('jeff', 'PATCH', `boards?id=eq.${t.sb.nextId}`, { dedication: 'From the laptop.' });
    await context.setOffline(false);
    await page.getByText('This one was typed here.').waitFor({ timeout: 15000 });
    expect((await page.getByLabel('Your line').inputValue()) === 'From the laptop.', 'the field does not show what the card says');
    expect((await t.board()).dedication === 'From the laptop.', 'the newer line was replaced');
    await page.getByRole('button', { name: 'Use this one' }).click();
    await until('the line that was chosen', async () => (await t.board()).dedication === 'From the phone.');
  });
};
