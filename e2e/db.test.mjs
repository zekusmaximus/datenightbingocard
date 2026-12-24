// Database-level checks for the 2027 migration, run against the local Supabase stack
// after e2e/rehearse-upgrade.sh (a seeded 2026 card with the 2027 migration on top).
//
//   node --test e2e/db.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(here, '.state', 'seed.json'), 'utf8'));
const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const DB_URL = process.env.DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const clients = [];
const bare = () => {
  const c = createClient(URL_, KEY, { auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false } });
  clients.push(c);
  return c;
};

async function as(session) {
  const c = bare();
  const { error } = await c.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw error;
  return c;
}
async function freshDevice() {
  const c = bare();
  const { data, error } = await c.auth.signInAnonymously();
  if (error) throw error;
  return { client: c, userId: data.user.id };
}
const sql = (query) => execFileSync('psql', [DB_URL, '-At', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();

let creator, partner, lateJoiner, outsider;
const boardId = seed.boardId;

before(async () => {
  creator = await as(seed.devices[0].session);
  partner = await as(seed.devices[1].session);
  lateJoiner = await as(seed.devices[3].session);
  outsider = await as(seed.orphans[0].session);
});

after(async () => {
  for (const c of clients) {
    await c.removeAllChannels();
    c.realtime.disconnect();
  }
});

test('the 2026 card survives the migration untouched', async () => {
  const { data: squares, error } = await partner.from('squares').select('*').eq('board_id', boardId).order('position');
  assert.ifError(error);
  assert.equal(squares.length, 25);
  assert.equal(squares.filter((s) => s.status === 'completed').length, 4);
  assert.equal(squares.filter((s) => s.status === 'filled').length, 21);
  assert.equal(squares[20].completed_at, '2026-01-01');
  assert.equal(squares[20].vibe_rating, 5);
  assert.equal(squares[6].title, 'Karaoke night \u{1F3A4} no backing out now');
  assert.ok(squares.every((s) => s.is_surprise === false && s.is_free === false && s.revealed_at === null && s.carried_from === null));

  const { data: photos } = await partner.from('photos').select('*').eq('board_id', boardId);
  assert.equal(photos.length, 3);
  const { data: signed, error: signError } = await partner.storage.from('date_bingo_photos').createSignedUrl(photos[0].storage_path, 60);
  assert.ifError(signError);
  const res = await fetch(signed.signedUrl);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');

  const { data: board } = await partner.from('boards').select('*').eq('id', boardId).single();
  assert.equal(board.year, 2026);
  assert.equal(board.previous_board_id, null);
  assert.ok(board.released_at, 'existing cards count as already handed over');
  assert.equal(board.opened_at, null);
});

test('calls the 2026 app makes still work', async () => {
  // getUserBoard()
  const { data: membership, error: e1 } = await lateJoiner.from('board_members').select('board_id, boards(*)').limit(1).maybeSingle();
  assert.ifError(e1);
  assert.equal(membership.boards.id, boardId);

  // updateSquare() / completeSquare()
  const { data: sq } = await lateJoiner.from('squares').select('id, title').eq('board_id', boardId).eq('position', 3).single();
  assert.ifError((await lateJoiner.from('squares').update({ title: 'Drive-in movie', status: 'filled' }).eq('id', sq.id)).error);

  // updateBoard()
  assert.ifError((await lateJoiner.from('boards').update({ person_a: 'Ashley', person_b: 'Jeff', board_title: '2026 Date Bingo' }).eq('id', boardId)).error);

  // createBoard() with the old three named arguments
  const device = await freshDevice();
  const { data: newId, error: e2 } = await device.client.rpc('create_board_with_squares', {
    p_person_a: 'Ashley',
    p_person_b: 'Jeff',
    p_board_title: '2026 Date Bingo',
  });
  assert.ifError(e2);
  const { count } = await device.client.from('squares').select('*', { count: 'exact', head: true }).eq('board_id', newId);
  assert.equal(count, 25);
  // That app only knows 2026 and says so in the title: its card is a 2026 card, whenever it is made.
  const { data: made } = await device.client.from('boards').select('year, board_title').eq('id', newId).single();
  assert.equal(made.year, 2026);
});

test('outsiders are kept out', async () => {
  const { data: squares } = await outsider.from('squares').select('id').eq('board_id', boardId);
  assert.equal(squares.length, 0);

  // The old hole: add yourself to a card whose id you know.
  const { data: me } = await outsider.auth.getUser();
  const { error: selfAdd } = await outsider.from('board_members').insert({ board_id: boardId, user_id: me.user.id });
  assert.ok(selfAdd, 'direct membership insert must be refused');
  const { data: still } = await outsider.from('squares').select('id').eq('board_id', boardId);
  assert.equal(still.length, 0);

  const { error: directBoard } = await outsider.from('boards').insert({ couple_code: 'aaaa-bbbb-cccc-dddd' });
  assert.ok(directBoard, 'direct board insert must be refused');

  // Members cannot repoint a card at someone else's history or pick their own code.
  const own = seed.orphans[0].boardId;
  const { error: repoint } = await outsider.from('boards').update({ previous_board_id: boardId }).eq('id', own);
  assert.ok(repoint, 'previous_board_id is not client-writable');
  const { error: weakCode } = await outsider.from('boards').update({ couple_code: 'aaaa-aaaa-aaaa-aaaa' }).eq('id', own);
  assert.ok(weakCode, 'couple_code is not client-writable');

  const { error: wrongCode } = await outsider.rpc('join_board_by_code', { p_couple_code: 'zzzz-zzzz-zzzz-zzzz' });
  assert.match(wrongCode.message, /Invalid couple code/);

  // A photo record on their own card cannot point at a square on someone else's.
  const theirSquare = sql(`select id from public.squares where board_id = '${boardId}' and position = 0`);
  const { error: crossCard } = await outsider.from('photos').insert({ board_id: own, square_id: theirSquare, storage_path: `${own}/x/y`, mime: 'image/jpeg', bytes: 1 });
  assert.ok(crossCard, 'a photo must belong to a square on the same card');
});

test('one visitor cannot fill the database', async () => {
  const visitor = await freshDevice();
  const made = [];
  for (let i = 0; i < 5; i++) {
    const { data, error } = await visitor.client.rpc('create_board_with_squares', { p_person_a: 'A', p_person_b: 'B', p_year: 2040 + i });
    assert.ifError(error);
    made.push(data);
  }
  const { error: sixth } = await visitor.client.rpc('create_board_with_squares', { p_person_a: 'A', p_person_b: 'B', p_year: 2046 });
  assert.match(sixth.message, /too many cards/);

  // Names and titles are cut to size on the way in, and cannot be stretched afterwards.
  const other = await freshDevice();
  const { data: long } = await other.client.rpc('create_board_with_squares', { p_person_a: 'x'.repeat(5000), p_person_b: 'B', p_board_title: 'y'.repeat(5000), p_year: 2050 });
  const { data: cut } = await other.client.from('boards').select('person_a, board_title').eq('id', long).single();
  assert.equal(cut.person_a.length, 60);
  assert.equal(cut.board_title.length, 120);
  assert.ok((await other.client.from('boards').update({ person_a: 'x'.repeat(61) }).eq('id', long)).error);

  const { data: sq } = await other.client.from('squares').select('id').eq('board_id', long).eq('position', 0).single();
  assert.ok((await other.client.from('squares').update({ title: 'x'.repeat(201) }).eq('id', sq.id)).error);
  assert.ok((await other.client.from('squares').update({ description: 'x'.repeat(4001) }).eq('id', sq.id)).error);
  assert.ok((await other.client.from('squares').update({ tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }).eq('id', sq.id)).error);
  // What the app itself allows fits with room to spare.
  assert.ifError((await other.client.from('squares').update({ title: 'x'.repeat(60), teaser: 'x'.repeat(80), description: 'x'.repeat(600), date_notes: 'x'.repeat(4000), line_a: 'x'.repeat(160), tags: ['a', 'b', 'c', 'd', 'e', 'f'] }).eq('id', sq.id)).error);
});

test('signed-out callers can only send a heartbeat', async () => {
  const anon = bare();
  const { error: create } = await anon.rpc('create_board_with_squares', {});
  assert.ok(create, 'anon must not create cards');
  const { error: join } = await anon.rpc('join_board_by_code', { p_couple_code: seed.coupleCode });
  assert.ok(join, 'anon must not join cards');
  const { error: gen } = await anon.rpc('generate_couple_code');
  assert.ok(gen, 'code generator is not exposed');

  const { data: beat, error: beatError } = await anon.rpc('heartbeat');
  assert.ifError(beatError);
  assert.ok(new Date(beat).getTime() > Date.now() - 60_000);
  const { data: rows } = await anon.from('app_heartbeat').select('*');
  assert.equal((rows ?? []).length, 0, 'the heartbeat table itself is not readable');

  // Reading the tables signed out is an empty answer, not an error: the live-sync
  // service checks every change as every listener, and one error there silences everyone.
  for (const table of ['boards', 'squares', 'photos', 'prizes']) {
    const { data, error } = await anon.from(table).select('*').limit(1);
    assert.ifError(error);
    assert.equal(data.length, 0);
  }
  // Nobody who comes in through the API may empty a table.
  const rights = sql(`select string_agg(distinct privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') and table_name in ('boards', 'board_members', 'squares', 'photos', 'prizes', 'app_heartbeat')`);
  assert.equal(rights, 'DELETE,INSERT,SELECT,UPDATE');
});

test('couple codes are well formed and unpredictable enough', () => {
  const codes = sql("select string_agg(public.generate_couple_code(), ',') from generate_series(1, 400)").split(',');
  assert.equal(new Set(codes).size, 400);
  for (const c of codes) assert.match(c, /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$/);
  const counts = {};
  for (const ch of codes.join('').replaceAll('-', '')) counts[ch] = (counts[ch] ?? 0) + 1;
  assert.equal(Object.keys(counts).length, 31);
  const values = Object.values(counts);
  // 6,400 characters over 31 symbols: about 206 each. A skewed generator would blow far past this.
  assert.ok(Math.max(...values) < 290 && Math.min(...values) > 130, JSON.stringify(counts));
});

let nextId;

test('next year starts as a surprise: only the person preparing it can see it', async () => {
  // Jeff's phone knows which person it is before the card is started.
  assert.ifError((await creator.rpc('set_my_persona', { p_board_id: boardId, p_persona: 'b' })).error);

  const { data: old } = await creator.from('squares').select('id, position, title, tags, teaser').eq('board_id', boardId).order('position');
  const carry = [
    { square_id: old[0].id, position: 7 },
    { square_id: old[6].id, position: 0 },
    { square_id: old[24].id, position: 24 },
    { square_id: old[5].id, position: 24 }, // duplicate position: one wins, no error
    { square_id: old[2].id, position: 99 }, // out of range: ignored
    { square_id: old[3].id, position: 12 }, // the free space: ignored
  ];
  const { data: id, error } = await creator.rpc('start_next_year', { p_board_id: boardId, p_carry: carry });
  assert.ifError(error);
  nextId = id;

  const { data: board } = await creator.from('boards').select('*').eq('id', id).single();
  assert.equal(board.year, 2027);
  assert.equal(board.board_title, '2027 Date Bingo');
  assert.equal(board.previous_board_id, boardId);
  assert.equal(board.person_a, 'Ashley');
  assert.equal(board.released_at, null);
  assert.equal(board.given_by, 'b');
  assert.notEqual(board.couple_code, seed.coupleCode);

  const { data: squares } = await creator.from('squares').select('*').eq('board_id', id).order('position');
  assert.equal(squares.length, 25);
  assert.equal(squares[7].title, old[0].title);
  assert.equal(squares[7].teaser, old[0].teaser);
  assert.deepEqual(squares[7].tags, old[0].tags);
  assert.equal(squares[7].status, 'filled');
  assert.equal(squares[7].carried_from, old[0].id);
  assert.equal(squares[0].title, old[6].title);
  assert.ok([old[24].title, old[5].title].includes(squares[24].title));
  assert.equal(squares[12].is_free, true);
  assert.equal(squares[12].title, 'Free space');
  assert.equal(squares[12].carried_from, null);
  assert.equal(squares.filter((s) => s.is_free).length, 1);
  assert.equal(squares.filter((s) => s.status === 'filled').length, 4);
  assert.equal(squares.filter((s) => s.status === 'empty').length, 21);

  // Nobody else can see it yet, by any route. They can tell that next year has been
  // started (so their phone stops offering to start it), and nothing more.
  const { data: hidden } = await partner.from('boards').select('id').eq('id', id);
  assert.equal(hidden.length, 0);
  const { data: lastYear } = await partner.from('boards').select('next_started_at, archived_at').eq('id', boardId).single();
  assert.ok(lastYear.next_started_at);
  assert.equal(lastYear.archived_at, null, 'last year is not kept until the new card is given');
  const { data: hiddenSquares } = await partner.from('squares').select('id').eq('board_id', id);
  assert.equal(hiddenSquares.length, 0);
  await partner.rpc('sync_my_cards');
  const { data: afterSync } = await partner.from('boards').select('year').order('year');
  assert.deepEqual(afterSync.map((b) => b.year), [2026]);
  const { error: peek } = await partner.rpc('start_next_year', { p_board_id: boardId });
  assert.match(peek.message, /already being prepared/);
  const stranger = await freshDevice();
  await stranger.client.rpc('join_board_by_code', { p_couple_code: seed.coupleCode, p_all_years: true });
  const { data: strangerBoards } = await stranger.client.from('boards').select('year');
  assert.deepEqual(strangerBoards.map((b) => b.year), [2026]);

  // The 2026 card is unchanged.
  const { data: after } = await partner.from('squares').select('id, title, status').eq('board_id', boardId).order('position');
  assert.equal(after.filter((s) => s.status === 'completed').length, 4);
  assert.equal(after[0].title, old[0].title);
});

test("the giver's other phone can bring the unfinished card over; nobody else can", async () => {
  // Jeff opens the app somewhere else (Safari and a Home Screen app are separate phones
  // to the web): a new sign-in, joined with last year's code.
  const second = await freshDevice();
  assert.ifError((await second.client.rpc('join_board_by_code', { p_couple_code: seed.coupleCode, p_all_years: true })).error);
  const { data: lastYear } = await second.client.from('boards').select('next_started_at, next_started_by').eq('id', boardId).single();
  assert.ok(lastYear.next_started_at);
  assert.equal(lastYear.next_started_by, 'b');

  // Until the phone says whose it is, there is nothing for it.
  const { error: nobody } = await second.client.rpc('claim_prepared_card', { p_board_id: boardId });
  assert.match(nobody.message, /no card to bring over/);

  // Ashley's phone is told the same, and still sees nothing.
  assert.ifError((await partner.rpc('set_my_persona', { p_board_id: boardId, p_persona: 'a' })).error);
  const { error: notHers } = await partner.rpc('claim_prepared_card', { p_board_id: boardId });
  assert.match(notHers.message, /no card to bring over/);
  const { data: stillHidden } = await partner.from('boards').select('id').eq('id', nextId);
  assert.equal(stillHidden.length, 0);

  // Someone who is not on last year's card is not even asked.
  const stranger = await freshDevice();
  const { error: no } = await stranger.client.rpc('claim_prepared_card', { p_board_id: boardId });
  assert.match(no.message, /Not authorized/);

  // Jeff's other phone says it is Jeff's, and gets the card with everything on it.
  assert.ifError((await second.client.rpc('set_my_persona', { p_board_id: boardId, p_persona: 'b' })).error);
  const { data: claimed, error } = await second.client.rpc('claim_prepared_card', { p_board_id: boardId });
  assert.ifError(error);
  assert.equal(claimed, nextId);
  const { data: mine } = await second.client.from('squares').select('id').eq('board_id', nextId);
  assert.equal(mine.length, 25);
  const { data: me } = await second.client.from('board_members').select('persona').eq('board_id', nextId).eq('user_id', second.userId).single();
  assert.equal(me.persona, 'b');
  // Asking twice is harmless.
  assert.equal((await second.client.rpc('claim_prepared_card', { p_board_id: boardId })).data, nextId);
});

test('a gift needs to know who it is from', async () => {
  const couple = await freshDevice();
  const { data: card } = await couple.client.rpc('create_board_with_squares', { p_person_a: 'Ana', p_person_b: 'Ben', p_year: 2031, p_free_space: true });
  const { error: whose } = await couple.client.rpc('start_next_year', { p_board_id: card, p_as_gift: true });
  assert.match(whose.message, /whose phone this is first/);
  // Made together needs no giver.
  const { data: together, error } = await couple.client.rpc('start_next_year', { p_board_id: card, p_as_gift: false });
  assert.ifError(error);
  const { data: both } = await couple.client.from('boards').select('released_at, given_by, year').eq('id', together).single();
  assert.ok(both.released_at);
  assert.equal(both.given_by, null);
  assert.equal(both.year, 2032);
  // Calling give on a card both people already have changes nothing.
  assert.ifError((await couple.client.rpc('set_my_persona', { p_board_id: together, p_persona: 'a' })).error);
  assert.ifError((await couple.client.rpc('give_board', { p_board_id: together })).error);
  assert.ifError((await couple.client.rpc('give_board', { p_board_id: card })).error);
  const { data: after } = await couple.client.from('boards').select('given_by').in('id', [card, together]);
  assert.deepEqual(after.map((b) => b.given_by), [null, null]);
});

test('the person preparing it can write a dedication, and a second phone can help with the new code', async () => {
  assert.ifError((await creator.from('boards').update({ dedication: 'More of these, with you.' }).eq('id', nextId)).error);
  const { error: tooLong } = await creator.from('boards').update({ dedication: 'x'.repeat(401) }).eq('id', nextId);
  assert.ok(tooLong);
  // The hand-over itself is not a plain column write.
  const { error: selfRelease } = await creator.from('boards').update({ released_at: new Date().toISOString() }).eq('id', nextId);
  assert.ok(selfRelease, 'released_at only changes through give_board');

  const { data: b27 } = await creator.from('boards').select('couple_code').eq('id', nextId).single();
  const second = await freshDevice();
  assert.ifError((await second.client.rpc('join_board_by_code', { p_couple_code: b27.couple_code, p_all_years: true })).error);
  const { data: boards } = await second.client.from('boards').select('year').order('year');
  assert.deepEqual(boards.map((b) => b.year), [2026, 2027], 'the 2027 code opens 2027 and the released years before it');
});

test('giving the card puts it on every phone from last year', async () => {
  const { data: at, error } = await creator.rpc('give_board', { p_board_id: nextId });
  assert.ifError(error);
  assert.ok(new Date(at).getTime() > Date.now() - 60_000);
  const { data: again } = await creator.rpc('give_board', { p_board_id: nextId });
  assert.equal(new Date(again).getTime(), new Date(at).getTime(), 'giving twice keeps the first moment');

  // Giving adds nobody by itself: a phone still running the 2026 app keeps seeing one card.
  const { data: notYet } = await partner.from('boards').select('year').order('year');
  assert.deepEqual(notYet.map((b) => b.year), [2026]);
  // What it does see is that last year's card is now kept, which is the new app's cue to ask.
  const { data: nudge } = await partner.from('boards').select('archived_at, next_started_at').eq('id', boardId).single();
  assert.ok(nudge.archived_at);
  assert.ok(nudge.next_started_at);

  // The new app asks when it opens, and gets the card.
  const { data: synced, error: syncError } = await partner.rpc('sync_my_cards');
  assert.ifError(syncError);
  assert.equal(synced.length, 2);
  const { data: boards } = await partner.from('boards').select('id, year, released_at, given_by, dedication').order('year');
  assert.deepEqual(boards.map((b) => b.year), [2026, 2027]);
  assert.equal(boards[1].given_by, 'b');
  assert.equal(boards[1].dedication, 'More of these, with you.');
  const { data: mine } = await partner.from('board_members').select('board_id, persona').eq('board_id', nextId);
  assert.ok(mine.length >= 1);
  await lateJoiner.rpc('sync_my_cards');

  const { error: outsiderGive } = await outsider.rpc('give_board', { p_board_id: nextId });
  assert.ok(outsiderGive);

  const { data: opened, error: openError } = await partner.rpc('mark_board_opened', { p_board_id: nextId });
  assert.ifError(openError);
  const { data: openedAgain } = await lateJoiner.rpc('mark_board_opened', { p_board_id: nextId });
  assert.equal(new Date(openedAgain).getTime(), new Date(opened).getTime(), 'the first opening is the one that is kept');

  // The line it was opened with stays, whoever tries to change it.
  const { error: reword } = await partner.from('boards').update({ dedication: null }).eq('id', nextId);
  assert.match(reword.message, /has been opened/);
  const { error: rewordByGiver } = await creator.from('boards').update({ dedication: 'Something else.' }).eq('id', nextId);
  assert.match(rewordByGiver.message, /has been opened/);
  const { data: line } = await partner.from('boards').select('dedication').eq('id', nextId).single();
  assert.equal(line.dedication, 'More of these, with you.');
  // Renaming the card is still fine.
  assert.ifError((await partner.from('boards').update({ board_title: '2027 Date Bingo' }).eq('id', nextId)).error);
});

test('a kept card can gain memories but cannot be wiped', async () => {
  const { data: b26 } = await partner.from('boards').select('archived_at').eq('id', boardId).single();
  assert.ok(b26.archived_at, 'giving next year\'s card makes last year\'s a keepsake');

  const { data: squares } = await partner.from('squares').select('*').eq('board_id', boardId).order('position');
  const { data: photosBefore } = await partner.from('photos').select('*').eq('board_id', boardId);
  assert.equal(photosBefore.length, 3);

  // Exactly what the 2026 app's "Reset Board" does, step by step.
  const { data: removed } = await partner.storage.from('date_bingo_photos').remove(photosBefore.map((p) => p.storage_path));
  assert.equal((removed ?? []).length, 0, 'stored files of a kept card are not deleted');
  const { error: rowsError } = await partner.from('photos').delete().eq('board_id', boardId);
  assert.ok(rowsError, 'photo records of a kept card are not deleted');
  const { error: wipeError } = await partner.from('squares').update({
    title: null, teaser: null, description: null, tags: [], status: 'empty', completed_at: null, date_notes: null, vibe_rating: null,
  }).eq('board_id', boardId);
  assert.ok(wipeError, 'ideas on a kept card are not blanked');
  assert.match(wipeError.message, /kept/);

  const { data: after } = await partner.from('squares').select('*').eq('board_id', boardId).order('position');
  assert.deepEqual(after.map((s) => [s.title, s.status, s.completed_at, s.date_notes]), squares.map((s) => [s.title, s.status, s.completed_at, s.date_notes]));
  const { data: photosAfter } = await partner.from('photos').select('*').eq('board_id', boardId);
  assert.equal(photosAfter.length, 3);
  const { data: signed } = await partner.storage.from('date_bingo_photos').createSignedUrl(photosAfter[0].storage_path, 60);
  assert.equal((await fetch(signed.signedUrl)).status, 200, 'the photo file is still there');

  // Rewriting an idea is refused; remembering more about it is welcome.
  const { error: rewrite } = await partner.from('squares').update({ title: 'Something else' }).eq('id', squares[5].id);
  assert.ok(rewrite);
  assert.ifError((await partner.from('squares').update({ status: 'completed', completed_at: '2026-10-17', line_a: 'We did do this one.' }).eq('id', squares[5].id)).error);
  assert.ifError((await partner.from('squares').update({ date_notes: 'Your bowl is still the good one.', vibe_rating: 5 }).eq('id', squares[1].id)).error);
  assert.ifError((await partner.from('squares').update({ status: 'filled', completed_at: null }).eq('id', squares[5].id)).error);
  // Sending the unchanged title along with a memory is fine.
  assert.ifError((await partner.from('squares').update({ title: squares[1].title, vibe_rating: 5 }).eq('id', squares[1].id)).error);

  const bytes = readFileSync(join(here, 'fixtures', 'photo-5.jpg'));
  const path = `${boardId}/${squares[1].id}/${crypto.randomUUID()}`;
  assert.ifError((await partner.storage.from('date_bingo_photos').upload(path, bytes, { contentType: 'image/jpeg' })).error);
  const { data: added, error: addError } = await partner.from('photos').insert({
    board_id: boardId, square_id: squares[1].id, storage_path: path, mime: 'image/jpeg', bytes: bytes.length,
  }).select().single();
  assert.ifError(addError);
  assert.ok(added.id);

  // One statement that changes many squares of a kept card is a wipe, even if it leaves
  // the ideas alone. The apps only ever change one square at a time.
  const { error: sweep } = await partner.from('squares').update({ status: 'filled', completed_at: null, date_notes: null, vibe_rating: null, line_a: null, line_b: null }).eq('board_id', boardId);
  assert.match(sweep.message, /one at a time/);
  const { data: untouched } = await partner.from('squares').select('status').eq('board_id', boardId);
  assert.equal(untouched.filter((s) => s.status === 'completed').length, 4);

  // This year's card is not kept: its photos and ideas stay fully editable.
  const { data: sq27 } = await partner.from('squares').select('id').eq('board_id', nextId).eq('position', 0).single();
  assert.ifError((await partner.from('squares').update({ title: 'Rewritten for 2027' }).eq('id', sq27.id)).error);
});

test('envelopes: members write and open them, nobody else sees them', async () => {
  const { error: sealError } = await creator.from('prizes').upsert({
    board_id: nextId, rung: 'first', giver: 'b', text: 'Breakfast in bed, my treat.', sealed_at: new Date().toISOString(),
  });
  assert.ifError(sealError);
  assert.ifError((await partner.from('prizes').upsert({ board_id: nextId, rung: 'three', giver: 'a', text: 'I plan the next one.' })).error);
  const { error: badRung } = await partner.from('prizes').upsert({ board_id: nextId, rung: 'bonus', text: 'x' });
  assert.ok(badRung);
  assert.ifError((await partner.from('prizes').update({ opened_at: new Date().toISOString() }).eq('board_id', nextId).eq('rung', 'first')).error);

  const { data: mine } = await partner.from('prizes').select('rung, giver, opened_at').eq('board_id', nextId).order('rung');
  assert.deepEqual(mine.map((p) => p.rung), ['first', 'three']);
  assert.ok(mine[0].opened_at);

  const { data: theirs } = await outsider.from('prizes').select('*').eq('board_id', nextId);
  assert.equal(theirs.length, 0);
  const { error: outsiderWrite } = await outsider.from('prizes').upsert({ board_id: nextId, rung: 'line', text: 'nope' });
  assert.ok(outsiderWrite);
});

test('starting next year twice gives the same card', async () => {
  const { data: again, error } = await lateJoiner.rpc('start_next_year', { p_board_id: boardId, p_carry: [] });
  assert.ifError(error);
  assert.equal(again, nextId);
  const { data: boards } = await lateJoiner.from('boards').select('id, year').order('year');
  assert.deepEqual(boards.map((b) => b.year), [2026, 2027]);
  const { error: outsiderError } = await outsider.rpc('start_next_year', { p_board_id: boardId });
  assert.ok(outsiderError, 'non-members cannot start next year');
});

test('codes: sloppy typing works, the new app gets every year, the old app gets one card', async () => {
  const device = await freshDevice();
  const sloppy = `  ${seed.coupleCode.toUpperCase().replaceAll('-', ' ')} `;
  const { data: joined, error } = await device.client.rpc('join_board_by_code', { p_couple_code: sloppy, p_all_years: true });
  assert.ifError(error);
  assert.equal(joined, boardId);
  const { data: boards } = await device.client.from('boards').select('year').order('year');
  assert.deepEqual(boards.map((b) => b.year), [2026, 2027]);

  // The 2026 build calls it with one argument and must keep seeing a single card.
  const oldApp = await freshDevice();
  assert.ifError((await oldApp.client.rpc('join_board_by_code', { p_couple_code: seed.coupleCode })).error);
  const { data: oldBoards } = await oldApp.client.from('boards').select('year');
  assert.deepEqual(oldBoards.map((b) => b.year), [2026]);
  // ...until that phone gets the new build, which syncs on launch.
  const { data: synced, error: syncError } = await oldApp.client.rpc('sync_my_cards');
  assert.ifError(syncError);
  assert.equal(synced.length, 2);
});

test('a brand-new couple can start with a free space', async () => {
  const device = await freshDevice();
  const { data: id, error } = await device.client.rpc('create_board_with_squares', {
    p_person_a: 'Sam', p_person_b: 'Alex', p_year: 2027, p_free_space: true,
  });
  assert.ifError(error);
  const { data: board } = await device.client.from('boards').select('*').eq('id', id).single();
  assert.equal(board.board_title, '2027 Date Bingo');
  assert.ok(board.released_at);
  const { data: squares } = await device.client.from('squares').select('position, is_free, status').eq('board_id', id).order('position');
  assert.equal(squares[12].is_free, true);
  assert.equal(squares.filter((s) => s.is_free).length, 1);
});

test('persona is remembered on every year', async () => {
  assert.ifError((await partner.rpc('set_my_persona', { p_board_id: nextId, p_persona: 'a' })).error);
  const { data: me } = await partner.auth.getUser();
  const { data: rows } = await partner.from('board_members').select('board_id, persona').eq('user_id', me.user.id);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => r.persona === 'a'));
  const { error: bad } = await partner.rpc('set_my_persona', { p_board_id: nextId, p_persona: 'c' });
  assert.ok(bad);
  const { error: notMine } = await outsider.rpc('set_my_persona', { p_board_id: nextId, p_persona: 'a' });
  assert.ok(notMine);
});

test('surprise, plan, lines and up-next fields are writable by members', async () => {
  const { data: sq } = await creator.from('squares').select('id').eq('board_id', nextId).eq('position', 1).single();
  const { error } = await creator.from('squares').update({
    title: 'Secret thing', teaser: 'Wear shoes you can run in', status: 'filled',
    is_surprise: true, author: 'b', planned_for: '2027-02-14',
  }).eq('id', sq.id);
  assert.ifError(error);
  const { error: badAuthor } = await creator.from('squares').update({ author: 'x' }).eq('id', sq.id);
  assert.ok(badAuthor);
  assert.ifError((await partner.from('squares').update({ revealed_at: new Date().toISOString(), line_a: 'I guessed it.' }).eq('id', sq.id)).error);
  assert.ifError((await creator.from('squares').update({ line_b: 'You did not.' }).eq('id', sq.id)).error);

  assert.ifError((await partner.from('boards').update({ up_next_square_id: sq.id, up_next_at: new Date().toISOString() }).eq('id', nextId)).error);
  const { data: board } = await creator.from('boards').select('up_next_square_id, updated_at, created_at').eq('id', nextId).single();
  assert.equal(board.up_next_square_id, sq.id);
  assert.ok(new Date(board.updated_at) > new Date(board.created_at));
});

test('photo uploads: thumbnails work, junk is refused', async () => {
  const { data: sq } = await partner.from('squares').select('id').eq('board_id', nextId).eq('position', 4).single();
  const bytes = readFileSync(join(here, 'fixtures', 'photo-4.jpg'));
  const id = crypto.randomUUID();
  const path = `${nextId}/${sq.id}/${id}`;
  assert.ifError((await partner.storage.from('date_bingo_photos').upload(path, bytes, { contentType: 'image/jpeg' })).error);
  assert.ifError((await partner.storage.from('date_bingo_photos').upload(`${path}_t`, bytes.subarray(0, 2000), { contentType: 'image/jpeg' })).error);
  const { data: row, error } = await partner.from('photos').insert({
    board_id: nextId, square_id: sq.id, storage_path: path, thumb_path: `${path}_t`, mime: 'image/jpeg', bytes: bytes.length, width: 1600, height: 1200,
  }).select().single();
  assert.ifError(error);
  await creator.from('photos').update({ storage_path: 'elsewhere' }).eq('id', row.id);
  const { data: unchanged } = await creator.from('photos').select('storage_path').eq('id', row.id).single();
  assert.equal(unchanged.storage_path, path, 'photo rows cannot be repointed');

  const { error: wrongType } = await partner.storage.from('date_bingo_photos').upload(`${path}_x`, Buffer.from('<svg/>'), { contentType: 'image/svg+xml' });
  assert.ok(wrongType, 'non-photo types are refused');
  const { error: tooBig } = await partner.storage.from('date_bingo_photos').upload(`${path}_big`, Buffer.alloc(6 * 1024 * 1024), { contentType: 'image/jpeg' });
  assert.ok(tooBig, 'files over 5 MB are refused');
  const { error: outsiderUpload } = await outsider.storage.from('date_bingo_photos').upload(`${path}_o`, bytes, { contentType: 'image/jpeg' });
  assert.ok(outsiderUpload, 'outsiders cannot upload into the card');

  await partner.storage.from('date_bingo_photos').remove([path, `${path}_t`]);
  await partner.from('photos').delete().eq('id', row.id);
  const { data: gone } = await partner.from('photos').select('id').eq('id', row.id);
  assert.equal(gone.length, 0, 'photos on the current card can be removed');
});

test('live sync reaches members and nobody else', async () => {
  const received = { member: [], outsider: [] };
  // "SUBSCRIBED" only means the socket joined; the database side of the subscription
  // confirms separately, and a change made before that is not delivered.
  const open = (client, name, sink) => new Promise((resolve) => {
    const timer = setTimeout(resolve, 8000);
    client.channel(`cards:${name}-${nextId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'squares', filter: `board_id=in.(${boardId},${nextId})` }, (p) => sink.push(p.new?.title))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'boards' }, (p) => sink.push(`board:${p.new?.year}`))
      .on('system', {}, (m) => {
        if (m.extension === 'postgres_changes' && m.status === 'ok') {
          clearTimeout(timer);
          resolve();
        }
      })
      .subscribe();
  });
  await open(partner, 'member', received.member);
  await open(outsider, 'outsider', received.outsider);
  await new Promise((r) => setTimeout(r, 300));

  const { data: sq } = await creator.from('squares').select('id').eq('board_id', nextId).eq('position', 2).single();
  await creator.from('squares').update({ title: 'Live from the other phone', status: 'filled' }).eq('id', sq.id);
  assert.ifError((await creator.from('boards').update({ up_next_square_id: sq.id, up_next_at: new Date().toISOString() }).eq('id', nextId)).error);
  await new Promise((r) => setTimeout(r, 2500));

  // Changes committed just before subscribing can arrive too, so look for ours rather than for an exact list.
  assert.ok(received.member.includes('Live from the other phone'), JSON.stringify(received.member));
  assert.ok(received.member.includes('board:2027'), JSON.stringify(received.member));
  assert.deepEqual(received.outsider, []);
  await partner.removeAllChannels();
  await outsider.removeAllChannels();
});

test('a new code locks out the old link on every year', async () => {
  const { data: fresh, error } = await creator.rpc('regenerate_couple_code', { p_board_id: nextId });
  assert.ifError(error);
  assert.match(fresh, /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/);
  const { data: boards } = await creator.from('boards').select('id, couple_code');
  assert.ok(boards.every((b) => b.couple_code !== seed.coupleCode));
  assert.equal(boards.find((b) => b.id === nextId).couple_code, fresh);

  const device = await freshDevice();
  const { error: oldCode } = await device.client.rpc('join_board_by_code', { p_couple_code: seed.coupleCode });
  assert.match(oldCode.message, /Invalid couple code/);
  assert.ifError((await device.client.rpc('join_board_by_code', { p_couple_code: fresh })).error);
  const { error: notMember } = await outsider.rpc('regenerate_couple_code', { p_board_id: nextId });
  assert.ok(notMember);
});

test('the migration can be applied again without changing anything', () => {
  const fingerprint = () => sql(`
    select md5(string_agg(t, '|' order by t)) from (
      select 'b:' || id || couple_code || board_title || year || coalesce(previous_board_id::text, '') as t from public.boards
      union all select 's:' || id || coalesce(title, '') || status || coalesce(completed_at::text, '') || coalesce(carried_from::text, '') from public.squares
      union all select 'p:' || id || storage_path from public.photos
      union all select 'm:' || board_id || user_id || coalesce(persona, '') from public.board_members
    ) x`);
  const before_ = fingerprint();
  for (const f of ['20261223171938_2027_edition.sql']) {
    execFileSync('psql', [DB_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-1', '-f', join(here, '..', 'supabase', 'migrations', f)], { stdio: 'pipe' });
  }
  assert.equal(fingerprint(), before_);
  assert.equal(sql("select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'"), '4');
});
