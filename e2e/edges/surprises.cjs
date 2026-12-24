// What one of them writes for the other stays theirs until it is meant to be read.
module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, holdOn, daubRing }) => {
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
    await until("foil on Ashley's square", async () => (await tile(ashley.page, 20).getAttribute('data-state')) === 'sealed');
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

  check('the foil goes back on, too, when the answer to the daub was lost', 'played', async (t) => {
    const jeff = await t.as('jeff', { serviceWorkers: 'block' });
    await sleep(1200);
    // The daub gets there, and nothing comes back to say so. For a while the live line is silent, too.
    await jeff.page.evaluate(() => (window.WebSocket = class extends EventTarget {}));
    await jeff.page.route('**/rest/v1/squares?**', async (route) => {
      if (route.request().method() === 'PATCH') await route.fetch();
      return route.abort('connectionreset');
    });
    await tile(jeff.page, 3).click();
    await holdOn(jeff.page, daubRing(jeff.page), 900);
    await until('the daub to be saved', async () => (await t.square(3)).status === 'completed');
    await jeff.page.getByRole('button', { name: 'Undo' }).click();
    await sleep(400);
    await jeff.page.unroute('**/rest/v1/squares?**');
    await jeff.page.evaluate(() => window.dispatchEvent(new Event('online')));
    const row = await until('the undo to be saved', async () => {
      const now = await t.square(3);
      return now.status === 'filled' && now;
    });
    expect(row.is_surprise && row.revealed_at === null, 'the seal stayed broken');
  });

  check('the middle square keeps its ink until the card is opened', 'prepared', async (t) => {
    const jeff = await t.as('jeff', { wait: false });
    await tile(jeff.page, 12).click();
    await sheet(jeff.page).getByText('It gets its ink when the card is opened.').waitFor();
    expect((await daubRing(jeff.page).count()) === 0, 'there is a ring to daub it with');
  });
};
