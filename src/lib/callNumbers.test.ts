import { describe, expect, it } from 'vitest';
import { callNumber, cardNumbers } from './callNumbers';

describe('call numbers', () => {
  const id = '0665fba3-53c2-479a-b5a6-6292b3fad377';

  it('keeps each column in its range, ascending and distinct', () => {
    const n = cardNumbers(id);
    expect(n).toHaveLength(25);
    for (let col = 0; col < 5; col++) {
      const column = [0, 1, 2, 3, 4].map((row) => n[row * 5 + col]);
      expect(Math.min(...column)).toBeGreaterThanOrEqual(col * 15 + 1);
      expect(Math.max(...column)).toBeLessThanOrEqual(col * 15 + 15);
      expect(new Set(column).size).toBe(5);
      expect([...column].sort((a, b) => a - b)).toEqual(column);
    }
  });

  it('is the same every time for a card and different between cards', () => {
    expect(cardNumbers(id)).toEqual(cardNumbers(id));
    expect(cardNumbers('another-card')).not.toEqual(cardNumbers(id));
  });

  it('labels a square the way a caller would', () => {
    const g = callNumber(id, 13);
    expect(g.letter).toBe('G');
    expect(g.label).toBe(`G ${g.number}`);
    expect(g.number).toBeGreaterThanOrEqual(46);
    expect(g.number).toBeLessThanOrEqual(60);
    expect(callNumber(id, 0).letter).toBe('B');
    expect(callNumber(id, 24).letter).toBe('O');
  });
});
