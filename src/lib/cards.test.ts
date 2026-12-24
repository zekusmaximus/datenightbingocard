import { describe, expect, it } from 'vitest';
import {
  cardNumber,
  cardToJoin,
  isSealedByMe,
  isSealedFor,
  keptDates,
  lineageOf,
  mainLineage,
  nextBoard,
  openIdeas,
  personaOn,
  pickActiveBoard,
  previousBoard,
  WRITING_MS,
  writingHere,
} from './cards';
import type { Board, Member, Square } from '@/types';

const board = (id: string, year: number, previous: string | null = null, extra: Partial<Board> = {}): Board => ({
  archived_at: null,
  next_started_at: null,
  next_started_by: null,
  id,
  couple_code: 'aaaa-bbbb-cccc-dddd',
  board_title: `${year} Date Bingo`,
  year,
  person_a: 'Ashley',
  person_b: 'Jeff',
  created_at: `${year - 1}-12-23T00:00:00Z`,
  updated_at: `${year - 1}-12-23T00:00:00Z`,
  previous_board_id: previous,
  created_by: null,
  released_at: `${year - 1}-12-23T00:00:00Z`,
  given_by: null,
  dedication: null,
  opened_at: null,
  up_next_square_id: null,
  up_next_at: null,
  ...extra,
});

const square = (boardId: string, position: number, extra: Partial<Square> = {}): Square => ({
  id: `${boardId}-${position}`,
  board_id: boardId,
  position,
  title: null,
  teaser: null,
  description: null,
  tags: [],
  status: 'empty',
  completed_at: null,
  date_notes: null,
  vibe_rating: null,
  updated_at: '2026-01-01T00:00:00Z',
  is_free: false,
  is_surprise: false,
  revealed_at: null,
  author: null,
  created_by: null,
  planned_for: null,
  line_a: null,
  line_b: null,
  carried_from: null,
  ...extra,
});

describe('years', () => {
  const b26 = board('b26', 2026);
  const b27 = board('b27', 2027, 'b26');
  const b28 = board('b28', 2028, 'b27');
  const stray = board('stray', 2026, null, { created_at: '2026-02-23T00:00:00Z' });

  it('chains years oldest first from any card in the chain', () => {
    const all = [b28, stray, b26, b27];
    expect(lineageOf(all, 'b27').map((b) => b.id)).toEqual(['b26', 'b27', 'b28']);
    expect(lineageOf(all, 'b26').map((b) => b.id)).toEqual(['b26', 'b27', 'b28']);
    expect(lineageOf(all, 'stray').map((b) => b.id)).toEqual(['stray']);
    expect(lineageOf(all, 'missing')).toEqual([]);
    expect(cardNumber(all, b27)).toBe(2);
    expect(cardNumber(all, b26)).toBe(1);
    expect(previousBoard(all, b27)?.id).toBe('b26');
    expect(nextBoard(all, b27)?.id).toBe('b28');
    expect(previousBoard(all, b26)).toBeNull();
  });

  it('survives a year this phone cannot see', () => {
    // On 2027 only (for example a second phone that joined with the 2027 code before the hand-over).
    expect(lineageOf([b27], 'b27').map((b) => b.id)).toEqual(['b27']);
    expect(cardNumber([b27], b27)).toBe(1);
  });

  it('prefers the real cards over a stray empty one, even a newer stray', () => {
    const squares = [
      ...Array.from({ length: 25 }, (_, i) => square('b26', i, { title: `idea ${i}`, status: 'filled' })),
      ...Array.from({ length: 25 }, (_, i) => square('stray', i)),
    ];
    expect(mainLineage([stray, b26], squares).map((b) => b.id)).toEqual(['b26']);
    expect(pickActiveBoard([stray, b26], squares, null)?.id).toBe('b26');
    expect(pickActiveBoard([stray, b26], squares, 'stray')?.id).toBe('b26');
  });

  it('a stray blank card that somebody started a next year from does not outrank the real one', () => {
    const stray26 = board('stray26', 2026, null, { created_at: '2026-06-01T00:00:00Z' });
    const stray27 = board('stray27', 2027, 'stray26', { created_at: '2026-12-28T00:00:00Z' });
    const squares = [
      square('b26', 0, { title: 'Sunrise hike', status: 'filled' }),
      square('b26', 1, { title: 'Pho run', status: 'completed' }),
      square('stray27', 3, { title: 'one new idea', status: 'filled' }),
    ];
    expect(mainLineage([stray26, stray27, b26], squares).map((b) => b.id)).toEqual(['b26']);
    expect(pickActiveBoard([stray26, stray27, b26], squares, 'stray27')?.id).toBe('b26');
  });

  it('opens on the newest year unless another year was remembered', () => {
    const squares = [square('b26', 0, { title: 'x', status: 'filled' })];
    expect(pickActiveBoard([b26, b27], squares, null)?.id).toBe('b27');
    expect(pickActiveBoard([b26, b27], squares, 'b26')?.id).toBe('b26');
    expect(pickActiveBoard([], [], null)).toBeNull();
  });

  it('with only empty cards, takes the most recent', () => {
    const older = board('older', 2027, null, { created_at: '2026-12-01T00:00:00Z' });
    const newer = board('newer', 2027, null, { created_at: '2026-12-20T00:00:00Z' });
    expect(pickActiveBoard([older, newer], [], null)?.id).toBe('newer');
  });
});

describe('the card whose code may be read out', () => {
  const given25 = board('b25', 2025);
  const given26 = board('b26', 2026, 'b25');
  const prepared = board('b27', 2027, 'b26', { released_at: null, given_by: 'b' });

  it('is the card itself once it has been given', () => {
    expect(cardToJoin([given25, given26], given26)?.id).toBe('b26');
    expect(cardToJoin([given25, given26, { ...prepared, released_at: '2026-12-31T23:00:00Z' }], { ...prepared, released_at: '2026-12-31T23:00:00Z' })?.id).toBe('b27');
  });

  it('is the one before it while it is still a secret', () => {
    expect(cardToJoin([given25, given26, prepared], prepared)?.id).toBe('b26');
  });

  it('never points on to a later card', () => {
    expect(cardToJoin([given25, given26, prepared], given25)?.id).toBe('b25');
  });

  it('is none when nothing has been given yet', () => {
    const alone = { ...prepared, previous_board_id: null };
    expect(cardToJoin([alone], alone)).toBeNull();
  });
});

describe('people and seals', () => {
  const members: Member[] = [
    { board_id: 'b27', user_id: 'u1', persona: 'b', joined_at: null },
    { board_id: 'b27', user_id: 'u2', persona: null, joined_at: null },
  ];

  it('knows whose phone this is', () => {
    expect(personaOn(members, 'u1', 'b27')).toBe('b');
    expect(personaOn(members, 'u2', 'b27')).toBeNull();
    expect(personaOn(members, null, 'b27')).toBeNull();
  });

  it('hides a sealed square from everyone but its author', () => {
    const sealed = square('b27', 3, { title: 'Secret', status: 'filled', is_surprise: true, author: 'b' });
    expect(isSealedFor(sealed, 'a')).toBe(true);
    expect(isSealedFor(sealed, 'b')).toBe(false);
    expect(isSealedFor(sealed, null)).toBe(true);
    expect(isSealedByMe(sealed, 'b')).toBe(true);
    expect(isSealedByMe(sealed, 'a')).toBe(false);
    const opened = { ...sealed, revealed_at: '2027-03-01T00:00:00Z' };
    expect(isSealedFor(opened, 'a')).toBe(false);
    expect(isSealedByMe(opened, 'b')).toBe(false);
  });
});

describe('someone writing in a blank square', () => {
  const now = Date.parse('2027-01-02T20:00:00Z');
  const claimed = square('n', 4, { author: 'b', updated_at: '2027-01-02T19:58:00Z' });

  it('is named on the other phone, and not on their own', () => {
    expect(writingHere(claimed, 'a', now)).toBe('b');
    expect(writingHere(claimed, 'b', now)).toBeNull();
    expect(writingHere(claimed, null, now)).toBeNull();
  });

  it('wears off when nothing more is heard from them', () => {
    expect(writingHere(claimed, 'a', Date.parse(claimed.updated_at) + WRITING_MS - 1)).toBe('b');
    expect(writingHere(claimed, 'a', Date.parse(claimed.updated_at) + WRITING_MS)).toBeNull();
  });

  it('is only said of a blank square', () => {
    expect(writingHere({ ...claimed, status: 'filled', title: 'Pho run' }, 'a', now)).toBeNull();
    expect(writingHere({ ...claimed, is_free: true }, 'a', now)).toBeNull();
    expect(writingHere({ ...claimed, author: null }, 'a', now)).toBeNull();
  });
});

describe('what happened and what is waiting', () => {
  it('orders kept dates by day, undated last', () => {
    const squares = [
      square('b', 1, { status: 'completed', completed_at: '2026-08-30' }),
      square('b', 14, { status: 'completed', completed_at: '2026-08-30' }),
      square('b', 20, { status: 'completed', completed_at: '2026-01-01' }),
      square('b', 10, { status: 'completed', completed_at: '2026-03-21' }),
      square('b', 2, { status: 'completed', completed_at: null }),
      square('b', 3, { status: 'filled', title: 'later' }),
    ];
    expect(keptDates(squares).map((s) => s.position)).toEqual([20, 10, 1, 14, 2]);
  });

  it('lists open ideas without the free space or blanks', () => {
    const squares = [
      square('b', 0, { status: 'filled', title: 'Pho' }),
      square('b', 12, { status: 'filled', title: 'Free space', is_free: true }),
      square('b', 5, { status: 'empty' }),
      square('b', 6, { status: 'completed', title: 'Done' }),
    ];
    expect(openIdeas(squares).map((s) => s.position)).toEqual([0]);
  });
});
