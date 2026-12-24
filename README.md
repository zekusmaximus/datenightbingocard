# Date Bingo

A year of dates for two, played as a bingo card. One card per year: 25 squares, a free space in the middle, dauber ink on the ones that happened. Built as a phone-first web app that installs to the Home Screen.

This is the 2027 edition. The 2026 card is still here, kept as it was.

## What it does

- **The card.** A 5x5 sheet. Write a date idea in a square, press and hold to daub it when it has happened, then keep a photo and a line each about it. The foot of the card shows one blot per date; nothing counts what is left.
- **Lines.** Rows, columns and diagonals are detected. A finished line gets a streak of ink and is called out on both phones.
- **Sealed squares.** Either person can write an idea as a surprise for the other. It sits under foil until it is scratched open. While a new idea is being written, the other phone is told only that someone is writing in that square; the words follow when the form is closed. An app closed halfway through opens again on the same form, with everything in it and nothing given away.
- **The caller.** "Call a date" rolls out a bingo ball that names a square. It can be penciled in for a day and added to a calendar, or on an iPhone shared from the share sheet. It never sends reminders.
- **Envelopes.** Five small prizes the two write for each other, opened by patterns on the card: the first date, three in a row, a line, two lines, a full house.
- **A new card each year.** In December one person makes next year's card, carrying over the ideas that still sound good. It can be prepared in secret and handed over with an invitation (a link, a QR code or a printed ticket). The first time it is opened it plays an opening that looks back at the year before. If the card is open as the year turns, midnight is played on it; a phone picked up within the first ten minutes gets it too.
- **Last year's card is kept.** Once the new card is handed over, the old one becomes a keepsake: late dates and memories can still be added and corrected, one square at a time, but its ideas and photos can no longer be removed, and nothing can change many of its squares at once. This is enforced by the database, so neither an old copy of the app nor a bug can wipe a year that is over.
- **The keepers.** The dates that happened, as a book, with a PDF export. On an iPhone every download (the book, the photos, a full copy, a calendar entry) goes through the share sheet, because a Home Screen app cannot save files any other way.
- **Two phones in step.** A change on one phone shows on the other within a second or so; while the live connection is down, the app looks for news every 25 seconds and whenever it comes back to the foreground. Words and photos added without a connection are kept on the phone and go by themselves later. That includes the giver's line and the sentences for the envelopes, which are kept from the first keystroke.
- **Room for both.** If both write in the same blank square, the first idea to be saved stays and the other moves, whole, to the next free square. With no square free it waits on its writer's phone for one. If both change the same words of an idea while one of them has no signal, that phone asks which to keep.

## How a phone gets on a card

There are no passwords. Each phone signs in anonymously and is put on a card by the **couple code**, which travels in an invitation link (`https://your-site/#j=xxxx-xxxx-xxxx-xxxx`). The code sits in the URL fragment, so opening the link does not send it to any server; the app then takes it out of the address bar. The only places the app itself sends the code are the database (to join) and its own two functions below, whose request logs only the project owner can read.

While a card is being prepared as a gift it is on the phone that started it and nowhere else. If that person opens the app somewhere else and tells it whose phone it is (Safari and a Home Screen app count as two different phones), it offers to bring the unfinished card over. The other person's phones are never offered this, and show last year's card exactly as it was.

Phones forget anonymous sign-ins more easily than accounts (Safari clears a site's storage after seven days without a visit unless the site is on the Home Screen). The app therefore keeps three ways back in, tried in this order: the saved sign-in, the last copy of the card saved on the phone, and a first-party cookie set by `/api/session`. If all three are gone, the invitation link or the code puts the phone back on the card. Keep the link somewhere you can find it, for example in the message thread it was sent in.

## Stack

Vite, React 18, TypeScript (strict), Tailwind, Zustand, Supabase (Postgres, anonymous auth, storage, realtime), vaul, sonner, `@react-pdf/renderer` (loaded on demand), `vite-plugin-pwa`. Three small Vercel functions live in `api/`:

| Function | Purpose |
|---|---|
| `/api/session` | Remembers which card a browser belongs to in an HttpOnly cookie, so a cleared browser can rejoin without the code. An app freshly added to an iPhone Home Screen starts with empty storage but gets a copy of Safari's cookies, so this is also what opens it on the card. |
| `/api/manifest` | The install manifest with a start URL that carries the code, for browsers that read the manifest at the moment of adding. Safari keeps the one it read when the page loaded, and relies on the cookie above. |
| `/api/keepalive` | Called once a day by the cron entry in `vercel.json`. Supabase pauses free-plan projects after about a week without activity; this keeps the card reachable through quiet stretches. Remove the cron entry if the project is on a paid plan. |

## Project layout

```
api/                     Vercel functions
e2e/                     database tests, API tests, browser checks (e2e/edges/, by topic), upgrade rehearsal
public/                  icons, service-worker takeover script
src/lib/                 the rules: lines, envelopes, dates, links, ink geometry (unit tested)
src/data/                everything the app asks of the server; live updates; photo preparation
src/stores/              the card store (optimistic saves; what waits for a signal) and per-phone preferences
src/components/          the card, ink, sheets, and each feature's parts
src/screens/             one file per screen
supabase/migrations/     the schema
```

## Local development

Prerequisites: Node 20 or newer, Docker, and the Supabase CLI.

```bash
npm install
supabase start                 # local Postgres, auth, storage and realtime
supabase db reset              # applies supabase/migrations
```

`supabase/config.toml` turns on anonymous sign-ins for the local stack, which the app needs.

Create `.env.local` with the URL and publishable key that `supabase start` prints:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
```

```bash
npm run dev                    # http://localhost:8080, including the /api functions
```

To get data to look at, `node e2e/sandbox.mjs --name=mine --stage=played` creates a private couple with a lived-in 2026 card and a 2027 card, and writes both phones' sessions to `e2e/.state/sandbox-mine.json`. `node e2e/shot.cjs --sandbox=mine --as=ashley --url=http://127.0.0.1:8080/ --out=card.png` opens the app as one of them and saves a screenshot (it needs Playwright).

To rehearse New Year's Eve at any time, add `?clock=2026-12-31T23:59:40` to the URL: that tab then believes it is that local time, and keeps ticking from there. `?clock=real` turns it off.

After changing the schema: `npm run gen:types`.

## Tests

```bash
npm run typecheck
npm test                       # unit tests for the rules and the store helpers
npm run test:api               # the /api functions
e2e/rehearse-upgrade.sh        # resets the local database to the 2026 schema, seeds a lived-in 2026 card, applies the 2027 migration on top
npm run test:db                # row-level security, hand-over, kept cards, live sync, against that database
npm run build && node e2e/serve.mjs --dir dist --port 4173 &
node e2e/ritual.cjs --origin=http://127.0.0.1:4173   # the whole yearly ritual on two phones in a real browser
node e2e/edges.cjs --origin=http://127.0.0.1:4173    # the awkward moments: no signal, two people on one square, a borrowed phone, an app closed mid-save
node e2e/sw-update.cjs dist                          # a newer build waits for the end of a sentence, or of the opening
node e2e/sw-takeover.cjs <2026-build-dir> <new-build-dir>   # a phone on the 2026 build moves to the new one by itself
```

The browser checks need [Playwright](https://playwright.dev) with Chromium, which is not a dependency of the app. With `--browser=webkit` they run in WebKit instead, the engine of every browser on an iPhone (once: `npx playwright install webkit`). That is Safari's engine, not an iPhone: sound, vibration, the keyboard, the share sheet and the Home Screen need a look on a real one. `edges.cjs` also takes `--in=signal,together` (files in `e2e/edges/`), `--only=<words from the name>` and `--at-once=<how many side by side>`.

Two read-only helpers for a live database:

```bash
psql "$DB_URL" -At -f e2e/schema-fingerprint.sql   # one line per column, policy, function and grant; diff two databases
psql "$DB_URL" -f e2e/smoke.sql                    # plays a couple's year in one transaction and rolls it back; ends with "SMOKE TEST PASSED"
```

`e2e/rehearse-upgrade.sh` replaces everything in the local database. It runs `supabase` from the path; set `SUPABASE_BIN` to use another copy.

## Deploying

The app is a static build plus the three functions. On Vercel: connect the repository, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for Production and Preview, deploy. `vercel.json` already routes everything except `/api/*` to the app and schedules the keep-alive.

Supabase project settings the app relies on:

- Authentication: anonymous sign-ins enabled.
- Database: every migration in `supabase/migrations/` applied, in order.

### Upgrading a 2026 installation

The 2027 migration (`supabase/migrations/20261223171938_2027_edition.sql`) is additive: it adds columns, a table, functions and policies, and changes no existing data. The 2026 app keeps working against the migrated database, so the order below has no window in which anything is broken.

1. **Apply the migration first.** Either `supabase link --project-ref <ref>` then `supabase db push`, or paste the file into the SQL editor of the Supabase dashboard and run it. It is safe to run more than once.
2. **Deploy the new build.** Phones that have the 2026 app open or installed load it once more from their cache, then the new service worker reloads them onto the new build within a few seconds.
3. **Open the app.** It shows the 2026 card in its own look. From December 1 the 2027 card is started under **More**, **Make the 2027 card**; from January 1 the card itself offers it too.

### The yearly ritual

1. From December 1, one person opens **More** and taps **Make the {year} card**, chooses which ideas come along, and chooses whether it is a gift. A gift is visible only on the phone that made it. Until the new year has begun, last year's card says nothing of a new one on either phone, so nobody is reminded to ask.
2. They write new ideas, seal a few as surprises, write their line (shown in the opening), seal an envelope or two, and can **rehearse the opening** as often as they like. Nothing is saved by a rehearsal. **Get it ready** on the card shows what is still missing.
3. On the night they tap **Give it**, and once more on the question that follows (it takes no answer in its first second, so a double tap gives nothing away). The card is now on every phone that was on last year's card, and last year's card becomes a keepsake. The invitation screen shows a QR code and a link, and can print a ticket.
4. The other person opens the link (or the app). The opening plays once: last year's card, each date that happened, the giver's line, then the new card, which they daub together for the first time. Skipped or not, it can be watched again from settings. If it was skipped before the first daub, that daub can still be made while watching it again, and it carries the day the card was opened.

With only one phone at hand, the giver taps **Play it on this phone** and passes it over. Until it is handed back, that phone keeps the giver's own surprises under foil.

## Privacy and security

- Row-level security on every table: a phone sees a card only if it has been put on it with the couple code. The couple code is 16 characters from a 31-letter alphabet, generated from the database's strong random source.
- A card being prepared as a gift is visible only to the phone preparing it until it is given. Other phones learn only that next year's card has been started, which is what stops them from offering to start another.
- Sealed squares and sealed envelopes are hidden by the app, not by the database: a courtesy between two people, not a secret from a determined partner. The same goes for "whose phone is this": it is the phone's own word.
- Live sync announces additions and changes only to phones on the card. Removals are not announced at all (the database cannot check who may hear about a row that is gone); the app nudges the square a removed photo was on instead.
- One visitor cannot fill the database: a phone can start a handful of cards, and every text field has a ceiling.
- Photos are stored in a private bucket and read through signed links. Images only, 5 MB each.
- "A new code" in settings replaces the code on every year's card at once; old links stop working, phones already on the card stay on it.

## Troubleshooting

**The app says it can't reach the card.** Check the connection. If it persists for everyone, the Supabase project may have been paused for inactivity: restore it from the Supabase dashboard. The daily keep-alive exists to prevent this.

**A phone opens to "Couple code" instead of the card.** It has lost its sign-in. Open the invitation link on it, or type the code shown on the other phone under More, then Invitation.

**A phone says "This card is blank."** It once started a card of its own instead of joining yours. Type the couple code in the field right under those words, or open the invitation link on it; from then on it opens on the real card.

**"The database is missing the 2027 update."** The build is newer than the schema. Apply the migration.

**A photo says it hasn't been sent yet.** It is safe on the phone that took it and goes by itself once there is a connection, also after the app was closed. "Try now" sends it at once.

**A phone still shows the 2026 app.** Close it and open it again; the new version takes over on the next launch at the latest.

## License

MIT
