// Both of them on the same square at the same time: both keep their words.
module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, editIdea, holdOn, daubRing, API }) => {
  const BLANK = { title: null, teaser: null, description: null, tags: [], status: 'empty', author: null, is_surprise: false, revealed_at: null, carried_from: null };
  /** On the sandbox card only square 20 is blank: this makes room in others. */
  const blank = async (t, ...positions) => {
    for (const position of positions) await t.change('jeff', position, BLANK);
  };
  const field = (page, label = 'The date') => sheet(page).getByLabel(label);
  /** One key after the other, as thumbs do. */
  const type = (page, words, label) => field(page, label).pressSequentially(words, { delay: 40 });
  const write = async (page, position, words) => {
    await tile(page, position).click();
    await type(page, words);
  };
  const saved = (t, position, title) => until(`"${title}" to be saved`, async () => (await t.square(position)).title === title);
  const everythingOn = (page) => page.evaluate(() => document.body.innerText + JSON.stringify(localStorage));

  check('a blank form turns into the idea the other person has just written there', 'played', async (t) => {
    const ashley = await t.as('ashley');
    const jeff = await t.as('jeff');
    await tile(ashley.page, 20).click();
    await field(ashley.page).waitFor();
    await write(jeff.page, 20, 'Lantern festival');
    await closeSheet(jeff.page);
    await sheet(ashley.page).getByRole('heading', { name: 'Lantern festival' }).last().waitFor({ timeout: 9000 });
    expect((await field(ashley.page).count()) === 0, 'there is still a field to write over it with');
    await closeSheet(ashley.page);
    await sleep(1500);
    const row = await t.square(20);
    expect(row.title === 'Lantern festival' && row.author === 'b', `left as ${JSON.stringify(row)}`);
  });

  check('two ideas for one blank square both end up on the card', 'played', async (t) => {
    await blank(t, 24);
    const ashley = await t.as('ashley');
    const jeff = await t.as('jeff');
    // The hint first, so there is no title yet when the other idea arrives.
    await tile(ashley.page, 20).click();
    await type(ashley.page, 'Extra olives', 'A hint');
    await write(jeff.page, 20, 'Lantern festival');
    await type(jeff.page, 'By the river', 'A hint');
    await closeSheet(jeff.page);
    await saved(t, 20, 'Lantern festival');
    await sleep(1500);
    await type(ashley.page, 'Pizza night');
    await closeSheet(ashley.page);
    await ashley.page.getByText(/You both wrote in the same square/).waitFor({ timeout: 9000 });
    await saved(t, 24, 'Pizza night');
    const [first, moved] = [await t.square(20), await t.square(24)];
    expect(first.title === 'Lantern festival' && first.teaser === 'By the river' && first.author === 'b', `Jeff's: ${JSON.stringify(first)}`);
    expect(moved.teaser === 'Extra olives' && moved.author === 'a', `Ashley's: ${JSON.stringify(moved)}`);
  });

  check('two forms closed in the same moment lose nothing', 'played', async (t) => {
    await blank(t, 21, 24);
    const ashley = await t.as('ashley');
    const jeff = await t.as('jeff');
    await write(ashley.page, 20, 'Pizza night');
    await write(jeff.page, 20, 'Lantern festival');
    await Promise.all([closeSheet(ashley.page), closeSheet(jeff.page)]);
    await until('both to be on the card', async () => {
      const titles = [await t.square(20), await t.square(21), await t.square(24)].map((s) => s.title);
      return titles.includes('Pizza night') && titles.includes('Lantern festival');
    });
  });

  check('a form on the 2026 card stays open when its idea has to go to another square', '2026', async (t) => {
    const [HERE, NEXT] = [6, 7];
    await blank(t, HERE, NEXT);
    const { page } = await t.as('jeff', { wait: false, serviceWorkers: 'block' });
    await page.locator(`[data-kept-position="${HERE}"]`).click({ timeout: 15000 });
    // The new idea takes its time to get to the card, and is opened again meanwhile.
    let letGo;
    const slow = new Promise((resolve) => (letGo = resolve));
    await page.route(`${API}/rest/v1/squares?**`, async (route) => {
      if (route.request().method() === 'PATCH') await slow;
      await route.continue().catch(() => undefined);
    });
    await field(page).fill('Old bookshops');
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await sheet(page).getByRole('button', { name: 'Edit the idea' }).click();
    await type(page, 'Start at the one ', 'The plan');
    // By then something else is in its square.
    await t.change('ashley', HERE, { title: 'Pottery', status: 'filled', author: 'a' });
    letGo();
    await until('it to go to the next one', async () => (await t.square(NEXT)).title === 'Old bookshops', 15000);
    await page.keyboard.type('by the harbor.', { delay: 40 });
    await sheet(page).getByRole('button', { name: 'Done' }).click();
    await until('the plan to be saved', async () => (await t.square(NEXT)).description === 'Start at the one by the harbor.', 9000);
    expect((await t.square(HERE)).title === 'Pottery' && !(await t.square(HERE)).description, `the other square is ${JSON.stringify(await t.square(HERE))}`);
  });

  check('a surprise being written stays one, whatever the other phone does to its square', 'played', async (t) => {
    await blank(t, 24);
    const ashley = await t.as('ashley');
    const jeff = await t.as('jeff');
    await tile(jeff.page, 20).click();
    await sheet(jeff.page).getByRole('switch').click();
    await type(jeff.page, 'Weekend in');
    await write(ashley.page, 20, 'P');
    await sleep(2000);
    expect((await field(jeff.page).inputValue()) === 'Weekend in', 'the form was taken away from Jeff');
    await type(ashley.page, 'icnic on the roof');
    await closeSheet(ashley.page);
    await saved(t, 20, 'Picnic on the roof');
    await type(jeff.page, ' Lisbon');
    await closeSheet(jeff.page);
    await saved(t, 24, 'Weekend in Lisbon');
    const row = await t.square(24);
    expect(row.is_surprise && row.revealed_at === null && row.author === 'b', `saved as ${JSON.stringify(row)}`);
    await until("foil on Ashley's card", async () => (await tile(ashley.page, 24).getAttribute('data-state')) === 'sealed');
    expect(!/Lisbon/.test(await ashley.page.evaluate(() => document.body.innerText)), 'Ashley can read it');
  });

  check('rewording a sealed idea never takes the foil off', 'played', async (t) => {
    const jeff = await t.as('jeff');
    const ashley = await t.as('ashley');
    const { title } = await t.square(3);
    const seen = new Set();
    const look = async () => seen.add(await tile(ashley.page, 3).getAttribute('data-state'));
    await tile(jeff.page, 3).click();
    await editIdea(jeff.page, '');
    for (let i = 0; i < 20; i += 1) {
      await look();
      await sleep(120);
    }
    expect((await t.square(3)).title === title, 'the title was taken off while the next one was being thought of');
    await type(jeff.page, 'Sunrise over the valley');
    await closeSheet(jeff.page);
    await saved(t, 3, 'Sunrise over the valley');
    await sleep(1200);
    await look();
    const row = await t.square(3);
    expect(row.is_surprise && row.revealed_at === null && row.author === 'b', `saved as ${JSON.stringify(row)}`);
    expect([...seen].join() === 'sealed', `Ashley's tile went through ${[...seen].join(', ')}`);
  });

  check('changes to different parts of one idea both stay', 'played', async (t) => {
    const jeff = await t.as('jeff');
    const ashley = await t.as('ashley');
    await tile(jeff.page, 7).click();
    await editIdea(jeff.page, 'Stars from the observatory');
    await tile(ashley.page, 7).click();
    await sheet(ashley.page).getByRole('button', { name: 'More for this square' }).click();
    await ashley.page.getByRole('button', { name: /Edit the idea/ }).click();
    await field(ashley.page, 'A hint').fill('Tickets are in the drawer');
    await Promise.all([closeSheet(ashley.page), closeSheet(jeff.page)]);
    await until('both changes', async () => {
      const row = await t.square(7);
      return row.title === 'Stars from the observatory' && row.teaser === 'Tickets are in the drawer';
    });
  });

  check('a date daubed from the form takes its ink along when the square was taken', 'played', async (t) => {
    await blank(t, 24);
    const jeff = await t.as('jeff');
    await write(jeff.page, 20, 'Late dumplings');
    await t.change('ashley', 20, { title: 'Tango lesson', status: 'filled', author: 'a' });
    await holdOn(jeff.page, daubRing(jeff.page), 900);
    await until('the ink on its new square', async () => (await t.square(24)).status === 'completed');
    const ashleys = await t.square(20);
    expect(ashleys.title === 'Tango lesson' && ashleys.status === 'filled', `Ashley's became ${JSON.stringify(ashleys)}`);
    expect((await t.square(24)).title === 'Late dumplings', 'the ink went without the idea');
    await jeff.page.getByRole('button', { name: 'Undo' }).click();
    await until('the undo to find it there', async () => (await t.square(24)).status === 'filled');
    expect((await t.square(20)).status === 'filled', "the undo touched Ashley's square");
  });

  check('"Undo" takes back your own daub, and not the one the other person made there since', 'played', async (t) => {
    await blank(t, 24);
    const jeff = await t.as('jeff', { serviceWorkers: 'block' });
    // Jeff's idea and its daub are still on their way when Ashley has written there and daubed it.
    let letGo;
    const held = new Promise((resolve) => (letGo = resolve));
    await jeff.page.route('**/rest/v1/squares?**', async (route) => {
      if (route.request().method() === 'PATCH') await held;
      return route.continue().catch(() => undefined);
    });
    await write(jeff.page, 20, 'Late dumplings');
    await holdOn(jeff.page, daubRing(jeff.page), 900);
    const undo = jeff.page.getByRole('button', { name: 'Undo' });
    await undo.waitFor();
    await t.change('ashley', 20, { title: 'Tango lesson', status: 'completed', completed_at: '2027-01-10', author: 'a' });
    letGo();
    await until('the ink on its new square', async () => (await t.square(24)).status === 'completed');
    await undo.click();
    await until('the undo to find it there', async () => (await t.square(24)).status === 'filled');
    await sleep(1500);
    const ashleys = await t.square(20);
    expect(ashleys.title === 'Tango lesson' && ashleys.status === 'completed', `Ashley's became ${JSON.stringify(ashleys)}`);
  });

  check('with no blank square left, an idea waits for the next one that comes free', 'played', async (t) => {
    const jeff = await t.as('jeff');
    await write(jeff.page, 20, 'Balloon ride');
    await t.change('ashley', 20, { title: 'Pizza night', status: 'filled', author: 'a' });
    await closeSheet(jeff.page);
    await jeff.page.getByText(/“Balloon ride” has no square yet/).waitFor({ timeout: 9000 });
    expect((await t.square(20)).title === 'Pizza night', 'it was written over');
    // It is still there when the app is opened the next time.
    await jeff.page.reload();
    await jeff.page.getByText(/“Balloon ride” has no square yet/).waitFor({ timeout: 15000 });
    await blank(t, 2);
    await saved(t, 2, 'Balloon ride');
    expect((await t.square(2)).author === 'b', 'it lost its writer');
    await jeff.page.getByText(/“Balloon ride” has no square yet/).waitFor({ state: 'detached', timeout: 9000 });
    expect((await everythingOn(jeff.page)).includes('Balloon ride'), "it is not on Jeff's card");
  });

  check('whose phone it is stands, whatever older rows say', 'played', async (t) => {
    const { page, context } = await t.as('ashley', { at: '/settings', serviceWorkers: 'block' });
    const pick = (name) => page.getByRole('radio', { name }).or(page.getByRole('button', { name, exact: true })).first();
    await pick('Jeff').waitFor({ timeout: 15000 });
    await sleep(1500);
    // Read before the answer, and here only after it: the answer itself takes longest.
    await context.route(`${API}/rest/v1/board_members**`, async (route) => {
      const response = await route.fetch().catch(() => null);
      await sleep(600);
      if (response) await route.fulfill({ response }).catch(() => {});
    });
    await context.route(`${API}/rest/v1/rpc/set_my_persona`, async (route) => {
      await sleep(1800);
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
    await sleep(250);
    await pick('Jeff').click();
    const says = () =>
      page.evaluate(() => {
        const { members, userId } = JSON.parse(localStorage.getItem('datebingo.card')).state;
        return [...new Set(members.filter((m) => m.user_id === userId).map((m) => m.persona))].join();
      });
    const heard = new Set();
    for (const end = Date.now() + 4000; Date.now() < end; await sleep(80)) heard.add(await says());
    expect([...heard].join(' then ') === 'b', `it said ${[...heard].join(' then ')}`);
  });
};
