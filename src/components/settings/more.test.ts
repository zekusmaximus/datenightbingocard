import { describe, expect, it } from 'vitest';
import type { Board } from '@/types';
import { canMakeNextCard, moreRows } from './more';

function board(overrides: Partial<Board> = {}): Board {
  return {
    id: 'b27',
    couple_code: 'aaaa-bbbb-cccc-dddd',
    board_title: 'Date Bingo',
    year: 2027,
    person_a: 'Ashley',
    person_b: 'Jeff',
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
    previous_board_id: null,
    created_by: null,
    released_at: '2026-12-31T23:00:00Z',
    given_by: null,
    dedication: null,
    opened_at: null,
    archived_at: null,
    next_started_at: null,
    next_started_by: null,
    up_next_square_id: null,
    up_next_at: null,
    ...overrides,
  };
}

const b26 = board({ id: 'b26', year: 2026, archived_at: '2026-12-31T23:00:00Z', next_started_at: '2026-12-20T00:00:00Z' });
const b27 = board({ previous_board_id: 'b26', given_by: 'b' });
const march = new Date(2027, 2, 14, 12);

const keys = (rows: { key: string }[]) => rows.map((r) => r.key);

describe('moreRows', () => {
  it('lists a given hall card in order', () => {
    const rows = moreRows({ board: b27, boards: [b26, b27], persona: 'a', at: march });
    expect(keys(rows)).toEqual(['keepers', 'envelopes', 'invitation', 'kept-b26', 'settings']);
    expect(rows.map((r) => r.to)).toEqual(['/keepers', '/envelopes', '/give', '/kept/b26', '/settings']);
    expect(rows[3].title).toBe('The 2026 card');
    expect(rows[3].caption).toBe('Kept as it was.');
  });

  it('offers to give a card that is still being prepared, by name', () => {
    const preparing = { ...b27, released_at: null };
    const rows = moreRows({ board: preparing, boards: [b26, preparing], persona: 'b', at: march });
    expect(rows.find((r) => r.key === 'give')).toMatchObject({ title: 'Give it to Ashley', to: '/give' });
    expect(moreRows({ board: { ...preparing, previous_board_id: null }, boards: [preparing], persona: 'b', at: march }).map((r) => r.key)).not.toContain('invitation');
  });

  it('still has the way onto this year’s card while next year’s is being prepared', () => {
    const preparing = { ...b27, released_at: null };
    const rows = moreRows({ board: preparing, boards: [b26, preparing], persona: 'b', at: march });
    expect(keys(rows)).toEqual(['keepers', 'envelopes', 'give', 'invitation', 'kept-b26', 'settings']);
    expect(rows.find((r) => r.key === 'invitation')).toMatchObject({ caption: 'Put another phone on the 2026 card.', to: '/give?card=b26' });
  });

  it('calls this year’s card kept only once it is', () => {
    const now26 = { ...b26, archived_at: null };
    const preparing = { ...b27, released_at: null };
    const caption = (boards: Board[]) => moreRows({ board: boards[1], boards, persona: 'b', at: march }).find((r) => r.key === 'kept-b26')?.caption;
    expect(caption([now26, preparing])).toBe('The card you both have now.');
    expect(caption([b26, b27])).toBe('Kept as it was.');
  });

  it('falls back on who prepared the card when the phone has not said whose it is', () => {
    const preparing = { ...b27, released_at: null };
    expect(moreRows({ board: preparing, boards: [preparing], persona: null, at: march }).find((r) => r.key === 'give')?.title).toBe('Give it to Ashley');
    const nobody = { ...preparing, given_by: null };
    expect(moreRows({ board: nobody, boards: [nobody], persona: null, at: march }).find((r) => r.key === 'give')?.title).toBe('Give it');
  });

  it('has no envelopes on a 2026 card', () => {
    const alone = { ...b26, next_started_at: null, archived_at: null };
    const rows = moreRows({ board: alone, boards: [alone], persona: 'b', at: new Date(2026, 5, 1) });
    expect(keys(rows)).toEqual(['keepers', 'invitation', 'settings']);
  });

  it('lists every earlier card, newest first', () => {
    const b28 = board({ id: 'b28', year: 2028, previous_board_id: 'b27' });
    const kept27 = { ...b27, next_started_at: '2027-12-05T00:00:00Z' };
    const rows = moreRows({ board: b28, boards: [b26, kept27, b28], persona: 'a', at: new Date(2028, 0, 2) });
    expect(keys(rows).filter((k) => k.startsWith('kept-'))).toEqual(['kept-b27', 'kept-b26']);
  });

  it('offers next year from December 1', () => {
    const boards = [b26, b27];
    expect(keys(moreRows({ board: b27, boards, persona: 'a', at: new Date(2027, 10, 30, 23, 59) }))).not.toContain('deal');
    const rows = moreRows({ board: b27, boards, persona: 'a', at: new Date(2027, 11, 1, 0, 0) });
    expect(keys(rows)).toEqual(['keepers', 'envelopes', 'invitation', 'kept-b26', 'deal', 'settings']);
    expect(rows.find((r) => r.key === 'deal')).toMatchObject({ title: 'Make the 2028 card', to: '/deal' });
  });
});

describe('canMakeNextCard', () => {
  it('is true once the card’s year is over', () => {
    expect(canMakeNextCard(b27, [b26, b27], new Date(2028, 3, 1))).toBe(true);
  });

  it('is false before December of the card’s year', () => {
    expect(canMakeNextCard(b27, [b26, b27], new Date(2026, 11, 31, 23, 59))).toBe(false);
    expect(canMakeNextCard(b27, [b26, b27], march)).toBe(false);
  });

  it('is never true once next year has been started, seen or not', () => {
    const started = { ...b27, next_started_at: '2027-12-02T00:00:00Z' };
    expect(canMakeNextCard(started, [b26, started], new Date(2027, 11, 20))).toBe(false);
  });

  it('is false on a card that is not the newest this phone can see', () => {
    const open26 = { ...b26, next_started_at: null };
    expect(canMakeNextCard(open26, [open26, b27], new Date(2027, 11, 20))).toBe(false);
  });

  it('is false for a card this phone does not have', () => {
    expect(canMakeNextCard(b27, [], new Date(2027, 11, 20))).toBe(false);
  });
});
