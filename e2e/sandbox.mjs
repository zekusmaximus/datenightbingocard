// Makes a private couple on the local stack for trying things in a browser: two phones
// ("jeff" is person b, "ashley" is person a), a lived-in 2026 card, and optionally the
// 2027 card. Each run is independent of every other, so several people or tools can
// work at once without touching each other's data.
//
//   node e2e/sandbox.mjs --name=mine --stage=played
//
// stages:  2026      only last year's card (what the app looks like before anyone starts 2027)
//          prepared  2027 started by jeff as a gift, not handed over yet
//          given     handed over; ashley has not opened it
//          played    opened, a few dates daubed with photos, something up next
//
// Writes e2e/.state/sandbox-<name>.json with the two sessions and the card ids.
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).split('=').slice(1).join('=');
const name = arg('name', 'default');
const stage = arg('stage', 'played');

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
async function device() {
  const client = createClient(URL_, KEY, { auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return { client, session: data.session };
}
const ok = (label, { error }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
};

const IDEAS_2026 = [
  ['Sunrise hike, diner after', 'Bring the good thermos', '', ['outdoors', 'morning']],
  ['Pottery wheel class', 'Yes, like the movie', 'Two hours.', ['creative', 'class']],
  ['Pho run', 'The place by the lake', 'Order the large and split the spring rolls. Sit by the window.', ['food', 'cozy', 'cheap']],
  ['Drive-in movie', '', '', ['movies']],
  ['Farmers market haul', 'Cook what we find', 'Ten dollars each, no list. Whoever finds the strangest vegetable picks the recipe.', ['food', 'home', 'weekend']],
  ['Thrift store outfit swap', '', '', ['silly', 'cheap']],
  ['Karaoke night \u{1F3A4} no backing out now', '', '', ['music', 'loud', 'friends']],
  ['Bookstore browse', 'Pick a book for each other', '', ['cozy', 'slow', 'cheap']],
  ['Mini golf', 'Loser buys ice cream', '', ['games', 'outdoors']],
  ['Cook a three-course meal', 'One course each plus one', '', ['home']],
  ['Botanical gardens', '', '', ['outdoors', 'slow']],
  ['Comedy club', '', '', ['night']],
  ['Stargazing picnic', 'Clear', '', ['outdoors', 'night', 'free']],
  ['Board game cafe', 'Something new to us', 'Ask the staff to teach us one we have never heard of.', ['games', 'cozy']],
  ['Dance lesson', '', '', ['class']],
  ['Brunch and museum', '', '', ['weekend']],
  ['Kayak the river', '', '', ['outdoors', 'summer']],
  ['Wine tasting', 'Take the train there', '', ['drinks']],
  ['Paint and sip', '', 'At home, with a tutorial.', ['creative', 'home']],
  ['Day trip with no plan whatsoever', '', '', ['adventure', 'car', 'weekend']],
  ['Fondue at home', '', 'Cheese, then choc.', ['home', 'winter']],
  ['Live jazz downtown', '', '', []],
  ['Ice skating', '', '', ['winter']],
  ['Beach day', '', '', ['summer']],
  ['Escape room', '', '', ['games', 'friends']],
];
const DONE_2026 = {
  20: { completed_at: '2026-01-01', vibe_rating: 5, date_notes: 'We burned the first pot and started over. Ate it on the floor by the tree at midnight. Best start to a year.' },
  10: { completed_at: '2026-03-21', vibe_rating: 3, date_notes: 'Too early for most of the blooms, but the greenhouse was warm.' },
  1: { completed_at: '2026-08-30', vibe_rating: 5, date_notes: 'Her bowl is the good one.' },
  14: { completed_at: '2026-08-30', vibe_rating: 4, date_notes: '' },
};
const PHOTOS_2026 = [[20, 'photo-1.jpg'], [10, 'photo-3.jpg'], [10, 'photo-2.jpg']];

async function uploadPhoto(client, boardId, squareId, file) {
  const bytes = readFileSync(join(here, 'fixtures', file));
  const path = `${boardId}/${squareId}/${crypto.randomUUID()}`;
  ok(`upload ${file}`, await client.storage.from('date_bingo_photos').upload(path, bytes, { contentType: 'image/jpeg' }));
  ok(`photo ${file}`, await client.from('photos').insert({ board_id: boardId, square_id: squareId, storage_path: path, mime: 'image/jpeg', bytes: bytes.length, width: 1600, height: 1200 }));
}

const jeff = await device();
const ashley = await device();

// --- 2026
const { data: boardId, error: createError } = await jeff.client.rpc('create_board_with_squares', {
  p_person_a: 'Ashley', p_person_b: 'Jeff', p_board_title: '2026 Date Bingo', p_year: 2026,
});
if (createError) throw createError;
const { data: board26 } = await jeff.client.from('boards').select('*').eq('id', boardId).single();
ok('join', await ashley.client.rpc('join_board_by_code', { p_couple_code: board26.couple_code, p_all_years: true }));
ok('persona jeff', await jeff.client.rpc('set_my_persona', { p_board_id: boardId, p_persona: 'b' }));
ok('persona ashley', await ashley.client.rpc('set_my_persona', { p_board_id: boardId, p_persona: 'a' }));

const { data: sq26 } = await jeff.client.from('squares').select('id, position').eq('board_id', boardId).order('position');
for (const sq of sq26) {
  const [title, teaser, description, tags] = IDEAS_2026[sq.position];
  const done = DONE_2026[sq.position];
  ok(`2026 square ${sq.position}`, await jeff.client.from('squares').update({
    title, teaser: teaser || null, description: description || null, tags,
    status: done ? 'completed' : 'filled',
    completed_at: done?.completed_at ?? null, date_notes: done?.date_notes || null, vibe_rating: done?.vibe_rating ?? null,
  }).eq('id', sq.id));
}
for (const [position, file] of PHOTOS_2026) {
  await uploadPhoto(ashley.client, boardId, sq26.find((s) => s.position === position).id, file);
}

const out = { name, stage, url: URL_, boardId, code2026: board26.couple_code, nextId: null, code2027: null };

// --- 2027
if (stage !== '2026') {
  const c = jeff.client;
  const { data: old } = await c.from('squares').select('id, position, status').eq('board_id', boardId).order('position');
  const open = old.filter((s) => s.status === 'filled');
  const targets = [0, 1, 4, 5, 8, 9, 15, 19, 23];
  const carry = targets.map((position, i) => ({ square_id: open[i].id, position }));
  const { data: nextId, error: startError } = await c.rpc('start_next_year', { p_board_id: boardId, p_carry: carry, p_as_gift: true });
  if (startError) throw startError;
  out.nextId = nextId;
  const { data: squares } = await c.from('squares').select('*').eq('board_id', nextId).order('position');
  const at = (p) => squares.find((s) => s.position === p);
  const write = (p, fields) => c.from('squares').update({ status: 'filled', author: 'b', ...fields }).eq('id', at(p).id);

  ok('w2', await write(2, { title: 'Cook a new cuisine', teaser: 'You pick the country', size: 'evening', tags: ['home', 'food'] }));
  ok('w6', await write(6, { title: 'Thrift flip', teaser: 'Ten dollars each', size: 'day', tags: ['silly'] }));
  ok('w7', await write(7, { title: 'Stargazing', teaser: 'Blankets, a flask, the hill behind the reservoir.', description: 'Wait for a clear night with no moon. Bring the big thermos and the star app. Phones away after ten minutes.', size: 'evening', tags: ['outdoors', 'free', 'after dark'] }));
  ok('w10', await write(10, { title: 'Museum late', teaser: 'Friday lates, then noodles.', size: 'evening', tags: ['art'] }));
  ok('w11', await write(11, { title: 'Ferry day trip', size: 'day', tags: ['outdoors'] }));
  ok('w13', await write(13, { title: 'Tasting menu', teaser: 'Somewhere with a view', size: 'evening', tags: ['food', 'splurge'] }));
  ok('w14', await write(14, { title: 'Board-game café', size: 'evening', tags: ['games'] }));
  ok('w17', await write(17, { title: 'Ice skating', size: 'evening', tags: ['winter'] }));
  ok('w18', await write(18, { title: 'Road trip, no map', size: 'weekend', tags: ['adventure'] }));
  ok('w21', await write(21, { title: 'Paint and sip', size: 'evening', tags: ['creative'] }));
  ok('w24', await write(24, { title: 'Pottery class, round two', size: 'day', tags: ['creative'] }));
  ok('s3', await write(3, { title: 'Hot air balloon at dawn', teaser: 'Bring a jumper. No heels.', is_surprise: true, size: 'day' }));
  ok('s16', await write(16, { title: 'The restaurant from our first date', teaser: 'You have been here before.', is_surprise: true, size: 'evening' }));
  ok('s22', await write(22, { title: 'Night train to the coast', teaser: 'Pack for one night.', is_surprise: true, size: 'weekend' }));
  // Square 20 stays blank.

  ok('dedication', await c.from('boards').update({ dedication: 'More of these, with you. Happy New Year.' }).eq('id', nextId));
  ok('prize first', await c.from('prizes').upsert({ board_id: nextId, rung: 'first', giver: 'b', text: 'Breakfast in bed, my treat.', sealed_at: new Date().toISOString() }));
  ok('prize line', await c.from('prizes').upsert({ board_id: nextId, rung: 'line', giver: 'b', text: 'A weekend away. You choose where.', sealed_at: new Date().toISOString() }));

  if (stage === 'given' || stage === 'played') {
    ok('give', await c.rpc('give_board', { p_board_id: nextId }));
    ok('sync', await ashley.client.rpc('sync_my_cards'));
  }
  if (stage === 'played') {
    const a = ashley.client;
    ok('opened', await a.rpc('mark_board_opened', { p_board_id: nextId }));
    const daub = (p, day, extra = {}) => a.from('squares').update({ status: 'completed', completed_at: day, ...extra }).eq('id', at(p).id);
    ok('d12', await daub(12, '2026-12-31', { line_a: 'Midnight on the balcony.', line_b: 'You cried at the ball drop.', vibe_rating: 5 }));
    ok('d6', await daub(6, '2027-01-16', { vibe_rating: 4, line_a: 'That jacket was a crime.' }));
    ok('d10', await daub(10, '2027-03-14', { vibe_rating: 4, line_a: 'We got told off for laughing in the quiet room. Worth it.' }));
    ok('d11', await daub(11, '2027-04-25', { vibe_rating: 5 }));
    ok('d13', await daub(13, '2027-06-05', { vibe_rating: 5, line_b: 'Eleven courses. I counted.' }));
    await uploadPhoto(a, nextId, at(13).id, 'photo-4.jpg');
    await uploadPhoto(a, nextId, at(12).id, 'photo-5.jpg');
    ok('up next', await a.from('boards').update({ up_next_square_id: at(7).id, up_next_at: '2027-06-20T18:00:00Z' }).eq('id', nextId));
    ok('reveal', await a.from('squares').update({ revealed_at: new Date().toISOString() }).eq('id', at(22).id));
  }
  const { data: board27 } = await c.from('boards').select('couple_code').eq('id', nextId).single();
  out.code2027 = board27.couple_code;
}

out.jeff = { session: jeff.session, persona: 'b' };
out.ashley = { session: ashley.session, persona: 'a' };
mkdirSync(join(here, '.state'), { recursive: true });
const file = join(here, '.state', `sandbox-${name}.json`);
writeFileSync(file, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ file, stage, boardId: out.boardId, nextId: out.nextId, code2026: out.code2026, code2027: out.code2027 }));
