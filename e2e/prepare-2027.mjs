// Takes the seeded, migrated local database to a lived-in 2027 state for screenshots
// and browser tests: the 2027 card started by "Jeff's" phone, some ideas carried over,
// a few written and sealed, a few dates done (with photos), then handed over.
//
//   node e2e/prepare-2027.mjs [--stage=prepared|given|played]
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const seed = JSON.parse(readFileSync(join(here, '.state', 'seed.json'), 'utf8'));
const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const stage = (process.argv.find((a) => a.startsWith('--stage=')) ?? '--stage=played').split('=')[1];

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
async function as(session) {
  const c = createClient(URL_, KEY, { auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false } });
  const { data, error } = await c.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (error) throw error;
  return { client: c, session: data.session };
}
const ok = (label, { error }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
};

const jeff = await as(seed.devices[0].session);
const ashley = await as(seed.devices[1].session);
const c = jeff.client;

ok('persona jeff', await c.rpc('set_my_persona', { p_board_id: seed.boardId, p_persona: 'b' }));
ok('persona ashley', await ashley.client.rpc('set_my_persona', { p_board_id: seed.boardId, p_persona: 'a' }));

const { data: old } = await c.from('squares').select('id, position, title, status').eq('board_id', seed.boardId).order('position');
const open = old.filter((s) => s.status === 'filled');
// Nine favourites come along, scattered over the card.
const targets = [0, 1, 4, 5, 8, 9, 15, 19, 23];
const carry = targets.map((position, i) => ({ square_id: open[i].id, position }));
const { data: nextId, error: startError } = await c.rpc('start_next_year', { p_board_id: seed.boardId, p_carry: carry, p_as_gift: true });
if (startError) throw startError;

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
// Three surprises for Ashley.
ok('s3', await write(3, { title: 'Hot air balloon at dawn', teaser: 'Bring a jumper. No heels.', is_surprise: true, size: 'day' }));
ok('s16', await write(16, { title: 'The restaurant from our first date', teaser: 'You have been here before.', is_surprise: true, size: 'evening' }));
ok('s22', await write(22, { title: 'Night train to the coast', teaser: 'Pack for one night.', is_surprise: true, size: 'weekend' }));
// 20 stays blank: "Add an idea".

ok('dedication', await c.from('boards').update({ dedication: 'More of these, with you. Happy New Year.' }).eq('id', nextId));
ok('prize first', await c.from('prizes').upsert({ board_id: nextId, rung: 'first', giver: 'b', text: 'Breakfast in bed, my treat.', sealed_at: new Date().toISOString() }));
ok('prize line', await c.from('prizes').upsert({ board_id: nextId, rung: 'line', giver: 'b', text: 'A weekend away. You choose where.', sealed_at: new Date().toISOString() }));

if (stage !== 'prepared') {
  ok('give', await c.rpc('give_board', { p_board_id: nextId }));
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
  const upload = async (p, file) => {
    const bytes = readFileSync(join(here, 'fixtures', file));
    const path = `${nextId}/${at(p).id}/${crypto.randomUUID()}`;
    ok(`upload ${file}`, await a.storage.from('date_bingo_photos').upload(path, bytes, { contentType: 'image/jpeg' }));
    ok(`row ${file}`, await a.from('photos').insert({ board_id: nextId, square_id: at(p).id, storage_path: path, mime: 'image/jpeg', bytes: bytes.length, width: 1600, height: 1200 }));
  };
  await upload(13, 'photo-4.jpg');
  await upload(12, 'photo-5.jpg');
  ok('up next', await a.from('boards').update({ up_next_square_id: at(7).id, up_next_at: '2027-06-20T18:00:00Z' }).eq('id', nextId));
  ok('reveal', await a.from('squares').update({ revealed_at: new Date().toISOString() }).eq('id', at(22).id));
}

const { data: board } = await c.from('boards').select('*').eq('id', nextId).single();
const out = { ...seed, nextId, nextCode: board.couple_code, stage };
writeFileSync(join(here, '.state', 'seed.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ nextId, stage, code: board.couple_code }));
