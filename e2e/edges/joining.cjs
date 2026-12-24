// Getting onto the card, and off it.
module.exports = ({ check, expect, until, sleep, tile, sheet, ORIGIN, API, KEY }) => {
  /** The sign-in of a phone the 2026 app gave a blank card of its own, as it did whenever a phone had lost its first one. */
  async function onABlankCard(t) {
    const post = async (what, body, token = KEY) => {
      const response = await fetch(`${API}/${what}`, {
        method: 'POST',
        headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${what}: ${response.status} ${await response.text()}`);
      return response.json();
    };
    const session = await post('auth/v1/signup', {});
    t.sb.others = [{ session }];
    await post('rest/v1/rpc/create_board_with_squares', { p_person_a: 'Ashley', p_person_b: 'Jeff', p_board_title: '2026 Date Bingo', p_year: 2026 }, session.access_token);
    return session;
  }

  check('an invitation survives a failed first try', 'given', async (t) => {
    // Without the service worker: a request that is asked again later goes through it, past the route.
    const lost = (c) => c.route(`${API}/**`, (route) => route.abort('connectionfailed'));
    const { page, context } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { serviceWorkers: 'block', before: lost });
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

  check('a phone with a blank card of its own gets to the real one with the code', '2026', async (t) => {
    const { page } = await t.stranger('/?clock=2026-12-26T10:00', { session: await onABlankCard(t) });
    const whose = page.getByRole('heading', { name: 'Whose phone is this?' });
    await whose.waitFor({ timeout: 15000 });
    await sheet(page).getByRole('button', { name: 'Jeff' }).click();
    await page.getByRole('heading', { name: 'This card is blank.' }).waitFor();
    await page.getByLabel('Couple code').fill(t.sb.code2026);
    await page.getByRole('button', { name: 'Join' }).click();
    const ours = page.locator('[data-kept-position="20"]').getByText('Fondue at home');
    await ours.waitFor({ timeout: 15000 });
    // And it is the card this phone opens on from now on.
    await page.reload();
    await ours.waitFor({ timeout: 15000 });
    expect((await page.getByRole('heading', { name: 'This card is blank.' }).count()) === 0, 'the phone is told its card is blank');
    // Whose phone it is was said once, and holds for the real card too.
    await sleep(1500);
    expect((await whose.count()) === 0, 'the phone asks again whose it is');
    const phones = await t.rest('jeff', 'GET', `board_members?board_id=eq.${t.sb.boardId}&select=user_id,persona`);
    const mine = phones.find((p) => p.user_id === t.sb.others[0].session.user.id);
    expect(mine?.persona === 'b', `on the real card the phone is ${JSON.stringify(mine)}`);
  });

  check('an invitation plays the gift on a phone with a blank card of its own', 'given', async (t) => {
    const { page } = await t.stranger(`/#j=${t.sb.code2027}&p=a`, { session: await onABlankCard(t) });
    await page.locator('.op-open').waitFor({ timeout: 20000 });
  });

  check('before New Year nothing on the way in gives the next card away', 'prepared', async (t) => {
    const at = '/?clock=2026-12-27T19:00';
    const lost = await t.stranger(at);
    await lost.page.getByText(/couple code/i).first().waitFor({ timeout: 15000 });
    const welcome = await lost.page.locator('body').innerText();
    expect(/\b26\b/.test(welcome) && !/27/.test(welcome), `the way in says ${JSON.stringify(welcome.slice(0, 80))}`);

    // A phone on last year's card that has no copy of it yet waits a moment for the first answer.
    let letGo;
    const answers = new Promise((resolve) => (letGo = resolve));
    const { page } = await t.as('ashley', {
      at,
      wait: false,
      serviceWorkers: 'block',
      before: (c) => c.route(`${API}/**`, async (route) => answers.then(() => route.continue().catch(() => {}))),
    });
    await page.getByText('Finding your card').waitFor({ timeout: 15000 });
    const waiting = await page.locator('body').innerText();
    expect(/\b26\b/.test(waiting) && !/27/.test(waiting), `while it waits it says ${JSON.stringify(waiting)}`);
    letGo();
    await page.locator('[data-kept-position="12"]').waitFor({ timeout: 15000 });
    await sleep(800);
    expect(!/2027/.test(await page.locator('body').innerText()), 'the card says 2027');
  });

  check('until the next card is given, every code to be found leads onto the one before it', 'prepared', async (t) => {
    const spoken = (code) => code.replace(/-/g, ' ');
    const { page } = await t.as('jeff', { at: '/?clock=2026-12-28T10:00' });
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await sheet(page).getByText('Put another phone on the 2026 card.').click();
    const code = page.getByLabel('The ticket').getByText(new RegExp(spoken(t.sb.code2026).slice(0, 4)));
    await code.first().waitFor({ timeout: 15000 });
    const secret = new RegExp(spoken(t.sb.code2027).split(' ').join('\\s*[- ]?\\s*'));
    const look = async (where) => {
      const text = await page.locator('body').innerText();
      expect(!secret.test(text), `${where} shows the code of the card that is still a secret`);
      return text;
    };
    await look('the invitation');
    await page.goto(`${ORIGIN}/ticket`);
    await page.waitForURL('**/give', { timeout: 15000 });
    await page.goto(`${ORIGIN}/settings`);
    await page.getByRole('button', { name: 'Take this phone off' }).click();
    await page.getByRole('button', { name: 'Take it off' }).waitFor();
    expect((await look('the question')).includes(spoken(t.sb.code2026)), 'the question does not say how to come back');
    await page.getByRole('button', { name: 'Cancel' }).click();

    // A phone that has forgotten everything finds this year's card, and nothing about the next.
    const other = await t.stranger(`/?clock=2026-12-28T10:00#j=${t.sb.code2026}&p=a`);
    await other.page.locator('[data-kept-position="20"]').getByText('Fondue at home').waitFor({ timeout: 20000 });
    await sleep(1200);
    expect(!/2027/.test(await other.page.locator('body').innerText()), 'the other phone hears of 2027');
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
