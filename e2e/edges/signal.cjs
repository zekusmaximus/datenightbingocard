// No signal, a bad signal, and two phones at once: nothing written is lost.
const http = require('node:http');
const path = require('node:path');

module.exports = ({ check, expect, until, sleep, goOffline, tile, sheet, closeSheet, editIdea, holdOn, daubRing, ORIGIN, API, KEY, ROOT, ENGINE }) => {
  check('words written without signal give way to newer ones, and are not lost', 'played', async (t) => {
    const { page, context } = await t.as('jeff');
    const edit = async (position, words) => {
      await tile(page, position).click();
      await editIdea(page, words);
      await closeSheet(page);
    };
    await goOffline(page);
    await edit(2, 'Cook, from Jeff');
    await edit(17, 'Ice skating, then cocoa');
    await t.change('ashley', 2, { title: 'Cook, from Ashley' });
    await t.change('ashley', 17, { status: 'completed', completed_at: '2027-02-14' });
    await context.setOffline(false);
    await page.getByText(/You both changed/).waitFor({ timeout: 15000 });
    expect((await t.square(2)).title === 'Cook, from Ashley', "Ashley's newer words were overwritten");
    const other = await until('the edit that clashed with nothing', async () => {
      const row = await t.square(17);
      return row.title === 'Ice skating, then cocoa' && row;
    });
    expect(other.status === 'completed' && other.completed_at === '2027-02-14', "the late edit took Ashley's daub off");
    await page.getByRole('button', { name: 'Use mine' }).click();
    await until("Jeff's words, once chosen", async () => (await t.square(2)).title === 'Cook, from Jeff');
  });

  // Checks that hold a request back run without the service worker: in WebKit a request
  // cannot be held back once the worker is in between.
  const plain = { serviceWorkers: 'block' };

  check('an app closed while a save is on its way still saves', 'played', async (t) => {
    const { page, context } = await t.as('jeff', plain);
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
    await sheet(page).getByRole('switch').click();
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await sheet(page).getByLabel('A hint').fill('Wear something warm');
    await sleep(700);
    await page.close();
    expect((await t.square(20)).title === null, 'it was sent before it was finished');
    // The form is open again, with everything in it, and nobody has seen a word of it yet.
    const again = await context.newPage();
    await again.goto(`${ORIGIN}/`);
    const form = sheet(again).getByLabel('The date');
    await form.waitFor({ timeout: 15000 });
    expect((await form.inputValue()) === 'Lantern festival', `the form holds "${await form.inputValue()}"`);
    expect((await sheet(again).getByLabel('A hint').inputValue()) === 'Wear something warm', 'the hint is gone');
    expect((await sheet(again).getByRole('switch').getAttribute('aria-checked')) === 'true', 'the seal came off');
    await sleep(1500);
    expect((await t.square(20)).title === null, 'opening the app sent it');
    await closeSheet(again);
    const row = await until('the finished idea', async () => {
      const now = await t.square(20);
      return now.title === 'Lantern festival' && now;
    });
    expect(row.is_surprise && row.teaser === 'Wear something warm' && row.author === 'b', `saved as ${JSON.stringify(row)}`);
  });

  check('going back out of the form keeps the idea too', 'played', async (t) => {
    const { page } = await t.as('jeff');
    await tile(page, 20).click();
    await sheet(page).getByLabel('The date').pressSequentially('Lantern festival', { delay: 30 });
    await page.goBack();
    await sheet(page).waitFor({ state: 'detached', timeout: 5000 });
    await until('the idea to be saved', async () => (await t.square(20)).title === 'Lantern festival', 5000);
  });

  check('an idea written without signal passes every square that was taken meanwhile', 'played', async (t) => {
    for (const position of [21, 24]) {
      await t.change('jeff', position, { title: null, teaser: null, description: null, tags: [], status: 'empty', author: null, is_surprise: false, revealed_at: null, carried_from: null });
    }
    const { page, context } = await t.as('jeff');
    await goOffline(page);
    await tile(page, 20).click();
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await closeSheet(page);
    await t.change('ashley', 20, { title: 'Pizza night', status: 'filled', author: 'a' });
    await t.change('ashley', 21, { title: 'Swim in the rain', status: 'filled', author: 'a' });
    await context.setOffline(false);
    await until('it to find a square', async () => (await t.square(24)).title === 'Lantern festival', 15000);
    expect((await t.square(20)).title === 'Pizza night' && (await t.square(21)).title === 'Swim in the rain', "it wrote over Ashley's");
  });

  check('a refresh that was already on its way does not take a daub back', 'played', async (t) => {
    const { page, context } = await t.as('ashley', plain);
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

  // Held offline by Playwright, WebKit cannot read a photo it has in hand; an iPhone in a
  // tunnel can. So there the phone stays online and only the server is out of reach.
  const loseSignal = (context) =>
    ENGINE === 'webkit' ? context.route(`${API}/**`, (route) => route.abort('connectionfailed')) : context.setOffline(true);
  const findSignal = async (context, page = null) => {
    if (ENGINE !== 'webkit') return context.setOffline(false);
    await context.unroute(`${API}/**`);
    await page?.evaluate(() => window.dispatchEvent(new Event('online')));
  };

  check('a photo taken without signal waits on the phone and goes by itself', 'played', async (t) => {
    const { page, context } = await t.as('ashley', plain);
    const { id } = await t.square(6);
    const stored = () => t.rest('ashley', 'GET', `photos?square_id=eq.${id}&select=*`);
    const add = async (file) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: /add (a|the first) photo/i }).first().click()]);
      await chooser.setFiles(path.join(ROOT, `e2e/fixtures/${file}`));
    };
    await loseSignal(context);
    await tile(page, 6).click();
    await add('photo-1.jpg');
    await sheet(page).getByRole('button', { name: 'A photo that is still to be sent' }).waitFor({ timeout: 9000 });
    await sheet(page).getByText(/hasn’t been sent yet/).waitFor();
    // Closed before there was any signal, opened again when there is.
    await page.close();
    expect((await stored()).length === 0, 'the check is not checking anything');
    await findSignal(context);
    const again = await context.newPage();
    await again.goto(`${ORIGIN}/`);
    await until('the photo to arrive', async () => (await stored()).length === 1, 15000);
    await tile(again, 6).click();
    await sheet(again).getByRole('button', { name: /^A photo from/ }).waitFor({ timeout: 9000 });
    expect((await sheet(again).getByText(/hasn’t been sent yet/).count()) === 0, 'it still says that one is waiting');
    expect((await stored()).length === 1, 'it was stored twice');
  });

  check('a photo goes as soon as the signal is back', 'played', async (t) => {
    const { page, context } = await t.as('ashley', plain);
    const { id } = await t.square(6);
    await loseSignal(context);
    await tile(page, 6).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: /photo/i }).first().click()]);
    await chooser.setFiles(path.join(ROOT, 'e2e/fixtures/photo-2.jpg'));
    await sheet(page).getByText(/hasn’t been sent yet/).waitFor({ timeout: 9000 });
    await findSignal(context, page);
    await until('the photo to arrive', async () => (await t.rest('ashley', 'GET', `photos?square_id=eq.${id}&select=id`)).length === 1, 8000);
    await sheet(page).getByText(/hasn’t been sent yet/).waitFor({ state: 'detached', timeout: 5000 });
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

  check('a file the app starts with that does not get through is asked for again, without a tap', 'given', async (t) => {
    for (const times of [1, 2]) {
      let lost = 0;
      const { page } = await t.stranger('/robots.txt', { serviceWorkers: 'block' });
      const start = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(await (await fetch(ORIGIN)).text())[1];
      await page.route(`${ORIGIN}${start}`, (route) => {
        lost += 1;
        return lost <= times ? route.abort('connectionreset') : route.continue();
      });
      await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=a`, { waitUntil: 'commit' });
      await page.locator('.op-open:not([disabled])').waitFor({ timeout: 25000 });
      expect(lost > times, 'the check is not checking anything');
    }
  });

  check('when they do not get through at all it says so, and a tap helps once they do', 'given', async (t) => {
    const { page } = await t.stranger('/robots.txt', { serviceWorkers: 'block' });
    const start = /<script[^>]*type="module"[^>]*src="([^"]+)"/.exec(await (await fetch(ORIGIN)).text())[1];
    await page.route(`${ORIGIN}${start}`, (route) => route.abort('connectionreset'));
    await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=a`, { waitUntil: 'commit' });
    await page.getByRole('heading', { name: 'Can’t reach the card' }).waitFor({ timeout: 25000 });
    await page.unroute(`${ORIGIN}${start}`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.locator('.op-open:not([disabled])').waitFor({ timeout: 25000 });
  });

  /**
   * A line of its own between a phone and all it asks for. For an answer it is to spoil, `how`
   * says 'cut' (half of it, and then the line is dead) or 'stall' (half of it, and then nothing).
   */
  const badLine = async (how) => {
    const server = http.createServer((request, response) => {
      const { pathname, protocol } = new URL(request.url);
      // (The live line of the card. It is not needed here.)
      if (protocol !== 'http:') return request.socket.destroy();
      const onward = http.request(request.url, { method: request.method, headers: request.headers }, (answer) => {
        response.writeHead(answer.statusCode, answer.headers);
        const spoilt = how(request.method, pathname);
        if (!spoilt) return answer.pipe(response);
        return answer.once('data', (start) => {
          response.write(start.subarray(0, start.length / 2));
          if (spoilt === 'cut') setTimeout(() => request.socket.destroy(), 100);
        });
      });
      onward.on('error', () => request.socket.destroy());
      return request.pipe(onward);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
      address: `http://127.0.0.1:${server.address().port}`,
      close: () => {
        server.close();
        server.closeAllConnections();
      },
    };
  };
  /** Opens the invitation on a phone that has nothing of the app yet. The first of each of `files` stands still half way. */
  const stuckStart = async (t, files) => {
    const stuck = new Set();
    const line = await badLine((_, path) => files.test(path) && !stuck.has(path) && Boolean(stuck.add(path)) && 'stall');
    const { page } = await t.stranger('/robots.txt', { serviceWorkers: 'block', proxy: line.address });
    // (Not before everything has arrived: that is what does not happen.)
    await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=a`, { waitUntil: 'commit' });
    return { page, line, stuck };
  };
  /** The cover of the card, and with its style sheet. */
  const coverInItsType = (page) => {
    const dressed = () => {
      const button = document.querySelector('.op-open');
      return button !== null && getComputedStyle(button).fontFamily.includes('Nunito');
    };
    return until('the cover to be seen, in its own type', () => page.evaluate(dressed).catch(() => false), 25000);
  };
  /** Whether anything of a page has been on the screen, and not only in the page. */
  const isSeen = (page) => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length > 0);

  check('while a start file stands still there are words that can be seen, and a tap helps', 'given', async (t) => {
    const { page, line, stuck } = await stuckStart(t, /\/assets\/(supabase-.*js|index-.*css)$/);
    await page.getByRole('heading', { name: 'Finding your card' }).waitFor({ timeout: 25000 });
    await until('them to be seen', () => isSeen(page), 5000);
    expect(stuck.size === 2, `only ${[...stuck].join(', ')} stood still`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.locator('.op-open:not([disabled])').waitFor({ timeout: 25000 });
    line.close();
  });

  check('a style sheet that stands still does not hold the app back for good', 'given', async (t) => {
    const { page, line, stuck } = await stuckStart(t, /\/assets\/index-.*css$/);
    await coverInItsType(page);
    await until('it to be seen', () => isSeen(page), 5000);
    expect(stuck.size === 1, 'the check is not checking anything');
    line.close();
  });

  check('a new version that comes out while a start file is broken is the one that starts', 'given', async (t) => {
    const html = await (await fetch(ORIGIN)).text();
    for (const tag of [/<script[^>]*type="module"[^>]*src="([^"]+)"/, /<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/]) {
      const { page } = await t.stranger('/robots.txt', { serviceWorkers: 'block' });
      let loads = 0;
      let asked = 0;
      page.on('request', (request) => {
        if (request.isNavigationRequest()) loads += 1;
      });
      // By the time it is asked for again it is not there anymore. The new names are in the page,
      // and this one knows them only once it has been loaded again. (Here they are the same.)
      await page.route(`${ORIGIN}${tag.exec(html)[1]}`, (route) => {
        if (loads > 1) return route.continue();
        asked += 1;
        return asked === 1 ? route.abort('connectionreset') : route.fulfill({ status: 404, body: 'Not found' });
      });
      await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=a`, { waitUntil: 'commit' });
      await coverInItsType(page);
      expect(asked > 1 && asked < 5 && loads === 2, `asked for ${asked} times, and the page loaded ${loads} times`);
    }
  });

  check('an answer that breaks off half way is asked for again', 'given', async (t) => {
    // The first answer to each of its questions about the card.
    const cut = new Set();
    const line = await badLine((method, path) => method === 'GET' && path.startsWith('/rest/') && !cut.has(path) && Boolean(cut.add(path)) && 'cut');
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { serviceWorkers: 'block', proxy: line.address });
    await page.locator('.op-open:not([disabled])').waitFor({ timeout: 25000 });
    line.close();
    expect(cut.has('/rest/v1/squares') && cut.has('/rest/v1/boards'), `only ${[...cut].join(', ')} broke off`);
  });

  check("one lost answer does not leave last year's card up for minutes", 'prepared', async (t) => {
    const { page, context } = await t.as('ashley', { opening: true, serviceWorkers: 'block' });
    await page.locator('[data-kept-position="12"]').waitFor({ timeout: 15000 });
    await sleep(1200);
    await page.close();
    await t.rest('jeff', 'POST', 'rpc/give_board', { p_board_id: t.sb.nextId });
    // Everything arrives but one answer, once. The live line works, and says nothing about it.
    let lost = 0;
    await context.route('**/rest/v1/prizes?**', (route) => {
      lost += 1;
      return lost === 1 ? undefined : route.continue();
    });
    const again = await context.newPage();
    const began = Date.now();
    await again.goto(`${ORIGIN}/`);
    await again.locator('[data-kept-position="12"]').waitFor({ timeout: 15000 });
    await again.locator('.op-open').waitFor({ timeout: 45000 });
    expect(lost > 1, 'the check is not checking anything');
    expect(Date.now() - began < 40000, `it took ${Math.round((Date.now() - began) / 1000)}s`);
  });

  check('an envelope written on one phone reaches the other', 'played', async (t) => {
    const { page } = await t.as('ashley');
    await sleep(1200);
    await t.rest('jeff', 'POST', 'prizes?on_conflict=board_id,rung', { board_id: t.sb.nextId, rung: 'full', giver: 'b', text: 'A week by the sea', sealed_at: new Date().toISOString() });
    await until('it to arrive', () => page.evaluate(() => (localStorage.getItem('datebingo.card') ?? '').includes('A week by the sea')), 9000);
  });

  check('without a live line the card still catches up by itself', 'played', async (t) => {
    // The socket goes to a door that is shut; everything else works.
    const { page } = await t.as('ashley', {
      before: (context) =>
        context.addInitScript(() => {
          const Socket = window.WebSocket;
          window.WebSocket = class extends Socket {
            constructor(url, protocols) {
              super(String(url).replace(/^(wss?:\/\/)[^/]+/, 'ws://127.0.0.1:54399'), protocols);
            }
          };
        }),
    });
    await sleep(2500);
    await t.change('jeff', 14, { title: 'Midnight picnic' });
    const began = Date.now();
    await until('the change to arrive', async () => (await tile(page, 14).innerText()).includes('Midnight picnic'), 35000);
    expect(Date.now() - began > 1500, 'the line was live after all');
  });

  check("words for a card that was kept meanwhile go into that date's notes", 'prepared', async (t) => {
    const old = t.sb.boardId;
    const { id } = await t.square(3, old);
    await t.rest('jeff', 'PATCH', `squares?id=eq.${id}`, { title: null, teaser: null, description: null, tags: [], status: 'empty' });
    const { page, context } = await t.as('ashley');
    await sleep(1000);
    await goOffline(page);
    // The last day of December, no signal: a date written in and daubed at once.
    await page.locator('[data-kept-position="3"]').click();
    await sheet(page).getByLabel('The date').fill('Ice cream at midnight');
    await closeSheet(page);
    await page.locator('[data-kept-position="3"]').click();
    await sheet(page).getByRole('button', { name: /We did this/ }).click();
    await page.getByRole('button', { name: 'Daub it' }).click();
    await sleep(900);
    // Meanwhile the 2027 card is given, which keeps the 2026 one.
    await t.rest('jeff', 'POST', 'rpc/give_board', { p_board_id: t.sb.nextId });
    await context.setOffline(false);
    const row = await until('the date to be saved', async () => {
      const now = await t.square(3, old);
      return now.status === 'completed' && now;
    }, 15000);
    expect(/Ice cream at midnight/.test(row.date_notes ?? ''), `the words are gone: ${JSON.stringify(row)}`);
  });
};
