// Under the thumb: taps, focus, the date picker, and files on an iPhone.
module.exports = ({ check, expect, until, sleep, tile, sheet, closeSheet, holdOn, daubRing, ORIGIN }) => {
  check('a tap on "Bingo!" does not press what is underneath it', 'played', async (t) => {
    const { page } = await t.as('ashley');
    let choosers = 0;
    page.on('filechooser', () => (choosers += 1));
    await tile(page, 14).click();
    await holdOn(page, daubRing(page), 900);
    await page.locator('[data-moment="bingo"]').waitFor({ timeout: 4000 });
    await sleep(700);
    const dabs = await sheet(page).getByRole('radio').nth(2).boundingBox().catch(() => null);
    await page.touchscreen.tap(dabs ? dabs.x + dabs.width / 2 : 122, dabs ? dabs.y + dabs.height / 2 : 348);
    await page.locator('[data-moment="bingo"]').waitFor({ state: 'detached', timeout: 3000 });
    await sleep(700);
    expect(choosers === 0, 'it opened the photo picker');
    const row = await t.square(14);
    expect(row.vibe_rating === null, 'it rated the date');
    expect((await sheet(page).count()) === 1, 'it closed the sheet');
  });

  check('a sheet takes the focus and gives it back', 'played', async (t) => {
    const { page } = await t.as('ashley');
    for (const open of [
      async () => {
        await tile(page, 2).focus();
        await page.keyboard.press('Enter');
        return '[data-position="2"]';
      },
      async () => {
        const more = page.getByRole('button', { name: 'More', exact: true });
        await more.focus();
        await page.keyboard.press('Enter');
        return null;
      },
    ]) {
      const opener = await open();
      await sheet(page).waitFor();
      await until('focus inside the sheet', () => page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement)), 3000);
      await page.keyboard.press('Escape');
      await sheet(page).waitFor({ state: 'detached' });
      const back = await until(
        'focus to come back',
        () => page.evaluate((s) => (s ? document.activeElement?.matches(s) : document.activeElement?.textContent === 'More'), opener),
        3000,
      );
      expect(back, 'focus was lost');
    }
  });

  check('the stamp is the real date picker, and a kept 2026 date shows its month alone', 'played', async (t) => {
    const { page } = await t.as('ashley');
    await tile(page, 13).click();
    const picker = sheet(page).locator('.day-picker input[type="date"]');
    await picker.waitFor();
    await sleep(600);
    const box = await picker.boundingBox();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 40), [box.x + box.width / 2, box.y + box.height / 2]);
    expect(/type="date"/.test(hit ?? ''), `a touch on the stamp lands on ${hit}`);
    await picker.fill('2026-12-20');
    await until('the day to be saved', async () => (await t.square(13)).completed_at === '2026-12-20');
    const old = await t.square(1, t.sb.boardId);
    await page.goto(`${ORIGIN}/kept/${t.sb.boardId}?sq=${old.id}`);
    const stamp = sheet(page).locator('.day-picker');
    await stamp.waitFor({ timeout: 15000 });
    expect((await stamp.innerText()).trim() === 'Aug', `the stamp reads "${await stamp.innerText()}"`);
  });

  check('the offer to add a photo of the night is made once', 'played', async (t) => {
    const { page } = await t.as('ashley', { at: '/?first=1' });
    await page.getByRole('button', { name: 'Add a photo' }).click({ timeout: 15000 });
    await sheet(page).waitFor();
    await closeSheet(page);
    await tile(page, 12).waitFor();
    await sleep(400);
    expect((await page.getByText('Tonight is your free space').count()) === 0, 'it was made again');
  });

  check('on an iPhone, files go through the share sheet', 'played', async (t) => {
    const { page, context } = await t.as('ashley', { wait: false, at: '/settings' });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
      window.shared = [];
      let used = false;
      window.addEventListener('pointerdown', () => (used = false), true);
      navigator.canShare = () => true;
      // Straight from a tap, or not at all; and one tap opens it once.
      navigator.share = async ({ files }) => {
        if (used || !navigator.userActivation.isActive) throw new DOMException('no', 'NotAllowedError');
        used = true;
        window.shared.push(files.map((f) => `${f.name} (${f.type}, ${f.size > 0 ? 'full' : 'empty'})`));
      };
    });
    const shared = () => page.evaluate(() => window.shared);
    await page.reload();
    await page.getByRole('button', { name: 'Download the photos' }).click({ timeout: 15000 });
    await until('all photos in one go', async () => (await shared())[0]?.length === 5, 15000);
    await page.getByRole('button', { name: 'Download everything' }).click();
    await until('the copy', async () => /date-bingo-.*json/.test((await shared())[1]?.[0] ?? ''));

    await page.goto(ORIGIN);
    await page.getByLabel('Pencil it in').fill('2027-12-30');
    await page.getByRole('button', { name: 'Add to calendar' }).click();
    await until('the calendar file', async () => /\.ics \(text\/calendar, full\)/.test((await shared())[0]?.[0] ?? ''));

    await page.goto(`${ORIGIN}/keepers`);
    // Making the book takes longer than the tap lasts: it asks for a second one.
    await page.evaluate(() => {
      const real = navigator.share;
      let first = true;
      navigator.share = async (data) => {
        if (first) {
          first = false;
          throw new DOMException('no', 'NotAllowedError');
        }
        return real(data);
      };
    });
    await page.getByRole('button', { name: 'Download the memory book' }).click();
    await page.getByRole('button', { name: 'Save the memory book' }).click({ timeout: 40000 });
    await until('the book', async () => /memory-book\.pdf \(application\/pdf, full\)/.test((await shared())[0]?.[0] ?? ''));
  });

  check('the memory book says when a photo could not be fetched', 'played', async (t) => {
    // Without the service worker, which would answer for the network.
    const { page, context } = await t.as('ashley', { at: '/keepers', serviceWorkers: 'block' });
    const { id } = await t.square(13);
    const [lost] = await t.rest('ashley', 'GET', `photos?square_id=eq.${id}&select=storage_path`);
    await context.route('**/storage/v1/object/sign/**', (route) => {
      const wanted = route.request().method() === 'GET' && decodeURIComponent(route.request().url()).includes(lost.storage_path);
      return wanted ? route.abort('connectionreset') : route.continue();
    });
    const download = page.waitForEvent('download', { timeout: 40000 });
    await page.getByRole('button', { name: 'Download the memory book' }).click({ timeout: 15000 });
    await page.getByText(/One photo couldn't be fetched and is not in this book/).waitFor({ timeout: 40000 });
    expect(/memory-book\.pdf$/.test((await download).suggestedFilename()), 'no book was saved');
  });
};
