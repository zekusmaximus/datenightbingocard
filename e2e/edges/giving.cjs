// The evening the card is given, on a thumb that is too quick and a signal that is not
// there: it is never given by accident, never twice, and never without a word of it.
module.exports = ({ check, expect, until, sleep, goOffline, tile, sheet, closeSheet, watchOpening, ORIGIN }) => {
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
  /** Answers requests in the card's place. A page that is closed under one is no error. */
  const between = (page, url, answer) => page.route(url, (route) => answer(route).catch(() => undefined));
  const LINE = 'You planned every date this year. The next ones are on me.';
  const BOARDS = '**/rest/v1/boards?**';
  /** Jeff gives the card, but not what they wrote on it: every save of that ends as `end` says. */
  const giveWithoutLine = async (t, page, end = (route) => route.abort('connectionreset')) => {
    await between(page, BOARDS, (route) => (route.request().method() === 'PATCH' ? end(route) : route.continue()));
    await page.getByLabel('Your line').fill(LINE);
    await sleep(900);
    await until(
      'the ticket',
      async () => {
        if ((await ticket(page).count()) > 0) return true;
        await press(page);
        await sleep(1500);
        return false;
      },
      60000,
    );
    expect((await t.board()).dedication !== LINE, 'the check is not checking anything');
  };

  check('a double tap on "Give it" gives nothing, and Enter a moment later gives it', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    await giveIt(page).waitFor();
    // Nothing gets as far as the card yet, so that a second tap that came too late to be
    // one half of a double tap can be tried again.
    let asked = 0;
    await page.route('**/rpc/give_board*', (route) => {
      asked += 1;
      return route.abort('connectionreset');
    });
    // What was pressed and when, by the page's own clock.
    await page.evaluate(() => {
      window.presses = [];
      addEventListener('click', (e) => window.presses.push({ at: performance.now(), on: e.target.closest('[role=dialog]') ? 'sheet' : 'page' }), true);
    });
    for (const gap of [300, 700, 850]) {
      await until(
        `two taps ${gap} ms apart`,
        async () => {
          await giveIt(page).scrollIntoViewIfNeeded();
          const box = await giveIt(page).boundingBox();
          const at = [box.x + box.width * 0.72, box.y + box.height / 2];
          asked = 0;
          await page.touchscreen.tap(...at);
          await sleep(gap - 40);
          await page.touchscreen.tap(...at);
          await sleep(500);
          const [first, second] = await page.evaluate(() => window.presses.splice(0));
          const quick = second?.on === 'sheet' && second.at - first.at < 950;
          expect(!quick || asked === 0, `given by two taps ${gap} ms apart`);
          await sheet(page).getByRole('button', { name: 'Cancel' }).click();
          await sheet(page).waitFor({ state: 'detached' });
          await page.evaluate(() => window.presses.splice(0));
          return quick;
        },
        30000,
      );
    }
    await page.unroute('**/rpc/give_board*');
    expect(!(await given(t)), 'it is given already');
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
    // (Held before it reaches the card: the phone would hear of it by another way.)
    await between(page, '**/rpc/give_board*', async (route) => {
      await held;
      await route.fetch();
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
    await between(page, '**/rest/v1/**', async (route) => {
      if (route.request().url().includes('give_board')) {
        silent = true;
        await route.fetch();
      }
      return silent ? route.abort('connectionreset') : route.continue();
    });
    await press(page);
    await sheet(page).getByText(/isn’t known yet if the card was given/).waitFor({ timeout: 15000 });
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
    await sheet(page).getByText(/Some changes haven’t been sent yet/).waitFor({ timeout: 15000 });
    expect(!(await given(t)), 'it was given without the last change');
    await press(page);
    await ticket(page).waitFor({ timeout: 15000 });
  });

  check('a line written without a signal is in the show all the same, and on the card after it', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    await giveWithoutLine(t, page);
    await page.getByRole('button', { name: 'Play it on this phone' }).click();
    let heard = false;
    await watchOpening(page, {
      stopAt: async (now, said) => {
        heard ||= said.includes('The next ones are on me.');
        // The signal is back before the card is opened, and nobody has done anything about the line.
        if (now === 'daub') await page.unroute(BOARDS);
        return false;
      },
    });
    expect(heard, 'the line was not in the show');
    await until('the line on the card', async () => (await t.board()).dedication === LINE, 15000);
  });

  check('and still in it when the show is skipped by accident and watched again', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    await giveWithoutLine(t, page);
    await page.getByRole('button', { name: 'Play it on this phone' }).click();
    await page.locator('.op-open:not([disabled])').click({ timeout: 15000 });
    await sleep(2500);
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Watch it' }).click({ timeout: 10000 });
    let heard = false;
    await watchOpening(page, {
      stopAt: async (_, said) => {
        heard ||= said.includes('The next ones are on me.');
        return false;
      },
    });
    expect(heard, 'the line was not in the show anymore');
  });

  check('a line on its way when the card is opened on the other phone is not lost without a word', 'prepared', async (t) => {
    const { page } = await t.as('jeff', plain);
    const lose = (route) => route.abort('connectionreset');
    /** Once the card is given: a save of the line that takes its time, and does not get there either. */
    let onItsWay = null;
    let giveUp;
    await giveWithoutLine(t, page, async (route) => {
      if (!onItsWay) return lose(route);
      onItsWay.begun = true;
      await onItsWay.over;
      return lose(route);
    });
    onItsWay = { begun: false, over: new Promise((resolve) => (giveUp = resolve)) };
    const signalIsBack = () => page.evaluate(() => window.dispatchEvent(new Event('online')));
    await signalIsBack();
    await until('the line to be sent once more', () => onItsWay.begun, 30000);
    await t.rest('ashley', 'POST', 'rpc/sync_my_cards', {});
    await t.rest('ashley', 'POST', 'rpc/mark_board_opened', { p_board_id: t.sb.nextId });
    await signalIsBack();
    const knows = () => JSON.parse(localStorage.getItem('datebingo.card')).state.boards.some((board) => board.year === 2027 && board.opened_at);
    await until('this phone to hear that it is open', () => page.evaluate(knows), 30000);
    giveUp();
    const notice = page.locator('[data-sonner-toast]', { hasText: 'The card was opened before your line got there.' });
    await notice.waitFor({ timeout: 30000 });
    expect((await notice.innerText()).includes(LINE), `it says "${await notice.innerText()}"`);
  });

  check('a change that is only slow to arrive lands before the card is given', 'prepared', async (t) => {
    const { page } = await t.as('jeff', { serviceWorkers: 'block' });
    let letGo;
    const held = new Promise((resolve) => (letGo = resolve));
    await between(page, '**/rest/v1/squares?**', async (route) => {
      if (route.request().method() === 'PATCH') await held;
      await route.continue();
    });
    // Sealed at the last moment: until that has landed, the idea lies open on the card.
    await tile(page, 2).click();
    await sheet(page).getByRole('button', { name: 'More for this square' }).click();
    await page.getByRole('button', { name: /Edit the idea/ }).click();
    await page.getByRole('switch').first().click();
    await closeSheet(page);
    await page.locator('a[href="/give"]').first().click();
    await press(page);
    await sheet(page).getByRole('button', { name: 'Giving it' }).waitFor();
    await sleep(800);
    expect(!(await given(t)), 'it was given while a surprise still lay open on it');
    letGo();
    await ticket(page).waitFor();
    expect((await t.square(2)).is_surprise, 'the idea is not sealed on the card that was given');
  });

  check('going back while the card is being given does not hide that it failed', 'prepared', async (t) => {
    const { page } = await t.as('jeff', { serviceWorkers: 'block' });
    await page.locator('a[href="/give"]').first().click();
    let letGo;
    const held = new Promise((resolve) => (letGo = resolve));
    await between(page, '**/rpc/give_board*', async (route) => {
      await held;
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"busy"}' });
    });
    await press(page);
    await sheet(page).getByRole('button', { name: 'Giving it' }).waitFor();
    await page.goBack();
    await tile(page, 12).waitFor();
    letGo();
    await page.locator('[data-sonner-toast]').getByText("The card wasn’t given. It didn’t go through.").waitFor();
    expect(!(await given(t)), 'it was given all the same');
  });

  check('a line typed without a signal outlives the app, and goes to the card by itself', 'prepared', async (t) => {
    const { page, context } = await t.as('jeff', { at: '/give' });
    await page.getByLabel('Your line').waitFor();
    await goOffline(page);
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
    const { page } = await t.as('jeff', plain);
    await page.getByLabel('Your line').waitFor();
    // The phone cannot save, and waits for cards that were read before the laptop wrote.
    let reading = false;
    let deliver;
    const delivered = new Promise((resolve) => (deliver = resolve));
    let saves = false;
    await between(page, '**/rest/v1/boards?**', async (route) => {
      if (route.request().method() === 'PATCH') return saves ? route.continue() : route.abort('connectionreset');
      const response = await route.fetch();
      reading = true;
      await delivered;
      return route.fulfill({ response });
    });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await until('the cards to be on their way', () => reading);
    await page.getByLabel('Your line').fill('From the phone.');
    await sleep(1000);
    await t.rest('jeff', 'PATCH', `boards?id=eq.${t.sb.nextId}`, { dedication: 'From the laptop.' });
    saves = true;
    deliver();
    await page.getByText('This one was typed here.').waitFor({ timeout: 15000 });
    expect((await page.getByLabel('Your line').inputValue()) === 'From the laptop.', 'the field does not show what the card says');
    expect((await t.board()).dedication === 'From the laptop.', 'the newer line was replaced');
    await page.getByRole('button', { name: 'Use this one' }).click();
    await until('the line that was chosen', async () => (await t.board()).dedication === 'From the phone.');
  });
};
