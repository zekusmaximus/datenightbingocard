// Whose phone it is, and whose gift: a borrowed phone, the giver's own link, the opening.
module.exports = ({ check, expect, until, sleep, tile, holdOn, watchOpening, SECRETS, ORIGIN }) => {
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
    await until('his own words to be back', async () => (await tile(page, 3).innerText()).includes('Hot air balloon'));
  });

  check('the giver trying their own link gets out without opening the gift', 'given', async (t) => {
    const link = `/#j=${t.sb.code2027}&p=a`;
    const tester = await t.stranger(link);
    await tester.page.getByRole('button', { name: 'Not Ashley?' }).click({ timeout: 20000 });
    await tester.page.getByText("This phone is Jeff's now.").waitFor();
    await tile(tester.page, 12).waitFor();
    expect((await t.board()).opened_at === null, 'the gift was opened');
    const ashley = await t.as('ashley', { opening: true });
    await ashley.page.locator('.op-open').waitFor({ timeout: 15000 });
  });

  check('"Skip" on the cover leaves the gift unopened, and it can still be watched', 'given', async (t) => {
    const { page } = await t.as('ashley', { opening: true, reducedMotion: 'reduce' });
    await page.locator('.op-open').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Skip' }).click();
    await tile(page, 12).waitFor();
    await sleep(700);
    expect((await t.board()).opened_at === null, 'the gift was opened');
    await page.goto(`${ORIGIN}/settings`);
    await page.getByRole('link', { name: 'Watch it', exact: true }).click();
    await watchOpening(page);
    await until('the gift to be opened', async () => (await t.board()).opened_at !== null);
    expect((await t.square(12)).status === 'completed', 'the first daub was not saved');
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
};
