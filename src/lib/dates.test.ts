import { afterEach, describe, expect, it } from 'vitest';
import { setClockOffset } from './clock';
import {
  addDays,
  countdownTo,
  daysBetween,
  formatDay,
  formatLongDay,
  formatShortDay,
  isValidDay,
  monthName,
  newYearInstant,
  parseDay,
  relativeDay,
  toDay,
  today,
} from './dates';

afterEach(() => setClockOffset(0));

describe('calendar days', () => {
  it('writes the local day, not the UTC day', () => {
    // 9pm local on New Year's Eve is still New Year's Eve, whatever UTC says.
    expect(toDay(new Date(2026, 11, 31, 21, 0, 0))).toBe('2026-12-31');
    expect(toDay(new Date(2027, 0, 1, 0, 0, 1))).toBe('2027-01-01');
  });

  it('reads a day as local midnight so it never slips to the day before', () => {
    const d = parseDay('2026-01-01')!;
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(1);
    expect(formatLongDay('2026-01-01')).toBe('Thursday, January 1, 2026');
    expect(formatDay('2026-08-30')).toBe('August 30, 2026');
    expect(formatShortDay('2026-03-21')).toBe('Mar 21');
    expect(monthName('2026-03-21')).toBe('March');
  });

  it('rejects things that are not days', () => {
    expect(parseDay(null)).toBeNull();
    expect(parseDay('soon')).toBeNull();
    expect(isValidDay('2027-02-30')).toBe(false);
    expect(isValidDay('2027-02-14')).toBe(true);
    expect(formatLongDay(undefined)).toBe('');
  });

  it('counts and shifts by calendar day across daylight saving changes', () => {
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
    expect(daysBetween('2027-11-06', '2027-11-08')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('speaks relative days plainly', () => {
    expect(relativeDay('2027-02-14', '2027-02-14')).toBe('today');
    expect(relativeDay('2027-02-15', '2027-02-14')).toBe('tomorrow');
    expect(relativeDay('2027-02-13', '2027-02-14')).toBe('yesterday');
    expect(relativeDay('2027-02-20', '2027-02-14')).toBe('in 6 days');
    expect(relativeDay('2027-02-04', '2027-02-14')).toBe('10 days ago');
    expect(relativeDay('2027-06-01', '2027-02-14')).toBe('Jun 1');
  });

  it('follows the rehearsal clock', () => {
    const target = new Date(2026, 11, 31, 23, 59, 30).getTime();
    setClockOffset(target - Date.now());
    expect(today()).toBe('2026-12-31');
  });
});

describe('countdown', () => {
  it('counts down to midnight and stops at zero', () => {
    const midnight = newYearInstant(2027);
    const c = countdownTo(midnight, new Date(2026, 11, 31, 21, 30, 15));
    expect([c.days, c.hours, c.minutes, c.seconds]).toEqual([0, 2, 29, 45]);
    expect(c.done).toBe(false);
    const last = countdownTo(midnight, new Date(2026, 11, 31, 23, 59, 59, 400));
    expect([last.minutes, last.seconds]).toEqual([0, 1]);
    expect(countdownTo(midnight, midnight).done).toBe(true);
    expect(countdownTo(midnight, new Date(2027, 0, 1, 0, 0, 5)).done).toBe(true);
    const far = countdownTo(midnight, new Date(2026, 11, 23, 12, 0, 0));
    expect(far.days).toBe(8);
    expect(far.hours).toBe(12);
  });
});
