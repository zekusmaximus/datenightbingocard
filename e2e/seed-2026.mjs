// Seeds a local Supabase stack with a board shaped like a real, lived-in 2026 card:
// four device sessions over the year, 25 ideas, four completed dates, three photos,
// plus a few abandoned empty boards. Content is invented.
//
// Run against the 2026 schema (before the 2027 migration) to rehearse the upgrade:
//   node e2e/seed-2026.mjs > e2e/.state/seed.json
import { createClient } from '@supabase/supabase-js';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

async function device(label) {
  const client = createClient(URL_, KEY, { auth: { storage: memoryStorage(), persistSession: true, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInAnonymously();
  if (error) throw new Error(`${label}: ${error.message}`);
  return { label, client, session: data.session, userId: data.user.id };
}

const IDEAS = [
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

const DONE = {
  20: { completed_at: '2026-01-01', vibe_rating: 5, date_notes: 'We burned the first pot and started over. Ate it on the floor by the tree at midnight. Best start to a year.' },
  10: { completed_at: '2026-03-21', vibe_rating: 3, date_notes: 'Too early for most of the blooms, but the greenhouse was warm.' },
  1: { completed_at: '2026-08-30', vibe_rating: 5, date_notes: 'Your bowl is the good one.' },
  14: { completed_at: '2026-08-30', vibe_rating: 4, date_notes: '' },
};

const PHOTOS = [
  [20, 'photo-1.jpg'],
  [10, 'photo-3.jpg'],
  [10, 'photo-2.jpg'],
];

function check(label, { error }) {
  if (error) throw new Error(`${label}: ${error.message}`);
}

async function main() {
  const a = await device('laptop-dec-23');
  const { data: boardId, error: createError } = await a.client.rpc('create_board_with_squares', {
    p_person_a: 'Ashley',
    p_person_b: 'Jeff',
    p_board_title: '2026 Date Bingo',
  });
  if (createError) throw new Error(`create board: ${createError.message}`);

  const { data: board } = await a.client.from('boards').select('*').eq('id', boardId).single();
  const { data: squares } = await a.client.from('squares').select('id, position').eq('board_id', boardId).order('position');

  for (const sq of squares) {
    const [title, teaser, description, tags] = IDEAS[sq.position];
    const done = DONE[sq.position];
    check(`square ${sq.position}`, await a.client.from('squares').update({
      title,
      teaser: teaser || null,
      description: description || null,
      tags,
      status: done ? 'completed' : 'filled',
      completed_at: done?.completed_at ?? null,
      date_notes: done?.date_notes || null,
      vibe_rating: done?.vibe_rating ?? null,
    }).eq('id', sq.id));
  }

  const others = [];
  for (const label of ['phone-jan-01', 'phone-mar-08', 'phone-aug-30']) {
    const d = await device(label);
    check(`join ${label}`, await d.client.rpc('join_board_by_code', { p_couple_code: board.couple_code }));
    others.push(d);
  }

  for (const [position, file] of PHOTOS) {
    const sq = squares.find((s) => s.position === position);
    const bytes = readFileSync(join(here, 'fixtures', file));
    const path = `${boardId}/${sq.id}/${crypto.randomUUID()}`;
    check(`upload ${file}`, await others[0].client.storage.from('date_bingo_photos').upload(path, bytes, { contentType: 'image/jpeg' }));
    check(`photo row ${file}`, await others[0].client.from('photos').insert({
      board_id: boardId, square_id: sq.id, storage_path: path, mime: 'image/jpeg', bytes: bytes.length,
    }));
  }

  // Abandoned boards: what happened in real life when a phone lost its session and someone tapped "Start New Board".
  const orphans = [];
  for (const label of ['orphan-1', 'orphan-2', 'orphan-3']) {
    const d = await device(label);
    const { data: id, error } = await d.client.rpc('create_board_with_squares', {});
    if (error) throw new Error(`orphan board: ${error.message}`);
    orphans.push({ label, boardId: id, session: d.session });
  }

  const out = {
    url: URL_,
    boardId,
    coupleCode: board.couple_code,
    devices: [a, ...others].map((d) => ({ label: d.label, userId: d.userId, session: d.session })),
    orphans,
  };
  mkdirSync(join(here, '.state'), { recursive: true });
  writeFileSync(join(here, '.state', 'seed.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ boardId, coupleCode: board.couple_code, devices: out.devices.length, orphans: orphans.length }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
