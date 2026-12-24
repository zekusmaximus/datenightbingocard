import { describe, expect, it } from 'vitest';
import { longestWord } from './longestWord';

// What the browser prints on a square, measured, in em.
const HALL = { Planetarium: 4.78, Paddleboarding: 6.09, marshmallows: 5.82, Neighborhood: 5.54, Stargazing: 4.24, observatory: 4.73, Homemade: 4.3, somewhere: 4.55, DISNEYLAND: 4.56 };
const NUNITO = { Planetarium: 5.55, Paddleboarding: 7.24, marshmallows: 6.72, Neighborhood: 6.52, Stargazing: 4.9, observatory: 5.47, Homemade: 5.27, somewhere: 5.31, DISNEYLAND: 6.36 };

describe('longestWord', () => {
  it('is never less than what is printed, and never much more', () => {
    for (const [type, printed] of [['hall', HALL], ['nunito', NUNITO]] as const) {
      for (const [word, em] of Object.entries(printed)) {
        expect(longestWord(word, type), `${word} in ${type}`).toBeGreaterThanOrEqual(em);
        expect(longestWord(word, type), `${word} in ${type}`).toBeLessThan(em * 1.1);
      }
    }
  });

  it('looks at the longest word only, wherever it stands', () => {
    expect(longestWord('Anniversary dinner')).toBe(longestWord('Anniversary'));
    expect(longestWord('A night at the observatory')).toBe(longestWord('observatory'));
  });

  it('knows where a line can break inside a word', () => {
    expect(longestWord('Second-hand')).toBe(longestWord('Second-'));
    expect(longestWord('Dinner/movie')).toBeGreaterThan(longestWord('Dinner/'));
  });

  it('gives a number for a title with no words in it', () => {
    expect(longestWord('')).toBe(1);
    expect(longestWord(' - ')).toBe(1);
  });
});
