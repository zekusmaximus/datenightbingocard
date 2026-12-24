// Getting onto the card, and off it.
module.exports = ({ check, expect, until, sleep, tile, sheet, ORIGIN, API }) => {
  check('an invitation survives a failed first try', 'given', async (t) => {
    const { page, context } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { before: (c) => c.route(`${API}/**`, (route) => route.abort('connectionfailed')) });
    await page.getByRole('heading', { name: 'Can’t reach the card' }).waitFor({ timeout: 25000 });
    expect(!page.url().includes(t.sb.code2027), 'the code is still in the address');
    await context.unroute(`${API}/**`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.locator('.op-open').waitFor({ timeout: 20000 });
  });

  check('an invitation works in a tab where the app is already open', 'given', async (t) => {
    const { page } = await t.stranger('/');
    await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
    await page.evaluate((hash) => {
      window.location.hash = hash;
    }, `#j=${t.sb.code2027}&p=a`);
    await page.locator('.op-open').waitFor({ timeout: 20000 });
    expect(!page.url().includes(t.sb.code2027), 'the code stayed in the address');
  });

  check('a phone taken off the card stays off it, until a new invitation', 'played', async (t) => {
    // Not one of the two ready-made phones: those are signed in again at every page load.
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=b`);
    await tile(page, 12).waitFor({ timeout: 20000 });
    await page.goto(`${ORIGIN}/settings`);
    await page.getByRole('button', { name: 'Take this phone off' }).click();
    await page.getByRole('button', { name: 'Take it off' }).waitFor();
    // The question takes no answer in its first second.
    await sleep(1100);
    await page.getByRole('button', { name: 'Take it off' }).click();
    await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
    for (const at of ['/', `/?j=${t.sb.code2027}`]) {
      await page.goto(ORIGIN + at);
      await page.reload();
      await page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
      await sleep(600);
      expect((await tile(page, 12).count()) === 0, `back on the card at ${at.split('=')[0]}`);
    }
    await page.goto(`${ORIGIN}/#j=${t.sb.code2027}&p=b`);
    await tile(page, 12).waitFor({ timeout: 20000 });
  });

  check('links from the 2026 app open the square on the kept card', 'played', async (t) => {
    const old = await t.square(10, t.sb.boardId);
    const { page } = await t.as('ashley', { at: `/idea/${old.id}` });
    await sheet(page).waitFor({ timeout: 15000 });
    expect(page.url().includes(`/kept/${t.sb.boardId}?sq=${old.id}`), `at ${page.url()}`);
    expect(/Botanical/.test(await sheet(page).innerText()), 'another square is open');
  });
};
