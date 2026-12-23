// No signal, a bad signal, and two phones at once: nothing written is lost.
const path = require('node:path');

module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, editIdea, holdOn, daubRing, ORIGIN, API, KEY, ROOT }) => {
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
    await sheet(page).getByLabel('The date').fill('Lantern festival');
    await sleep(700);
    await page.close();
    expect((await t.square(20)).title === null, 'it was sent before it was finished');
    const again = await context.newPage();
    await again.goto(`${ORIGIN}/`);
    await until('the idea to be on the card', async () => (await tile(again, 20).innerText().catch(() => '')).includes('Lantern'), 15000);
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
};
