// The real store on one phone (Jeff's), against a made-up server. Every request waits until
// the test lets it arrive, and lets its answer come back, so that two things can cross on
// their way exactly as they do on a slow line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, BoardPatch, Square, SquarePatch } from '@/types';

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

const server = { requests: [] as Request[], squares: new Map<string, Square>(), board: {} as Board, clock: 0 };

/** A moment as the database writes it: "+00:00", and no zeros at the end. */
const asStored = (value: unknown) =>
  typeof value === 'string' ? value.replace(/(T[\d:]+)\.(\d*?)0*Z$/, (_, time: string, rest: string) => `${time}${rest ? `.${rest}` : ''}+00:00`) : value;
const stamp = () => String(asStored(new Date(Date.UTC(2027, 0, 10, 12, 0, (server.clock += 1))).toISOString()));

/** The server changes a square: for this phone, or because the other phone did something there. */
function write(id: string, patch: SquarePatch): Square {
  const stored = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, asStored(value)]));
  const next = { ...server.squares.get(id)!, ...stored, updated_at: stamp() } as Square;
  server.squares.set(id, next);
  return next;
}

function request<T>(name: string, act: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let arrived: { result: T } | null = null;
    const arrive = () => {
      arrived ??= { result: structuredClone(act()) };
      return arrived.result;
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
  updateSquare: (id: string, patch: SquarePatch, seen: string) =>
    request('save', () => (server.squares.get(id)!.updated_at === seen ? write(id, patch) : null)),
  fillBlankSquare: (id: string, patch: SquarePatch) => request('new idea', () => (server.squares.get(id)!.status === 'empty' ? write(id, patch) : null)),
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

const save = (id: string, patch: SquarePatch, options?: { hold?: boolean }) => void state().patchSquare(id, patch, options);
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
