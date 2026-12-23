import { describe, expect, it } from 'vitest';
import { NAME_MAX, cleanName, defaultCardYear } from './newCard';

describe('defaultCardYear', () => {
  it('is this year for most of the year', () => {
    expect(defaultCardYear(new Date(2027, 0, 1))).toBe(2027);
    expect(defaultCardYear(new Date(2027, 5, 15))).toBe(2027);
    expect(defaultCardYear(new Date(2027, 9, 31, 23, 59))).toBe(2027);
  });

  it('is next year from November on', () => {
    expect(defaultCardYear(new Date(2026, 10, 1))).toBe(2027);
    expect(defaultCardYear(new Date(2026, 11, 31, 23, 59, 59))).toBe(2027);
  });
});

describe('cleanName', () => {
  it('trims and closes up spaces', () => {
    expect(cleanName('  Ashley ')).toBe('Ashley');
    expect(cleanName('Mary   Jo\n')).toBe('Mary Jo');
    expect(cleanName('   ')).toBe('');
  });

  it('keeps a name to what the card can carry', () => {
    const long = 'Bartholomew Maximilian the Third';
    expect([...cleanName(long)].length).toBeLessThanOrEqual(NAME_MAX);
    expect(cleanName(long)).toBe('Bartholomew Maximilian t');
    // A cut that lands on a space does not leave it behind.
    expect(cleanName(`${'a'.repeat(NAME_MAX - 1)} bcd`)).toBe('a'.repeat(NAME_MAX - 1));
  });

  it('never cuts a character in half', () => {
    const name = '😀'.repeat(NAME_MAX + 3);
    expect(cleanName(name)).toBe('😀'.repeat(NAME_MAX));
  });
});
