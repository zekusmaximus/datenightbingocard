// The real store on one phone (Jeff's), against a made-up server. Every request waits until
// the test lets it arrive, and lets its answer come back, so that two things can cross on
// their way exactly as they do on a slow line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, BoardPatch, Photo, Square, SquarePatch } from '@/types';

interface Request {
  name: string;
  done: boolean;
  /** It gets to the server. Its answer is still on the way back. */
  arrive: () => void;
  /** The answer is here. */
  answer: () => void;
  /** Nothing comes back. (Whatever had arrived is done all the same.) */
  lose: () => void;
}

const server = { requests: [] as Request[], squares: new Map<string, Square>(), photos: [] as Photo[], board: {} as Board, clock: 0 };

/** A moment as the database writes it: "+00:00", and no zeros at the end. */
const asStored = (value: unknown) =>
  typeof value === 'string' ? value.replace(/(T[\d:]+)\.(\d*?)0*Z$/, (_, time: string, rest: string) => `${time}${rest ? `.${rest}` : ''}+00:00`) : value;
const stamp = () => String(asStored(new Date(Date.UTC(2027, 0, 10, 12, 0, (server.clock += 1))).toISOString()));

/** A kept card takes nothing anymore that would change its ideas. */
class Kept extends Error {
  code = '42501';
  message = 'This card is kept: its ideas can no longer be changed';
}

/** The server changes a square: for this phone, or because the other phone did something there. */
function write(id: string, patch: SquarePatch): Square {
  const stored = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, asStored(value)]));
  const next = { ...server.squares.get(id)!, ...stored, updated_at: stamp() } as Square;
  server.squares.set(id, next);
  return next;
}

function request<T>(name: string, act: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let arrived: Promise<T> | null = null;
    const arrive = () => {
      arrived ??= (async () => structuredClone(act()))();
      arrived.catch(() => undefined);
      return arrived;
    };
    const one: Request = {
      name,
      done: false,
      arrive: () => void arrive(),
      answer: () => {
        one.done = true;
        resolve(arrive());
      },
      lose: () => {
        one.done = true;
        reject(new TypeError('Failed to fetch'));
      },
    };
    server.requests.push(one);
  });
}

vi.mock('@/data/photoStash', () => ({ clearStash: vi.fn(), stashPhoto: vi.fn(), unstashPhoto: vi.fn(), stashedPhotos: async () => [] }));
vi.mock('@/data/photoPrep', () => ({ preparePhoto: vi.fn() }));
vi.mock('@/data/api', () => ({
  signedInAs: () => 'jeff',
  currentUserId: async () => 'jeff',
  rememberCard: async () => undefined,
  signPhotoUrls: async () => ({}),
  claimBlankSquare: async () => null,
  fetchSquares: (ids: string[]) => request('look', () => ids.map((id) => server.squares.get(id)!)),
  fetchCardSquares: () => request('look at all', () => [...server.squares.values()]),
  fetchCards: () =>
    request('cards', () => ({
      boards: [server.board],
      squares: [...server.squares.values()],
      photos: server.photos,
      members: [{ board_id: 'card', user_id: 'jeff', persona: 'b', joined_at: null }],
      prizes: [],
    })),
  updateSquare: (id: string, patch: SquarePatch, seen: string) =>
    request('save', () => {
      const was = server.squares.get(id)!;
      if (was.updated_at !== seen) return null;
      if (server.board.archived_at && 'title' in patch && patch.title !== was.title) throw new Kept();
      return write(id, patch);
    }),
  fillBlankSquare: (id: string, patch: SquarePatch) => request('new idea', () => (server.squares.get(id)!.status === 'empty' ? write(id, patch) : null)),
  deletePhoto: (photo: Photo) => request('photo', () => void (server.photos = server.photos.filter((p) => p.id !== photo.id))),
  updateBoard: (_id: string, patch: BoardPatch) => request('board', () => (server.board = { ...server.board, ...patch, updated_at: stamp() })),
}));

const storage = new Map<string, string>();
vi.stubGlobal(
  'window',
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  }),
);

const CLEARED: SquarePatch = {
  title: null,
  teaser: null,
  description: null,
  tags: [],
  is_surprise: false,
  revealed_at: null,
  author: null,
  planned_for: null,
  completed_at: null,
  date_notes: null,
  vibe_rating: null,
  line_a: null,
  line_b: null,
  carried_from: null,
};
const blank = (position: number) =>
  ({ id: `s${position}`, board_id: 'card', position, ...CLEARED, status: 'empty', updated_at: stamp(), is_free: position === 12, created_by: null }) as Square;

/** Everything that needs no server runs on. */
const calm = async () => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
};
const underWay = () => server.requests.filter((one) => !one.done);
const onItsWay = (name: string): Request => {
  const found = underWay().find((one) => one.name === name);
  if (!found) throw new Error(`No "${name}" is on its way, but: ${underWay().map((one) => one.name).join(', ') || 'nothing'}`);
  return found;
};
/** From here on every request goes through, one after the other. */
const settle = async () => {
  for (let i = 0; i < 40; i += 1) {
    await calm();
    const next = underWay()[0];
    if (!next) return;
    next.answer();
  }
};

let store: typeof import('./card');
const state = () => store.useCard.getState();
const said = (squares: Iterable<Square>) =>
  [...squares]
    .filter((s) => s.title && !s.is_free)
    .map((s) => `${s.id} ${s.title}${s.status === 'completed' ? ', daubed' : ''}${s.is_surprise && !s.revealed_at ? ', sealed' : ''}`);
const onCard = () => said(server.squares.values());
const onPhone = () => said(state().squares);
const news = () => state().news.map((one) => one.text);

const save = (id: string, patch: SquarePatch, options?: { hold?: boolean; seen?: SquarePatch }) => void state().patchSquare(id, patch, options);
/** The phone has seen the card as it is on the server now. */
const look = () => store.useCard.setState({ squares: structuredClone([...server.squares.values()]), photos: structuredClone(server.photos) });
/** A new idea, written in a form that has just been closed. */
const writeIdea = async (id: string, patch: SquarePatch) => {
  save(id, { author: 'b', ...patch }, { hold: true });
  await calm();
  void state().release(id);
  await calm();
};

beforeEach(async () => {
  storage.clear();
  server.requests = [];
  server.clock = 0;
  server.photos = [];
  server.squares = new Map(Array.from({ length: 25 }, (_, position) => [`s${position}`, blank(position)]));
  write('s12', { title: 'Free space', status: 'filled' });
  write('s7', { title: 'Road trip', teaser: 'Bring maps', status: 'filled', author: 'a' });
  server.board = {
    id: 'card',
    couple_code: 'aaaa-bbbb-cccc-dddd',
    board_title: 'Date Bingo',
    year: 2027,
    person_a: 'Ashley',
    person_b: 'Jeff',
    created_at: stamp(),
    updated_at: stamp(),
    previous_board_id: null,
    created_by: null,
    released_at: stamp(),
    given_by: 'b',
    dedication: null,
    opened_at: stamp(),
    archived_at: null,
    next_started_at: null,
    next_started_by: null,
    up_next_square_id: null,
    up_next_at: null,
  };
  vi.resetModules();
  store = await import('./card');
  store.useCard.setState({
    phase: 'ready',
    schemaReady: true,
    userId: 'jeff',
    boards: [structuredClone(server.board)],
    squares: structuredClone([...server.squares.values()]),
    members: [{ board_id: 'card', user_id: 'jeff', persona: 'b', joined_at: null }],
  });
});
afterEach(() => vi.useRealTimers());

describe('one phone on a slow line', () => {
  it('never takes its own last change for one of the other person', async () => {
    save('s7', { title: 'Road trip north' });
    await calm();
    const reworded = onItsWay('save');
    save('s7', CLEARED);
    await calm();
    // The look reads the square before the new words are there, and comes back after they are.
    const look = onItsWay('look');
    look.arrive();
    reworded.answer();
    await calm();
    look.answer();
    await settle();
    expect(onCard()).toEqual([]);
    expect(onPhone()).toEqual([]);
    expect(news()).toEqual([]);
  });

  it('nor when another idea has been written in the square by then', async () => {
    save('s7', { title: 'Road trip north' });
    await calm();
    const reworded = onItsWay('save');
    save('s7', CLEARED);
    await calm();
    const look = onItsWay('look');
    look.arrive();
    await writeIdea('s7', { title: 'Ice hotel' });
    reworded.answer();
    await calm();
    look.answer();
    await settle();
    expect(onCard()).toEqual(['s7 Ice hotel']);
    expect(onPhone()).toEqual(['s7 Ice hotel']);
  });

  it('sends a clear that waited for an earlier change, though the look for it was lost', async () => {
    save('s7', { teaser: 'Bring the paper maps' });
    await calm();
    const hint = onItsWay('save');
    save('s7', CLEARED);
    await calm();
    onItsWay('look').lose();
    await calm();
    hint.answer();
    await settle();
    expect(onCard()).toEqual([]);
    expect(state().unsent).toBe(0);
  });

  it('clears an idea it has reworded twice just before, however late the answers come', async () => {
    save('s7', { title: 'Road trip n' });
    await calm();
    const first = onItsWay('save');
    save('s7', { title: 'Road trip north' });
    save('s7', CLEARED);
    await calm();
    // Each look at the square is a step behind what has been saved by the time it is back.
    const one = onItsWay('look');
    one.arrive();
    first.answer();
    await calm();
    const second = onItsWay('save');
    one.answer();
    await calm();
    const another = onItsWay('look');
    another.arrive();
    second.answer();
    await calm();
    another.answer();
    await settle();
    expect(onCard()).toEqual([]);
    expect(news()).toEqual([]);
  });

  it.each([
    ['while the app is open', () => state().refresh({ quiet: true })],
    ['as the app starts', () => state().start()],
  ])('sends what failed while the cards were being fetched as soon as they are here: %s', async (_when, fetchThem) => {
    void fetchThem();
    await calm();
    const cards = onItsWay('cards');
    save('s7', { title: 'Road trip north' });
    await calm();
    onItsWay('save').lose();
    await calm();
    cards.answer();
    await settle();
    expect(onCard()).toEqual(['s7 Road trip north']);
    expect(state().unsent).toBe(0);
  });

  it('sends a change also to a square that carries an earlier time than its own last save', async () => {
    save('s7', { title: 'Road trip north' });
    await settle();
    // The other phone saved something at the same moment. The time is that of when it began to.
    server.squares.set('s7', { ...server.squares.get('s7')!, teaser: 'Bring snacks', updated_at: '2027-01-10T11:00:00+00:00' });
    save('s7', { description: 'The lake road.' });
    await settle();
    expect(server.squares.get('s7')).toMatchObject({ title: 'Road trip north', teaser: 'Bring snacks', description: 'The lake road.' });
    expect(state().unsent).toBe(0);
  });

  it('takes the photos along with a clear, though its hint was deleted just before', async () => {
    server.photos = [{ id: 'p1', board_id: 'card', square_id: 's7', storage_path: 'card/p1', thumb_path: null, bytes: 5, uploaded_at: stamp() } as Photo];
    look();
    save('s7', { teaser: null });
    await calm();
    const hint = onItsWay('save');
    save('s7', CLEARED);
    await calm();
    hint.answer();
    await settle();
    expect(onCard()).toEqual([]);
    expect(server.photos).toEqual([]);
  });

  it('clears a new idea whose answer was lost', async () => {
    await writeIdea('s3', { title: 'Lantern festival' });
    onItsWay('look').answer();
    await calm();
    const lost = onItsWay('new idea');
    lost.arrive();
    lost.lose();
    await calm();
    expect(onCard()).toEqual(['s3 Lantern festival', 's7 Road trip']);
    save('s3', CLEARED);
    await settle();
    expect(onCard()).toEqual(['s7 Road trip']);
    expect(onPhone()).toEqual(['s7 Road trip']);
  });

  it('puts the seal back when the answer about the daub was lost', async () => {
    // A moment whose last digit is a zero: the database gives it back without.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T20:00:31.890Z') });
    write('s7', { title: 'Hot air balloon', author: 'b', is_surprise: true });
    store.useCard.setState({ squares: structuredClone([...server.squares.values()]) });
    void state().daub('s7', '2027-01-10');
    await calm();
    const lost = onItsWay('save');
    lost.arrive();
    lost.lose();
    await calm();
    expect(onCard()).toEqual(['s7 Hot air balloon, daubed']);
    void state().liftDaub('s7', { reseal: true });
    await settle();
    expect(onCard()).toEqual(['s7 Hot air balloon, sealed']);
  });
});

describe('two phones in the same square', () => {
  it.each<[string, SquarePatch, SquarePatch]>([
    ['title', { title: 'Road trip south' }, { title: 'Road trip north' }],
    ['plan', { description: 'By train.' }, { description: 'By boat.' }],
  ])('never write over each other’s %s, not even close behind another change', async (_, theirs, own) => {
    const [field] = Object.keys(theirs) as Array<'title' | 'description'>;
    // Ashley has written there, and this phone has not heard of it.
    write('s7', theirs);
    save('s7', { teaser: 'Bring the paper maps' });
    await calm();
    onItsWay('save').answer();
    await calm();
    onItsWay('look').answer();
    await calm();
    const hint = onItsWay('save');
    save('s7', own, { seen: { ...state().squares.find((s) => s.id === 's7'), [field]: field === 'title' ? 'Road trip' : null } });
    await calm();
    hint.answer();
    await settle();
    const card = server.squares.get('s7')!;
    expect(card).toMatchObject({ ...theirs, teaser: 'Bring the paper maps' });
    // The words that gave way are kept, and their writer is asked.
    expect(state().asides).toMatchObject([{ kind: 'gave-way', patch: own }]);
  });

  it('leave neither idea behind when the cleared one was reworded and a new one written in its place', async () => {
    save('s7', CLEARED);
    await calm();
    onItsWay('look').answer();
    await calm();
    const clear = onItsWay('save');
    // The clear is on its way. Ashley gets there first.
    write('s7', { title: 'Road trip south' });
    await writeIdea('s7', { title: 'Ice hotel', is_surprise: true });
    clear.answer();
    await settle();
    expect(onCard()).toEqual(['s7 Road trip south', expect.stringMatching(/^s\d+ Ice hotel, sealed$/)]);
  });

  it('nor the date, when the new one had just happened', async () => {
    save('s7', CLEARED);
    await calm();
    onItsWay('look').answer();
    await calm();
    const clear = onItsWay('save');
    write('s7', { title: 'Road trip south' });
    await writeIdea('s7', { title: 'Ice hotel' });
    void state().daub('s7', '2027-01-10');
    await calm();
    clear.answer();
    await settle();
    expect(onCard()).toEqual(['s7 Road trip south', expect.stringMatching(/^s\d+ Ice hotel, daubed$/)]);
  });

  it('keep a date that was daubed before its clear got there', async () => {
    await writeIdea('s3', { title: 'Lantern festival' });
    onItsWay('look').answer();
    await calm();
    const lost = onItsWay('new idea');
    lost.arrive();
    lost.lose();
    await calm();
    write('s3', { status: 'completed', completed_at: '2027-01-10', line_a: 'So many of them.' });
    save('s3', CLEARED);
    await settle();
    expect(onCard()).toEqual(['s3 Lantern festival, daubed', 's7 Road trip']);
    expect(onPhone()).toEqual(onCard());
    expect(news()).toEqual(['“Lantern festival” was not cleared. Ashley has daubed it since.']);
  });

  it('says what became of a clear, and not that a date was daubed that had been all along', async () => {
    write('s7', { status: 'completed', completed_at: '2027-01-08' });
    store.useCard.setState({ squares: structuredClone([...server.squares.values()]) });
    write('s7', { line_a: 'We took the long way.' });
    save('s7', { ...CLEARED, status: 'filled' });
    await settle();
    expect(onCard()).toEqual(['s7 Road trip, daubed']);
    expect(news()).toEqual(['“Road trip” was not cleared. Ashley has changed it since.']);
  });

  it('take "up next" along when the idea has to move, but not one the other person put there', async () => {
    await writeIdea('s3', { title: 'Pizza at home' });
    void state().setUpNext('card', 's3');
    write('s3', { title: 'Proposal at the pier', status: 'filled', author: 'a' });
    await settle();
    const moved = state().squares.find((s) => s.title === 'Pizza at home');
    expect(moved?.id).not.toBe('s3');
    expect(state().boards[0].up_next_square_id).toBe(moved?.id);
    expect(server.board.up_next_square_id).toBe(moved?.id);

    await writeIdea('s5', { title: 'Ice hotel' });
    // Ashley has an idea there too, and has put theirs up next.
    write('s5', { title: 'Tango lesson', status: 'filled', author: 'a' });
    server.board = { ...server.board, up_next_square_id: 's5', updated_at: stamp() };
    store.useCard.setState({ boards: [structuredClone(server.board)] });
    await settle();
    expect(state().squares.find((s) => s.title === 'Ice hotel')?.id).not.toBe('s5');
    expect(server.board.up_next_square_id).toBe('s5');
  });

  it('take back their own daub only, wherever its date is by then', async () => {
    await writeIdea('s3', { title: 'Pizza at home' });
    const since = performance.now();
    void state().daub('s3', '2027-01-10');
    await calm();
    write('s3', { title: 'Tango lesson', status: 'completed', completed_at: '2027-01-10', author: 'a' });
    await settle();
    const { id } = state().squares.find((s) => s.title === 'Pizza at home')!;
    const card = (theirs: string, own: string) => expect(onCard().sort()).toEqual([`s3 Tango lesson${theirs}`, `${id} Pizza at home${own}`, 's7 Road trip'].sort());
    card(', daubed', ', daubed');
    void state().liftDaub('s3', { since });
    await settle();
    card(', daubed', '');
    // One made after the move is about what stands there now.
    void state().liftDaub('s3', { since: performance.now() });
    await settle();
    card('', '');
  });
});

describe('an idea of which nobody knew whether it had arrived, cleared for another one', () => {
  /** Writes both, with no contact but the moment in which the first one gets through. */
  const writeBoth = async (second: SquarePatch) => {
    const lose = async () => {
      await calm();
      for (const one of underWay()) one.lose();
      await calm();
    };
    await writeIdea('s3', { title: 'Kite flying', teaser: 'Bring string' });
    onItsWay('look').answer();
    await calm();
    onItsWay('new idea').arrive();
    await lose();
    save('s3', CLEARED);
    await lose();
    await writeIdea('s3', second);
    await lose();
    expect(onCard()).toEqual(['s3 Kite flying', 's7 Road trip']);
    expect(onPhone()).toEqual([`s3 ${second.title}${second.is_surprise ? ', sealed' : ''}`, 's7 Road trip']);
  };

  it('gives way to it, whole', async () => {
    await writeBoth({ title: 'Night market' });
    void state().flushOutbox();
    await settle();
    expect(onCard()).toEqual(['s3 Night market', 's7 Road trip']);
    expect(server.squares.get('s3')!.teaser).toBeNull();
    expect(news()).toEqual([]);
  });

  it.each<[string, SquarePatch]>([
    ['', {}],
    [', and the other stays a secret', { is_surprise: true }],
  ])('stays when the other person has daubed it since%s', async (_, foil) => {
    await writeBoth({ title: 'Night market', ...foil });
    write('s3', { status: 'completed', completed_at: '2027-01-09', line_a: 'The string snapped twice.' });
    void state().flushOutbox();
    await settle();
    expect(server.squares.get('s3')).toMatchObject({ title: 'Kite flying', status: 'completed', line_a: 'The string snapped twice.', is_surprise: false });
    expect(onCard()).toEqual(['s3 Kite flying, daubed', `s4 Night market${foil.is_surprise ? ', sealed' : ''}`, 's7 Road trip']);
    expect(onPhone()).toEqual(onCard());
  });

  it('stays with the words the other person has given it, and says so when both were cleared', async () => {
    await writeBoth({ title: 'Night market' });
    write('s3', { title: 'Kite flying at dawn', teaser: null });
    write('s3', { title: 'Kite flying', description: 'At dawn.' });
    save('s3', CLEARED);
    void state().flushOutbox();
    await settle();
    expect(server.squares.get('s3')).toMatchObject({ title: 'Kite flying', description: 'At dawn.' });
    expect(news()).toEqual(['“Kite flying” was not cleared. Ashley has changed it since.']);
  });
});

describe('a card that has been kept meanwhile', () => {
  beforeEach(() => {
    write('s7', { title: 'Hot air balloon', author: 'b', is_surprise: true, planned_for: 'Summer' });
    look();
  });
  const keep = () => {
    server.board = { ...server.board, archived_at: stamp() };
  };

  it('leaves an idea whose clear comes too late just as it is, foil and all', async () => {
    const was = structuredClone(server.squares.get('s7'));
    save('s7', CLEARED);
    await calm();
    keep();
    await settle();
    expect(server.squares.get('s7')).toEqual(was);
    expect(onPhone()).toEqual(['s7 Hot air balloon, sealed']);
    expect(state().unsent).toBe(0);
  });

  it('and one that was to give way to another, whose words are not lost', async () => {
    const was = structuredClone(server.squares.get('s7'));
    save('s7', CLEARED);
    await calm();
    onItsWay('look').lose();
    await calm();
    await writeIdea('s7', { title: 'Ice hotel' });
    keep();
    await settle();
    expect(server.squares.get('s7')).toEqual(was);
    expect(onPhone()).toEqual(['s7 Hot air balloon, sealed']);
    expect(state().asides).toMatchObject([{ kind: 'refused', patch: { title: 'Ice hotel' } }]);
  });
});
