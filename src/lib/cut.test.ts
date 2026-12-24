import { describe, expect, it } from 'vitest';
import { cut } from './cut';

describe('cut', () => {
  it('leaves what fits as it is', () => {
    expect(cut('Fondue at home', 60)).toBe('Fondue at home');
    expect(cut('Snow day ❄️', 60)).toBe('Snow day ❄️');
  });

  it('cuts to a length, and never through the middle of an emoji', () => {
    expect(cut('Fondue', 3)).toBe('Fon');
    expect(cut('Stars 🌌', 7)).toBe('Stars ');
    expect(cut('Stars 🌌', 8)).toBe('Stars 🌌');
    // Everything the database is sent has to survive this.
    expect(() => encodeURIComponent(cut('🌌🌌', 3))).not.toThrow();
  });
});
