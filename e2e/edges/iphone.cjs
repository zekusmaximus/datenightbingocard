// An iPhone in the hand: a finger that is never quite still, a first visit, a clock over the
// top of the page, squares narrower than a long word, and a cage the eye can follow.
module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, holdOn, daubRing, watchOpening, ORIGIN }) => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  /** The height of the clock and the camera in the app from the Home Screen. */
  const CLOCK = 59;
  const underTheClock = (page) => page.evaluate((px) => document.documentElement.style.setProperty('--safe-top', `${px}px`), CLOCK);

  /**
   * A finger on something, half of the way down it, moved by the given steps. Says for each
   * of them whether the page canceled it: iOS drops the tap of a touch that was canceled.
   */
  const finger = (locator, steps, down = 0.5) =>
    locator.evaluate((el, [path, part]) => {
      const box = el.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height * part];
      const target = document.elementFromPoint(x, y) ?? el;
      const send = (type, [dx, dy]) => {
        const touch = { identifier: 1, target, clientX: x + dx, clientY: y + dy, pageX: x + dx, pageY: y + dy };
        const touches = type === 'touchend' ? [] : [touch];
        // Not every engine lets a script make a real TouchEvent.
        const event = new UIEvent(type, { bubbles: true, cancelable: true });
        for (const [key, value] of Object.entries({ touches, targetTouches: touches, changedTouches: [touch] })) Object.defineProperty(event, key, { value });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      send('touchstart', [0, 0]);
      const canceled = path.map((step) => send('touchmove', step));
      send('touchend', path[path.length - 1]);
      return canceled;
    }, [steps, down]);

  /** Every title stands on its square in whole words, uncut, and in a size that can be read. */
  const wellSet = async (page, titles, smallest) => {
    await page.evaluate(() => document.fonts.ready);
    for (const width of [375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const wrong = await page.locator(titles).evaluateAll(
        (all, least) =>
          all.flatMap((el) => {
            // A name and "is writing" after it are two pieces of one line.
            el.normalize();
            // "Add an idea" is set on two lines by hand.
            if (el.childNodes.length > 1) return [];
            const title = el.textContent;
            const range = document.createRange();
            const found = [];
            let line = null;
            for (let i = 0; i < title.length; i += 1) {
              range.setStart(el.firstChild, i);
              range.setEnd(el.firstChild, i + 1);
              const letter = range.getBoundingClientRect();
              if (letter.width === 0) continue;
              const newLine = line !== null && letter.top > line + 3;
              if (newLine && /\p{L}\p{L}/u.test(title.slice(i - 1, i + 1))) found.push(`${title.slice(0, i)}|${title.slice(i)}`);
              if (line === null || newLine) line = letter.top;
            }
            const { overflow, fontSize } = getComputedStyle(el);
            if (overflow === 'hidden' && el.scrollHeight > el.clientHeight + 1) found.push(`${title} (cut off)`);
            if (parseFloat(fontSize) < least - 0.01) found.push(`${title} (too small)`);
            return found;
          }),
        smallest,
      );
      expect(wrong.length === 0, `at ${width}: ${wrong.join(', ')}`);
    }
  };

  check('a tap that drifts a little still counts, in a sheet and on a notice over it', 'played', async (t) => {
    const { page } = await t.as('ashley');
    await page.evaluate((ua) => void Object.defineProperty(navigator, 'userAgent', { get: () => ua }), IPHONE);
    await tile(page, 2).click();
    await sheet(page).waitFor();
    const drifts = async (name, locator, down) => {
      const canceled = await finger(locator, [[0, 0.5], [1, 2], [-3, 4], [6, 6]], down);
      expect(!canceled.includes(true), `the tap on ${name} is lost`);
    };
    const close = sheet(page).getByRole('button', { name: 'Close' });
    await drifts('Close', close);
    await drifts('the menu', sheet(page).getByRole('button', { name: 'More for this square' }));
    await drifts('the page above the sheet', page.locator('[data-vaul-overlay]'), 0.03);
    expect((await finger(close, [[0, 4], [0, 20], [0, 60]])).at(-1), 'a drag from a button scrolls the page behind the sheet');
    expect((await finger(sheet(page).getByText('Cook a new cuisine').last(), [[0, 1]]))[0], 'the sheet cannot be pulled down by its title');

    await holdOn(page, daubRing(page), 900);
    const undo = page.locator('[data-sonner-toast]').getByRole('button', { name: 'Undo' });
    await undo.waitFor();
    await drifts('Undo', undo);
    await until('the daub to be saved', async () => (await t.square(2)).status === 'completed');
    await undo.click();
    await until('the daub to be taken back', async () => (await t.square(2)).status === 'filled');
    expect((await sheet(page).count()) === 1, 'the sheet closed under it');
  });

  check('a notice keeps clear of the clock and of the buttons on the sheet', 'played', async (t) => {
    const { page } = await t.as('ashley');
    await underTheClock(page);
    await tile(page, 2).click();
    await holdOn(page, daubRing(page), 900);
    const notice = page.locator('[data-sonner-toast]');
    await until('the notice to come down below the clock', async () => (await notice.boundingBox())?.y >= CLOCK, 4000);
    const undo = await notice.getByRole('button', { name: 'Undo' }).boundingBox();
    const [width, height] = [Math.round(undo.width), Math.round(undo.height)];
    expect(width >= 44 && height >= 44, `Undo is ${width} by ${height}`);
    for (const name of ['Close', 'More for this square']) {
      await until(
        `"${name}" to be free`,
        () =>
          sheet(page)
            .getByRole('button', { name })
            .evaluate((el) => {
              const { left, right, top, bottom } = el.getBoundingClientRect();
              const spots = [[(left + right) / 2, (top + bottom) / 2], [left + 3, top + 3], [right - 3, top + 3], [left + 3, bottom - 3], [right - 3, bottom - 3]];
              return spots.every(([px, py]) => el.contains(document.elementFromPoint(px, py)));
            }),
        3000,
      );
    }
  });

  /**
   * VoiceOver's double tap: a touch that is over the moment it begins, then a click. iOS up
   * to 26 sends that click without a count (detail 0), later ones with a count of one.
   */
  const doubleTap = (locator, detail) =>
    locator.evaluate(async (el, count) => {
      // A browser only captures pointers of its own making.
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (id) {
        if (id !== 77) capture.call(this, id);
      };
      const box = el.getBoundingClientRect();
      const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, cancelable: true, composed: true };
      const touch = { ...at, pointerId: 77, pointerType: 'touch', isPrimary: true, button: 0 };
      const events = [
        ...['pointerover', 'pointerenter', 'pointerdown', 'pointerup', 'pointerout', 'pointerleave'].map((type) => new PointerEvent(type, { ...touch, buttons: type === 'pointerdown' ? 1 : 0 })),
        ...['mousedown', 'mouseup', 'click'].map((type) => new MouseEvent(type, { ...at, detail: count })),
      ];
      for (const event of events) {
        el.dispatchEvent(event);
        // Between two events of its own the browser lets what they set off finish.
        await null;
      }
      Element.prototype.setPointerCapture = capture;
    }, detail);

  check('with VoiceOver a date can be daubed, and the first one too', 'given', async (t) => {
    await Promise.all([
      (async () => {
        const { page } = await t.as('jeff');
        await tile(page, 0).click();
        const ring = daubRing(page);
        await ring.waitFor();
        await sleep(1200);
        for (const detail of [0, 1]) {
          // It cannot hold, so it is asked instead. (On a busy machine even a made-up touch takes a while.)
          const yes = page.getByRole('button', { name: 'Daub it' });
          await until(`the question after a click with a count of ${detail}`, async () => {
            await doubleTap(ring, detail);
            await sleep(500);
            return (await yes.count()) > 0;
          });
          await page.keyboard.press('Escape');
          await yes.waitFor({ state: 'detached', timeout: 3000 });
          await sleep(700);
        }
      })(),
      (async () => {
        const { page } = await t.as('ashley', { opening: true, reducedMotion: 'no-preference' });
        await watchOpening(page, { stopAt: (now) => now === 'daub' });
        await doubleTap(page.locator('button[aria-label="Daub it"]'), 0);
        await until('the first ink', async () => (await t.square(12)).status === 'completed', 8000);
      })(),
    ]);
  });

  check('a screen reader finds every square of the card', 'played', async (t) => {
    const { page } = await t.as('ashley');
    // Safari leaves out everything in a "grid" that is not made of rows and cells.
    const wrong = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('[data-position]')];
      const card = document.querySelector('[data-squares]');
      const list = tiles.length === 25 ? [] : [`${tiles.length} squares`];
      if (card?.getAttribute('role') !== 'group' || !card.getAttribute('aria-label')) list.push(`the card is a ${card?.getAttribute('role')}`);
      if (document.querySelector('[role="grid"], [role="table"]')) list.push('there is a table or a grid');
      return [...list, ...tiles.filter((el) => el.tagName !== 'BUTTON' || (el.getAttribute('aria-label') ?? el.textContent).trim() === '').map((el) => `square ${el.dataset.position} has no name`)];
    });
    expect(wrong.length === 0, wrong.join(', '));
  });

  check('a first visit is not loaded a second time', 'given', async (t) => {
    // The brand-new worker asks the pages it finds whether they keep themselves up to date.
    // This one never answers, as if it were busy with the opening.
    const before = (context) =>
      context.addInitScript(() => {
        sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads')) + 1));
        const worker = navigator.serviceWorker;
        const listen = worker.addEventListener.bind(worker);
        worker.addEventListener = (type, ...rest) => (type === 'message' ? undefined : listen(type, ...rest));
      });
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { before });
    await page.locator('button.op-open').waitFor({ timeout: 20000 });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 });
    await sleep(3000);
    const loads = await page.evaluate(() => sessionStorage.getItem('loads'));
    expect(loads === '1', `the page was loaded ${loads} times`);
  });

  check('the opening and the card go on when the page has lost its message channels', 'given', async (t) => {
    // What Safari 26.6 and 27 leave behind when an iPhone short of memory ends their network
    // process (see index.html). Nothing says so: messages are taken and never arrive.
    const before = (context) =>
      context.addInitScript(() => {
        const post = MessagePort.prototype.postMessage;
        MessagePort.prototype.postMessage = function (...args) {
          if (!window.channelsAreDead) post.apply(this, args);
        };
      });
    const { page } = await t.as('ashley', { opening: true, before });
    await page.locator('.op-open:not([disabled])').waitFor({ timeout: 15000 });
    await page.evaluate(() => void (window.channelsAreDead = true));
    await watchOpening(page);
    await tile(page, 20).click();
    await page.getByLabel('The date').fill('Night market');
    await closeSheet(page);
    await until('the idea to be saved', async () => (await t.square(20)).title === 'Night market');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await sheet(page).getByText('Settings', { exact: true }).click();
    await page.getByRole('button', { name: 'Take this phone off' }).waitFor({ timeout: 8000 });
  });

  check('a page scrolls under a strip, not under the clock', 'played', async (t) => {
    const { page } = await t.as('ashley', { at: '/settings' });
    await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 15000 });
    await underTheClock(page);
    await page.evaluate(() => window.scrollTo(0, 300));
    await until('the page to scroll', () => page.evaluate(() => window.scrollY >= 300), 3000);
    const strip = await page.evaluate((y) => {
      const el = document.elementFromPoint(window.innerWidth / 2, y);
      const { width, height } = el.getBoundingClientRect();
      const { position, backgroundColor } = getComputedStyle(el);
      return { position, whole: width === window.innerWidth && height === y * 2, solid: /^rgb\(/.test(backgroundColor), words: el.textContent };
    }, CLOCK / 2);
    expect(strip.position === 'fixed' && strip.whole && strip.solid && strip.words === '', `behind the clock is ${JSON.stringify(strip).slice(0, 160)}`);
  });

  check('no word on the card is broken in two or cut off', 'played', async (t) => {
    const titles = {
      0: 'Birdwatching with a thermos',
      1: 'Campfire and marshmallows',
      2: 'Paddleboarding',
      4: 'Anniversary dinner',
      5: 'A night at the observatory',
      7: 'Planetarium',
      8: 'Cook a childhood dinner each',
      17: 'Bike ride to somewhere new',
      18: 'Rollerskating',
    };
    await Promise.all(Object.entries(titles).map(([position, title]) => t.change('ashley', position, { title })));
    const { page } = await t.as('ashley');
    await wellSet(page, '[data-position] .tile-title', 9.5);
    // Last year's card is set in a wider type, so its longest words may go a little smaller.
    await page.goto(`${ORIGIN}/kept/${t.sb.boardId}`);
    await page.locator('.kept-tile-title').first().waitFor({ timeout: 15000 });
    await wellSet(page, '.kept-tile-title', 8.5);
  });

  check('the name of the one who is writing is not broken in two', 'played', async (t) => {
    await t.rest('ashley', 'PATCH', `boards?id=eq.${t.sb.nextId}`, { person_b: 'Christopher' });
    const theirs = await t.as('jeff');
    const mine = await t.as('ashley');
    await tile(theirs.page, 20).click();
    await sheet(theirs.page).getByLabel('The date').fill('Something');
    await tile(mine.page, 20).getByText('Christopher is writing').waitFor({ timeout: 9000 });
    await wellSet(mine.page, '.tile-writing', 9.5);
  });

  check('the called ball lands where the cage was', 'played', async (t) => {
    const { page } = await t.as('ashley');
    /** Calls a date, and says where the cage and then the ball were, frame by frame. */
    const call = async () => {
      // The same call every time.
      await page.evaluate(() => void (Math.random = () => 0));
      await page.getByRole('button', { name: /^Call (a date|another)$/ }).click();
      const go = page.getByRole('button', { name: 'Call one' });
      await go.waitFor();
      let last;
      await until('the sheet to come up', async () => {
        const y = (await go.boundingBox()).y;
        const still = y === last;
        last = y;
        return still;
      });
      await page.evaluate(() => {
        window.places = [];
        const look = () => {
          const el = document.querySelector('[role="dialog"] :is(.caller-cage, .caller-roll)');
          const box = el?.closest('div').getBoundingClientRect();
          if (box) window.places.push({ ball: el.matches('.caller-roll'), y: box.top + box.height / 2 });
          window.looking = requestAnimationFrame(look);
        };
        look();
      });
      await go.click();
      await page.getByRole('button', { name: 'Not tonight' }).waitFor();
      await sleep(200);
      const places = await page.evaluate(() => {
        cancelAnimationFrame(window.looking);
        return window.places;
      });
      return { cage: places.filter((p) => !p.ball).map((p) => p.y), ball: places.filter((p) => p.ball).map((p) => p.y) };
    };
    const moved = (ys) => Math.round(Math.max(...ys) - Math.min(...ys));

    const { cage, ball } = await call();
    expect(ball.length > 0 && moved([...cage, ...ball]) <= 1, `it moved ${moved([...cage, ...ball])}px`);

    // Without labels the first screen is short, and the words of a call need more room.
    await t.rest('ashley', 'PATCH', `squares?board_id=eq.${t.sb.nextId}&status=eq.filled&is_surprise=eq.false`, { tags: [] });
    await page.reload();
    await tile(page, 12).waitFor({ timeout: 15000 });
    const short = await call();
    const landed = [short.cage.at(-1), ...short.ball];
    expect(short.ball.length > 0 && moved(landed) <= 1, `without labels the ball lands ${moved(landed)}px away`);
  });

  check('after a call with long words the next one starts in full view', 'played', async (t) => {
    await t.rest('ashley', 'PATCH', `squares?board_id=eq.${t.sb.nextId}&status=eq.filled&is_surprise=eq.false`, {
      title: 'Take the night train to the coast and walk to the lighthouse before breakfast',
      teaser: 'Pack a thermos, two books, a blanket, and nothing that needs charging',
    });
    const { page } = await t.as('ashley', { viewport: { width: 375, height: 553 } });
    await page.evaluate(() => void (Math.random = () => 0));
    await page.getByRole('button', { name: /^Call (a date|another)$/ }).click();
    await page.getByRole('button', { name: 'Call one' }).click();
    // The words reach below the edge of a small screen: whoever calls again has scrolled down.
    await page.getByRole('button', { name: 'Not tonight' }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'Call again' }).press('Enter');
    const turning = page.locator('.caller-cage[data-turning]');
    await turning.waitFor();
    const { hidden, inSheet } = await turning.evaluate((cage) => {
      const [box, room] = [cage, cage.closest('.overflow-y-auto')].map((el) => el.getBoundingClientRect());
      return { hidden: Math.round(Math.max(room.top - box.top, box.bottom - room.bottom)), inSheet: document.activeElement.closest('[role="dialog"]') !== null };
    });
    expect(hidden <= 0, `${hidden}px of the cage are out of sight`);
    expect(inSheet, 'the keyboard is no longer in the sheet');
  });

  check('a card started on a small screen begins at its top', 'played', async (t) => {
    const { page } = await t.stranger('/', { viewport: { width: 375, height: 553 } });
    // The button is below the edge of the screen, so the page is scrolled for it.
    await page.getByRole('button', { name: 'Start a new card' }).click();
    await page.getByLabel('Your name').fill('Robin');
    await page.getByLabel('Their name').fill('Sam');
    await page.getByRole('button', { name: 'Start the card' }).click();
    await tile(page, 12).waitFor({ timeout: 15000 });
    const down = await page.evaluate(() => Math.round(window.scrollY));
    expect(down === 0, `the card is scrolled by ${down}px`);
  });

  check('a page opened from far down the card begins at its top', 'played', async (t) => {
    const { page } = await t.as('ashley', { viewport: { width: 375, height: 553 } });
    // The first time a splash stands in for the page's code and hides the old place.
    for (const time of ['first', 'second']) {
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await sheet(page).getByText('Settings', { exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Settings' }).waitFor({ timeout: 15000 });
      const down = await page.evaluate(() => Math.round(window.scrollY));
      expect(down === 0, `the ${time} time it is scrolled by ${down}px`);
      await page.getByRole('button', { name: 'Back to the card' }).click();
      await tile(page, 12).waitFor();
    }
  });

  check('every photo is asked for once', 'played', async (t) => {
    // Safari asks as soon as a picture has its address, and again if it learns more later.
    for (const at of ['/', '/keepers', `/kept/${t.sb.boardId}`, '/opening?replay=1']) {
      const asked = {};
      const { page, context } = await t.as('ashley', {
        at,
        // Its cache would answer the second time, and nobody would know.
        serviceWorkers: 'block',
        before: (c) =>
          c.on('request', (request) => {
            const { pathname } = new URL(request.url());
            if (request.method() === 'GET' && pathname.includes('/object/sign/')) asked[pathname] = (asked[pathname] ?? 0) + 1;
          }),
      });
      await until(`the photos on ${at}`, () => Object.keys(asked).length > 1);
      if (at.startsWith('/opening')) await watchOpening(page, { stopAt: (_, said) => said.includes('The rest are still good') });
      await sleep(1500);
      const often = Object.values(asked).filter((times) => times > 1);
      expect(often.length === 0, `on ${at} photos were asked for ${often.join(' and ')} times`);
      await context.close();
    }
  });
};
