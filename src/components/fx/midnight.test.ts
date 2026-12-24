import { describe, expect, it } from 'vitest';
import {
  COUNTDOWN_SECONDS,
  GRACE_MS,
  OPENING_GRACE_MS,
  WATCH_MINUTES,
  midnightTick,
  secondsToMidnight,
  yearBeginningTonight,
  yearBeingWaitedFor,
  yearJustBegun,
} from './midnight';

// Local times, as the phone sees them.
const at = (year: number, month: number, day: number, h: number, m: number, s: number, ms = 0) => new Date(year, month - 1, day, h, m, s, ms);
const NONE = {};
const midnight = at(2027, 1, 1, 0, 0, 0).getTime();

describe('yearBeginningTonight', () => {
  it('is the coming year for the whole of December 31, and no other day', () => {
    expect(yearBeginningTonight(at(2026, 12, 31, 0, 0, 0))).toBe(2027);
    expect(yearBeginningTonight(at(2026, 12, 31, 23, 59, 59, 999))).toBe(2027);
    expect(yearBeginningTonight(at(2026, 12, 30, 23, 59, 59))).toBeNull();
    expect(yearBeginningTonight(at(2027, 1, 1, 0, 0, 0))).toBeNull();
    expect(yearBeginningTonight(at(2026, 10, 31, 12, 0, 0))).toBeNull();
  });
});

describe('yearBeingWaitedFor', () => {
  it('is the coming year only in the last minutes of December 31', () => {
    expect(yearBeingWaitedFor(at(2026, 12, 31, 23, 59, 52))).toBe(2027);
    expect(yearBeingWaitedFor(at(2026, 12, 31, 23, 60 - WATCH_MINUTES, 0))).toBe(2027);
    expect(yearBeingWaitedFor(at(2026, 12, 31, 23, 60 - WATCH_MINUTES - 1, 59))).toBeNull();
    expect(yearBeingWaitedFor(at(2026, 12, 30, 23, 59, 59))).toBeNull();
    expect(yearBeingWaitedFor(at(2026, 6, 15, 12, 0, 0))).toBeNull();
  });

  it('is over the moment the year turns', () => {
    expect(yearBeingWaitedFor(at(2027, 1, 1, 0, 0, 0))).toBeNull();
  });
});

describe('secondsToMidnight', () => {
  it('counts whole seconds, rounding up', () => {
    expect(secondsToMidnight(at(2026, 12, 31, 23, 59, 50))).toBe(10);
    expect(secondsToMidnight(at(2026, 12, 31, 23, 59, 50, 8))).toBe(10);
    expect(secondsToMidnight(at(2026, 12, 31, 23, 59, 59, 8))).toBe(1);
    expect(secondsToMidnight(at(2026, 12, 31, 23, 59, 59, 999))).toBe(1);
  });
});

describe('yearJustBegun', () => {
  it('is the new year for a short while after midnight, and never otherwise', () => {
    expect(yearJustBegun(at(2027, 1, 1, 0, 0, 0))).toBe(2027);
    expect(yearJustBegun(new Date(at(2027, 1, 1, 0, 0, 0).getTime() + GRACE_MS - 1))).toBe(2027);
    expect(yearJustBegun(new Date(at(2027, 1, 1, 0, 0, 0).getTime() + GRACE_MS))).toBeNull();
    expect(yearJustBegun(at(2026, 12, 31, 23, 59, 59, 999))).toBeNull();
    expect(yearJustBegun(at(2027, 1, 1, 9, 0, 0))).toBeNull();
  });
});

describe('midnightTick', () => {
  it('does nothing on an ordinary day, and looks again rarely', () => {
    const tick = midnightTick(at(2026, 6, 15, 12, 0, 0), null, NONE, 'here');
    expect(tick).toMatchObject({ armed: null, countdown: null, fire: null, had: null });
    expect(tick.nextCheckMs).toBeGreaterThanOrEqual(60_000);
  });

  it('wakes up in time for the watch, however long it slept before', () => {
    const early = at(2026, 12, 31, 23, 40, 0);
    const tick = midnightTick(early, null, NONE, 'here');
    const next = new Date(early.getTime() + tick.nextCheckMs);
    expect(yearBeingWaitedFor(next)).toBe(2027);
    expect(secondsToMidnight(next)).toBeGreaterThan(COUNTDOWN_SECONDS);
  });

  it('counts any look at the app on December 31 as being there', () => {
    expect(midnightTick(at(2026, 12, 31, 9, 0, 0), null, NONE, 'here')).toMatchObject({ armed: 2027, countdown: null, fire: null });
    expect(midnightTick(at(2026, 12, 31, 20, 15, 0), null, NONE, 'opening').armed).toBe(2027);
    // Not a phone that lay in a pocket with the app open behind the dark screen.
    expect(midnightTick(at(2026, 12, 31, 9, 0, 0), null, NONE, 'away').armed).toBeNull();
    // But putting it away afterwards changes nothing.
    expect(midnightTick(at(2026, 12, 31, 22, 0, 0), 2027, NONE, 'away').armed).toBe(2027);
  });

  it('looks rarely until the last minutes, then every second, on the second', () => {
    expect(midnightTick(at(2026, 12, 31, 20, 0, 0), 2027, NONE, 'here').nextCheckMs).toBeGreaterThanOrEqual(60_000);
    const tick = midnightTick(at(2026, 12, 31, 23, 58, 30, 250), null, NONE, 'here');
    expect(tick).toMatchObject({ armed: 2027, countdown: null, fire: null });
    expect(tick.nextCheckMs).toBeGreaterThan(750);
    expect(tick.nextCheckMs).toBeLessThan(770);
  });

  it('counts the last ten seconds and no more, and only where they can be seen', () => {
    expect(midnightTick(at(2026, 12, 31, 23, 59, 49, 8), 2027, NONE, 'here').countdown).toBeNull();
    expect(midnightTick(at(2026, 12, 31, 23, 59, 50, 8), 2027, NONE, 'here').countdown).toBe(10);
    expect(midnightTick(at(2026, 12, 31, 23, 59, 59, 8), 2027, NONE, 'here').countdown).toBe(1);
    expect(midnightTick(at(2026, 12, 31, 23, 59, 55), 2027, NONE, 'opening').countdown).toBeNull();
    expect(midnightTick(at(2026, 12, 31, 23, 59, 55), 2027, NONE, 'away').countdown).toBeNull();
  });

  it('fires at midnight for a phone that watched it come', () => {
    const tick = midnightTick(at(2027, 1, 1, 0, 0, 0, 8), 2027, NONE, 'here');
    expect(tick).toMatchObject({ armed: 2027, countdown: null, fire: 2027 });
  });

  it('keeps the moment for ten minutes, for a phone picked back up', () => {
    const away = midnightTick(at(2027, 1, 1, 0, 0, 1), 2027, NONE, 'away');
    expect(away).toMatchObject({ armed: 2027, fire: null, had: null });
    // Nothing can happen before the phone is picked up, and that is a look of its own.
    expect(away.nextCheckMs).toBeGreaterThanOrEqual(60_000);
    expect(midnightTick(at(2027, 1, 1, 0, 0, 40), 2027, NONE, 'here').fire).toBe(2027);
    expect(midnightTick(at(2027, 1, 1, 0, 9, 59), 2027, NONE, 'here').fire).toBe(2027);
    expect(midnightTick(at(2027, 1, 1, 0, 10, 0), 2027, NONE, 'here')).toMatchObject({ armed: null, fire: null });
  });

  it('does not fire for a phone that was not there the day before', () => {
    expect(midnightTick(at(2027, 1, 1, 0, 0, 5), null, NONE, 'here').fire).toBeNull();
    expect(midnightTick(at(2027, 1, 1, 0, 0, 5), 2026, NONE, 'here')).toMatchObject({ armed: null, fire: null });
  });

  it('leaves midnight to the opening, and plays right after one that ends in time', () => {
    const soon = midnightTick(new Date(midnight + OPENING_GRACE_MS - 1000), 2027, NONE, 'opening');
    expect(soon).toMatchObject({ armed: 2027, fire: null, had: null });
    expect(soon.nextCheckMs).toBeLessThan(1100);
    expect(midnightTick(new Date(midnight + OPENING_GRACE_MS), 2027, NONE, 'opening')).toMatchObject({ fire: null, had: 2027 });
  });

  it('does not fire or count once that year has been seen', () => {
    const seen = { '2027': true } as const;
    expect(midnightTick(at(2026, 12, 31, 23, 59, 55), 2027, seen, 'here')).toMatchObject({ countdown: null, fire: null });
    expect(midnightTick(at(2027, 1, 1, 0, 0, 1), 2027, seen, 'here')).toMatchObject({ armed: null, fire: null });
    expect(midnightTick(at(2027, 1, 1, 0, 5, 0), 2027, seen, 'opening').had).toBeNull();
  });

  it('runs a whole last minute without firing early or twice', () => {
    let armed: number | null = null;
    let seen: Record<string, true> = {};
    let clock = at(2026, 12, 31, 23, 59, 0).getTime();
    const counted: number[] = [];
    const fired: number[] = [];
    const end = at(2027, 1, 1, 0, 0, 10).getTime();
    while (clock < end) {
      const tick = midnightTick(new Date(clock), armed, seen, 'here');
      armed = tick.armed;
      if (tick.countdown !== null) counted.push(tick.countdown);
      if (tick.fire !== null) {
        fired.push(clock);
        seen = { ...seen, [String(tick.fire)]: true };
      }
      clock += tick.nextCheckMs;
    }
    expect(counted).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(fired).toHaveLength(1);
    // Within a few milliseconds of the stroke.
    expect(fired[0] - midnight).toBeLessThan(20);
    expect(fired[0]).toBeGreaterThanOrEqual(midnight);
  });
});
