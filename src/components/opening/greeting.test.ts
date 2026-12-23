import { afterEach, describe, expect, it } from 'vitest';
import { setClockOffset } from '@/lib/clock';
import { newYearHasCome, yearGreeting } from './greeting';

afterEach(() => setClockOffset(0));

describe('the greeting under the year', () => {
  it('does not say Happy New Year before it is', () => {
    expect(yearGreeting(2027, 'Ashley', new Date(2026, 11, 31, 21, 15))).toBe('2027 starts here, Ashley.');
    expect(yearGreeting(2027, 'Ashley', new Date(2026, 11, 31, 23, 59, 59, 999))).toBe('2027 starts here, Ashley.');
  });

  it('says it from the stroke of midnight', () => {
    expect(yearGreeting(2027, 'Ashley', new Date(2027, 0, 1, 0, 0, 0, 0))).toBe('Happy New Year, Ashley.');
    expect(yearGreeting(2027, 'Ashley', new Date(2027, 0, 1, 0, 42))).toBe('Happy New Year, Ashley.');
  });

  it('speaks to both of them when the card was made together', () => {
    expect(yearGreeting(2027, 'Ashley & Jeff', new Date(2027, 0, 1, 9))).toBe('Happy New Year, Ashley & Jeff.');
    expect(yearGreeting(2027, 'Ashley & Jeff', new Date(2026, 11, 30))).toBe('2027 starts here, Ashley & Jeff.');
  });

  it('still reads as a sentence without a name', () => {
    expect(yearGreeting(2027, '', new Date(2027, 0, 1))).toBe('Happy New Year.');
    expect(yearGreeting(2027, '  ', new Date(2026, 5, 1))).toBe('2027 starts here.');
  });

  it('goes by the year of the card, not the year of the clock', () => {
    expect(newYearHasCome(2028, new Date(2027, 0, 1))).toBe(false);
    expect(newYearHasCome(2027, new Date(2027, 6, 4))).toBe(true);
  });

  it('reads the rehearsal clock when no time is given', () => {
    setClockOffset(new Date(2026, 11, 31, 23, 59, 40).getTime() - Date.now());
    expect(yearGreeting(2027, 'Ashley')).toBe('2027 starts here, Ashley.');
    setClockOffset(new Date(2027, 0, 1, 0, 0, 5).getTime() - Date.now());
    expect(yearGreeting(2027, 'Ashley')).toBe('Happy New Year, Ashley.');
  });
});
