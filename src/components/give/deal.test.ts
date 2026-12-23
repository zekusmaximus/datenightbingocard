import { describe, expect, it } from 'vitest';
import { FREE_POSITION, MAX_CARRIED, dealCarry, shuffledPositions } from './deal';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `square-${i}`);

describe('dealing next year\'s card', () => {
  it('uses every square but the free space, once each', () => {
    const positions = shuffledPositions('card-2026');
    expect(positions).toHaveLength(24);
    expect(new Set(positions).size).toBe(24);
    expect(positions).not.toContain(FREE_POSITION);
    expect([...positions].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i).filter((p) => p !== 12));
  });

  it('deals the same card every time from the same source', () => {
    expect(shuffledPositions('card-2026')).toEqual(shuffledPositions('card-2026'));
    expect(dealCarry('card-2026', ids(9))).toEqual(dealCarry('card-2026', ids(9)));
  });

  it('deals a different card from a different source', () => {
    expect(shuffledPositions('card-2026')).not.toEqual(shuffledPositions('card-2027'));
  });

  it('is shuffled, not filled from the top', () => {
    const positions = shuffledPositions('card-2026');
    expect(positions).not.toEqual([...positions].sort((a, b) => a - b));
  });

  it('gives each chosen idea its own square, in the order they were chosen', () => {
    const carry = dealCarry('card-2026', ids(21));
    expect(carry.map((c) => c.square_id)).toEqual(ids(21));
    expect(new Set(carry.map((c) => c.position)).size).toBe(21);
    expect(carry.every((c) => c.position >= 0 && c.position <= 24 && c.position !== FREE_POSITION)).toBe(true);
  });

  it('never deals more than the card has room for', () => {
    expect(MAX_CARRIED).toBe(24);
    const carry = dealCarry('card-2026', ids(25));
    expect(carry).toHaveLength(24);
    expect(new Set(carry.map((c) => c.position)).size).toBe(24);
  });

  it('deals nothing when nothing is chosen', () => {
    expect(dealCarry('card-2026', [])).toEqual([]);
  });
});
