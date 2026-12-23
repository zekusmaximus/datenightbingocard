import { describe, expect, it } from 'vitest';
import { THREES, defaultGiver, envelopes, nextEnvelope, rungsWon, winningCells } from './prizes';
import type { Prize } from '@/types';

const card = (done: number[], free = 12) =>
  Array.from({ length: 25 }, (_, position) => ({
    position,
    status: done.includes(position) ? 'completed' : 'filled',
    completed_at: done.includes(position) ? '2027-01-01' : null,
    is_free: position === free,
  }));

const prize = (rung: Prize['rung'], extra: Partial<Prize> = {}): Prize => ({
  board_id: 'b',
  rung,
  giver: null,
  text: 'Breakfast in bed.',
  sealed_at: '2026-12-30T00:00:00Z',
  opened_at: null,
  done_on: null,
  updated_at: '2026-12-30T00:00:00Z',
  ...extra,
});

describe('patterns', () => {
  it('has 36 runs of three', () => {
    expect(THREES).toHaveLength(36);
    expect(THREES).toContainEqual([0, 1, 2]);
    expect(THREES).toContainEqual([2, 3, 4]);
    expect(THREES).toContainEqual([6, 12, 18]);
    expect(THREES).toContainEqual([12, 8, 4]);
    expect(THREES).not.toContainEqual([1, 7, 13]); // short diagonals do not count
  });

  it('counts the free space towards patterns but not as the first date', () => {
    const night = card([12]);
    expect(rungsWon(night)).toEqual({ first: false, three: false, line: false, two: false, full: false });
    const one = card([12, 3]);
    expect(rungsWon(one).first).toBe(true);
    expect(rungsWon(one).three).toBe(false);
    // Two dates either side of the free space make three in a row.
    const three = card([12, 11, 13]);
    expect(rungsWon(three)).toEqual({ first: true, three: true, line: false, two: false, full: false });
    expect(winningCells('three', three)).toEqual([11, 12, 13]);
    expect(winningCells('first', three)).toEqual([11]);
  });

  it('a line needs four dates through the free space', () => {
    const line = card([10, 11, 12, 13, 14]);
    expect(rungsWon(line).line).toBe(true);
    expect(rungsWon(line).two).toBe(false);
    expect(winningCells('line', line)).toEqual([10, 11, 12, 13, 14]);
    const two = card([10, 11, 12, 13, 14, 2, 7, 17, 22]);
    expect(rungsWon(two).two).toBe(true);
    expect(winningCells('two', two)).toHaveLength(10);
    const full = card(Array.from({ length: 25 }, (_, i) => i));
    expect(rungsWon(full).full).toBe(true);
  });
});

describe('envelopes', () => {
  it('takes turns on a gifted card and shares on any other', () => {
    expect(defaultGiver('first', { given_by: 'b' })).toBe('b');
    expect(defaultGiver('three', { given_by: 'b' })).toBe('a');
    expect(defaultGiver('line', { given_by: 'b' })).toBe('b');
    expect(defaultGiver('two', { given_by: 'b' })).toBe('a');
    expect(defaultGiver('full', { given_by: 'b' })).toBeNull();
    expect(defaultGiver('first', { given_by: null })).toBeNull();
  });

  it('hides a sealed envelope from everyone but its writer, until it is opened', () => {
    const prizes = [prize('first', { giver: 'b' }), prize('three', { giver: 'a', text: 'I plan the next one.' })];
    const board = { given_by: 'b' as const };
    const forAshley = envelopes(board, prizes, card([12]), 'a');
    expect(forAshley.map((e) => e.state)).toEqual(['sealed', 'sealed', 'empty', 'empty', 'empty']);
    expect(forAshley[0].readable).toBe(false);
    expect(forAshley[1].readable).toBe(true);
    expect(forAshley[4].readable).toBe(true); // written together
    const forJeff = envelopes(board, prizes, card([12]), 'b');
    expect(forJeff[0].readable).toBe(true);
    expect(forJeff[1].readable).toBe(false);
    const unknownPhone = envelopes(board, prizes, card([12]), null);
    expect(unknownPhone[0].readable).toBe(false);
    expect(unknownPhone[1].readable).toBe(false);

    const opened = envelopes(board, [prize('first', { giver: 'b', opened_at: '2027-01-09T00:00:00Z' })], card([12, 3]), 'a');
    expect(opened[0].state).toBe('opened');
    expect(opened[0].readable).toBe(true);
  });

  it('marks a won envelope, written or not, and points at the next one', () => {
    const board = { given_by: 'b' as const };
    const list = envelopes(board, [prize('first', { giver: 'b' })], card([12, 11, 13]), 'a');
    expect(list[0].state).toBe('won');
    expect(list[1].state).toBe('won-empty');
    expect(nextEnvelope(list)?.rung).toBe('first');
    const afterOpening = envelopes(board, [prize('first', { giver: 'b', opened_at: 'x' })], card([12, 11, 13]), 'a');
    expect(nextEnvelope(afterOpening)?.rung).toBe('three');
    const allOpen = envelopes(
      board,
      (['first', 'three', 'line', 'two', 'full'] as const).map((r) => prize(r, { opened_at: 'x' })),
      card(Array.from({ length: 25 }, (_, i) => i)),
      'a',
    );
    expect(nextEnvelope(allOpen)).toBeNull();
  });
});
