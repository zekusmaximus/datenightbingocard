import { afterEach, describe, expect, it } from 'vitest';
import { setClockOffset } from './clock';
import { tonightOrToday } from './tonight';

afterEach(() => setClockOffset(0));

const at = (hour: number, minute = 0) => tonightOrToday(new Date(2026, 11, 31, hour, minute));

describe('tonight or today', () => {
  it('is tonight from five in the afternoon', () => {
    expect(at(16, 59)).toBe('today');
    expect(at(17)).toBe('tonight');
    expect(at(23, 59)).toBe('tonight');
  });

  it('is still tonight after midnight, until five in the morning', () => {
    expect(at(0)).toBe('tonight');
    expect(at(4, 59)).toBe('tonight');
    expect(at(5)).toBe('today');
  });

  it('is today in the morning and at noon', () => {
    expect(at(10, 30)).toBe('today');
    expect(at(12)).toBe('today');
  });

  it('reads the rehearsal clock when no time is given', () => {
    setClockOffset(new Date(2026, 11, 31, 21).getTime() - Date.now());
    expect(tonightOrToday()).toBe('tonight');
    setClockOffset(new Date(2027, 0, 1, 9).getTime() - Date.now());
    expect(tonightOrToday()).toBe('today');
  });
});
