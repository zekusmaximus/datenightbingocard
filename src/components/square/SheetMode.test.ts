import { describe, expect, it } from 'vitest';
import type { Board, Square } from '@/types';
import { sheetActions } from './SheetMode';

const square = (patch: Partial<Square> = {}) =>
  ({ id: 's1', title: 'Night swim', status: 'filled', is_free: false, is_surprise: false, revealed_at: null, author: 'b', ...patch }) as Square;
const board = (patch: Partial<Board> = {}): Pick<Board, 'archived_at' | 'released_at' | 'up_next_square_id'> => ({
  archived_at: null,
  released_at: '2026-12-31T23:00:00Z',
  up_next_square_id: null,
  ...patch,
});
const offered = (...args: Parameters<typeof sheetActions>) =>
  Object.entries(sheetActions(...args))
    .filter(([, on]) => on)
    .map(([key]) => key);

describe('sheetActions', () => {
  const surprise = square({ is_surprise: true });

  it('lets the other person scratch a surprise on this phone, once the card is given', () => {
    expect(offered(surprise, board(), 'b')).toEqual(['edit', 'unseal', 'upNext', 'handOver', 'clear']);
    expect(offered(surprise, board({ released_at: null }), 'b')).toEqual(['edit', 'unseal', 'upNext', 'clear']);
  });

  it('offers a phone nothing about a surprise that is for it', () => {
    expect(offered(surprise, board(), 'a')).toEqual(['upNext']);
  });

  it('keeps the ideas of a kept card as they are, and the ink can still be lifted', () => {
    expect(offered(square(), board({ archived_at: '2027-12-31T23:00:00Z' }), 'b')).toEqual([]);
    expect(offered(square({ status: 'completed' }), board({ archived_at: '2027-12-31T23:00:00Z' }), 'b')).toEqual(['lift']);
  });
});
