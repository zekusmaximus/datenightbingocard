// Whose phone it is, and whose gift: a borrowed phone, the giver's own link, the opening.
module.exports = ({ check, expect, until, sleep, tile, holdOn, watchOpening, SECRETS, ORIGIN, ENGINE }) => {
  /** New Year's Eve, for the words that go by the clock. */
  const EVE = 'clock=2026-12-31T21:00:00';
  const middle = (page) => page.locator('button[aria-label="Daub it"]');
  const goOn = async (page) => {
    await page.locator('.op-go[aria-disabled="false"]').click({ timeout: 15000 });
    await sleep(150);
  };

  /** The show's words under the new card that run off the screen, or that "Tap to go on." is printed across. */
  const misprints = (page) =>
    page.evaluate(() => {
      const rows = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()];
      };
      const go = document.querySelector('.op-go');
      const goRows = getComputedStyle(go).opacity > 0.5 ? rows(go) : [];
      return [...document.querySelectorAll('.on-blue p')].flatMap((p) => {
        const below = Math.max(...rows(p).map((row) => row.bottom)) - innerHeight;
        if (below > 0) return [`"${p.textContent}" ends ${Math.round(below)}px below the screen`];
        // Rows of large type overlap a little without their letters touching.
        return rows(p).some((row) => goRows.some((other) => row.bottom - other.top > 6 && other.bottom - row.top > 6)) ? [`"${go.textContent}" runs across "${p.textContent}"`] : [];
      });
    });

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
    await until('the words written here to be back', async () => (await tile(page, 3).innerText()).includes('Hot air balloon'));
  });

  const whose = (page) => page.getByRole('heading', { name: 'Whose phone is this?' });
  /** Everything there is to read or to hear on the page. */
  const everything = (page) => page.evaluate(() => document.body.innerText + document.body.innerHTML);

  check('the giver trying their own link gets out without opening the gift', 'given', async (t) => {
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`);
    await page.getByRole('button', { name: 'Not Ashley?' }).click({ timeout: 20000 });
    await whose(page).waitFor();
    await page.getByRole('button', { name: 'Jeff' }).click();
    await until('the words the giver wrote', async () => (await tile(page, 3).innerText()).includes('Hot air balloon'), 15000);
    expect((await t.board()).opened_at === null, 'the gift was opened');
    const ashley = await t.as('ashley', { opening: true });
    await ashley.page.locator('.op-open').waitFor({ timeout: 15000 });
  });

  check('"Not Ashley?" pressed by Ashley gives nothing away, and the present is still there', 'given', async (t) => {
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`);
    await page.getByRole('button', { name: 'Not Ashley?' }).click({ timeout: 20000 });
    await whose(page).waitFor();
    await sleep(700);
    const seen = await everything(page);
    expect(!SECRETS.some((secret) => seen.includes(secret)), 'a surprise can be read');
    // The app is closed and opened again, and still asks.
    await page.reload();
    await whose(page).waitFor({ timeout: 15000 });
    expect((await tile(page, 12).count()) === 0, 'the card is on screen');
    await page.getByRole('button', { name: 'Ashley' }).click();
    await page.locator('.op-open').waitFor({ timeout: 15000 });
    expect((await t.board()).opened_at === null, 'the gift was opened');
  });

  check('"Not Ashley?" without a signal says so, and can be pressed again', 'given', async (t) => {
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { serviceWorkers: 'block' });
    const notMe = page.getByRole('button', { name: 'Not Ashley?' });
    await notMe.waitFor({ timeout: 20000 });
    let asked = 0;
    await page.route('**/rpc/set_my_persona*', async (route) => {
      asked += 1;
      // The first press has no signal; the second gets its answer long after the next one was given.
      if (asked === 2) await sleep(3000);
      return asked <= 2 ? route.abort('connectionfailed').catch(() => undefined) : route.continue();
    });
    // With a finger: under a mouse that rests on it, the notice over the button would stay.
    await notMe.tap();
    await page.getByText('Couldn’t reach the card.').waitFor({ timeout: 5000 });
    await notMe.tap({ timeout: 15000 });
    await whose(page).waitFor();
    await page.getByRole('button', { name: 'Jeff' }).click();
    await until('the words the giver wrote', async () => (await tile(page, 3).innerText()).includes('Hot air balloon'), 15000);
    for (let i = 0; i < 16; i += 1) {
      await sleep(250);
      expect((await tile(page, 3).innerText()).includes('Hot air balloon'), 'the late answer turned the phone into the other person’s');
    }
  });

  check('"Skip" on the cover leaves the gift unopened, and it can still be watched', 'given', async (t) => {
    const { page } = await t.as('ashley', { opening: true, reducedMotion: 'reduce' });
    await page.locator('.op-open').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Skip' }).click();
    await tile(page, 12).waitFor();
    // A wrong tap: where it went is said at once, with the way back to it.
    await page.getByText('The opening stays in Settings.').waitFor({ timeout: 5000 });
    await page.getByRole('button', { name: 'Watch it' }).waitFor();
    await sleep(700);
    expect((await t.board()).opened_at === null, 'the gift was opened');
    await page.goto(`${ORIGIN}/settings`);
    await page.getByRole('link', { name: 'Watch it', exact: true }).click();
    await watchOpening(page);
    await until('the gift to be opened', async () => (await t.board()).opened_at !== null);
    expect((await t.square(12)).status === 'completed', 'the first daub was not saved');
  });

  check('no notice lies across the cover', 'given', async (t) => {
    const notices = (page) => page.locator('[data-sonner-toast]:not([data-removed="true"])').count();
    await Promise.all([
      // The giver has just copied the link, and hands the phone over.
      (async () => {
        const { page } = await t.as('jeff', { at: '/give' });
        await page.getByRole('button', { name: 'Copy the link' }).click();
        await until('a notice about the link', async () => (await notices(page)) > 0, 5000);
        await page.getByRole('button', { name: 'Play it on this phone' }).click();
        await page.locator('.op-open').waitFor({ timeout: 15000 });
        await sleep(600);
        expect((await notices(page)) === 0, 'the notice about the link is still there');
      })(),
      // The last date of the year was daubed on the other phone while this one was closed.
      (async () => {
        const { page } = await t.as('ashley', {
          opening: true,
          before: (context) =>
            context.addInitScript((board) => {
              const kept = JSON.parse(localStorage.getItem('datebingo.prefs'));
              kept.state.seenDone = { [board]: [12] };
              localStorage.setItem('datebingo.prefs', JSON.stringify(kept));
            }, t.sb.boardId),
        });
        await page.locator('.op-open').waitFor({ timeout: 15000 });
        await sleep(600);
        expect((await notices(page)) === 0, 'the news from last year is lying across the cover');
      })(),
    ]);
  });

  check('going back from the cover on a phone that was lent leads to where it can be given back', 'given', async (t) => {
    const { page } = await t.as('jeff', { reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByText('Put another phone on the card.').click();
    await page.getByRole('button', { name: 'Play it on this phone' }).click();
    await page.locator('.op-open').waitFor({ timeout: 15000 });
    await page.goBack();
    await until('a way on from here', async () => (await page.getByRole('button', { name: 'Give it back' }).count()) + (await page.locator('.op-open').count()) > 0);
    const seen = await everything(page);
    expect(!SECRETS.some((secret) => seen.includes(secret)), 'a surprise can be read');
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

  check('the words under the new card are whole on a short screen, and true at that hour', 'given', async (t) => {
    await Promise.all(
      [
        [375, 553, 'clock=2026-12-31T10:00:00', 'The middle square is today.'],
        [390, 664, EVE, 'The middle square is tonight.'],
      ].map(async ([width, height, clock, title]) => {
        const { page } = await t.as('jeff', { at: `/opening?rehearse=1&${clock}`, viewport: { width, height } });
        const words = (text) => page.locator('.on-blue p', { hasText: text });
        const look = async (name) => {
          await sleep(700);
          await t.shot(page, `${width}-${name}`);
          const wrong = await misprints(page);
          expect(wrong.length === 0, `at ${width}x${height} ${wrong.join('; ')}`);
        };
        await watchOpening(page, { stopAt: (now) => now === 'daub' });
        await look('middle');
        await words(title).waitFor({ timeout: 3000 });
        // Too short a tap: it says what to do, and soon.
        await holdOn(page, middle(page), 150);
        await words('Keep holding until it fills.').waitFor({ timeout: 4000 });
        await look('longer');
        await holdOn(page, middle(page), 1500);
        await words(/That.s the first one/).waitFor({ timeout: 5000 });
        await look('first');
        await goOn(page);
        await words('It opens on your first date').waitFor({ timeout: 5000 });
        await look('envelope');
      }),
    );
  });

  check('a thumb that stays on the middle square does not skip what comes next', 'given', async (t) => {
    const { page, context } = await t.as('jeff', { at: `/opening?rehearse=1&${EVE}` });
    await watchOpening(page, { stopAt: (now) => now === 'daub' });
    if (ENGINE === 'chromium') {
      // A real finger: lifting it can count as a tap where a mouse button would not.
      const { x, y, width, height } = await middle(page).boundingBox();
      const finger = await context.newCDPSession(page);
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
      await sleep(3000);
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else await holdOn(page, middle(page), 3000);
    await sleep(500);
    expect((await page.locator('.on-blue p', { hasText: /That.s the first one/ }).count()) === 1, 'the show went on without them');
  });

  check('the turning card is never out of sight, and the ball is seen to fall', 'given', async (t) => {
    const { page } = await t.as('jeff', { at: `/opening?rehearse=1&${EVE}` });
    // Both movements are stopped where they start and stepped through, so a slow machine sees the same.
    const turn = page.waitForFunction(
      () => {
        const card = document.querySelector('.op-flipper.is-turned');
        const moves = card?.getAnimations({ subtree: true }) ?? [];
        if (moves.length === 0) return false;
        const [front, back] = ['.op-face-front', '.op-face-back'].map((face) => card.querySelector(face));
        let unseen = 0;
        for (let ms = 0; ms <= 600; ms += 10) {
          for (const move of moves) {
            move.pause();
            move.currentTime = ms;
          }
          const facing = new DOMMatrix(getComputedStyle(card).transform).m33;
          if (Math.abs(facing) > 0.1 && getComputedStyle(facing > 0 ? front : back).opacity < 1) unseen += 10;
        }
        for (const move of moves) move.finish();
        return { unseen };
      },
      null,
      { timeout: 60000 },
    );
    const fall = page.waitForFunction(
      () => {
        const ball = document.querySelector('.op-falling');
        const [move] = ball?.getAnimations() ?? [];
        if (!move) return false;
        move.pause();
        let seen = 0;
        for (let ms = 0; ms < move.effect.getComputedTiming().endTime; ms += 10) {
          move.currentTime = ms;
          if (ball.getBoundingClientRect().bottom > 0) seen += 10;
        }
        return { seen };
      },
      null,
      { timeout: 60000 },
    );
    await watchOpening(page, { stopAt: (now, said) => said.includes('It starts here, Ashley.') });
    const { unseen } = await (await turn).jsonValue();
    const { seen } = await (await fall).jsonValue();
    expect(unseen === 0, `there is no card for ${unseen}ms of its turn`);
    expect(seen > 1000, `the ball is on the screen for ${seen}ms`);
  });

  check('on a phone held sideways the first daub still goes down, and the show asks for it upright', 'given', async (t) => {
    const { page } = await t.as('ashley', { opening: true, viewport: { width: 844, height: 390 } });
    await watchOpening(page, { stopAt: (now) => now === 'daub' });
    await t.shot(page, 'sideways');
    await holdOn(page, middle(page), 1500);
    await until('the first daub to be saved', async () => (await t.square(12)).status === 'completed');
    const upright = page.getByText('Turn the phone upright.');
    expect(await upright.isVisible(), 'nothing says to turn the phone');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(!(await upright.isVisible()), 'it is upright, and still asked to be turned');
    await until('the show to end on the card', async () => {
      if (new URL(page.url()).pathname === '/') return true;
      await goOn(page);
      return false;
    });
  });

  check('"Skip" half way offers the show again, and the first ink keeps the day of the gift', 'given', async (t) => {
    // By this phone's clock it is March. The server knows which day the gift is opened.
    const march = 'clock=2027-03-05T20:00:00';
    const { page } = await t.as('ashley', { at: `/?${march}`, opening: true, reducedMotion: 'reduce' });
    await page.locator('.op-open').waitFor({ timeout: 15000 });
    const [sound, skip] = await Promise.all(['Sound', 'Skip'].map((name) => page.getByRole('button', { name }).boundingBox()));
    const gap = skip.x - sound.x - sound.width;
    expect(gap >= 16, `"Skip" is ${Math.round(gap)}px from the sound switch`);
    await watchOpening(page, { stopAt: (now, said) => said.includes('came true') });
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Watch it' }).click({ timeout: 5000 });
    await until('the gift to be opened', async () => (await t.board()).opened_at !== null);

    // The giver may look again as well, and leaves nothing behind.
    const giver = await t.as('jeff', { at: `/opening?replay=1&${march}`, reducedMotion: 'reduce' });
    await Promise.all([page, giver.page].map((one) => watchOpening(one, { stopAt: (now) => now === 'daub' })));
    await holdOn(giver.page, middle(giver.page), 600);
    await giver.page.locator('.on-blue p', { hasText: /That.s the first one/ }).waitFor();
    await sleep(700);
    expect((await t.square(12)).status !== 'completed', "the giver's second look put ink on the card");

    await holdOn(page, middle(page), 600);
    const free = await until('the first ink to be saved', async () => {
      const square = await t.square(12);
      return square.status === 'completed' && square;
    });
    const opened = new Date((await t.board()).opened_at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    expect(free.completed_at === opened, `the ink says ${free.completed_at}, and the gift was opened on ${opened}`);
  });

  check('a photo that does not load leaves its date without one, and the others keep theirs', 'given', async (t) => {
    const { page, context } = await t.as('jeff', { at: '/settings', serviceWorkers: 'block' });
    let lost = null;
    await context.route(/\/storage\/v1\/.*\/sign\/.*token=/, (route) => {
      const { pathname } = new URL(route.request().url());
      lost ??= pathname;
      return pathname === lost ? route.abort() : route.continue();
    });
    await page.goto(`${ORIGIN}/opening?rehearse=1`);
    // The signal goes once the show has what it needs. The photo that did load stays.
    await page.locator('.op-open:not([disabled])').waitFor({ timeout: 15000 });
    await context.setOffline(true);
    const photos = [];
    await watchOpening(page, {
      stopAt: async (now, said) => {
        photos.push(...(await page.evaluate(() => [...document.querySelectorAll('.op-last img')].map((img) => img.naturalWidth > 0))));
        return said.includes('still good');
      },
    });
    expect(!photos.includes(false), 'a broken picture was shown');
    expect(photos.includes(true), 'the photo that did load was not shown');
  });

  check('on an iPhone the cover says that there is sound, for as long as there is', 'given', async (t) => {
    const like = (name) => (context) =>
      context.addInitScript((name) => {
        Object.defineProperty(navigator, 'userAgent', { get: () => `Mozilla/5.0 (${name}) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile Safari/604.1` });
      }, name);
    const [iphone, other] = await Promise.all(
      ['iPhone; CPU iPhone OS 18_5 like Mac OS X', 'Linux; Android 16; Pixel 10'].map((name) => t.stranger(`/#j=${t.sb.code2027}&p=a`, { before: like(name) })),
    );
    const note = (device) => device.page.getByText('Take the phone off silent to hear it.');
    await note(iphone).waitFor({ timeout: 20000 });
    await iphone.page.getByRole('button', { name: 'Sound on' }).click();
    await note(iphone).waitFor({ state: 'detached', timeout: 3000 });
    await other.page.locator('.op-open').waitFor({ timeout: 20000 });
    expect((await note(other).count()) === 0, 'a phone without that switch is told about it');
  });
};
