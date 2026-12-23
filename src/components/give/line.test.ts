import { describe, expect, it } from 'vitest';
import { LINE_MAX, storedLine } from './line';

describe('the giver\'s line', () => {
  it('keeps the words and trims the ends', () => {
    expect(storedLine('  More of these, with you.\n')).toBe('More of these, with you.');
    expect(storedLine('Two\nlines')).toBe('Two\nlines');
  });

  it('keeps nothing for an empty line', () => {
    expect(storedLine('')).toBeNull();
    expect(storedLine('  \n\t ')).toBeNull();
  });

  it('never keeps more than fits', () => {
    expect(storedLine('x'.repeat(LINE_MAX + 50))).toHaveLength(LINE_MAX);
  });
});
