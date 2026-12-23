import { describe, expect, it } from 'vitest';
import { COUNTDOWN_SECONDS, GRACE_MS, WATCH_MINUTES, midnightTick, secondsToMidnight, yearBeingWaitedFor, yearJustBegun } from './midnight';

// Local times, as the phone sees them.
const at = (year: number, month: number, day: number, h: number, m: number, s: number, ms = 0) => new Date(year, month - 1, day, h, m, s, ms);
const NONE = {};

describe('yearBeingWaitedFor', () => {
  it('is the coming year only in the last minutes of 31 December', () => {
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
    const tick = midnightTick(at(2026, 6, 15, 12, 0, 0), null, NONE);
    expect(tick).toMatchObject({ armed: null, countdown: null, fire: null });
    expect(tick.nextCheckMs).toBeGreaterThanOrEqual(60_000);
  });

  it('wakes up in time for the watch, however long it slept before', () => {
    const early = at(2026, 12, 31, 23, 40, 0);
    const tick = midnightTick(early, null, NONE);
    const next = new Date(early.getTime() + tick.nextCheckMs);
    expect(yearBeingWaitedFor(next)).toBe(2027);
    expect(secondsToMidnight(next)).toBeGreaterThan(COUNTDOWN_SECONDS);
  });

  it('arms in the last minutes and looks every second, on the second', () => {
    const tick = midnightTick(at(2026, 12, 31, 23, 58, 30, 250), null, NONE);
    expect(tick).toMatchObject({ armed: 2027, countdown: null, fire: null });
    expect(tick.nextCheckMs).toBeGreaterThan(750);
    expect(tick.nextCheckMs).toBeLessThan(770);
  });

  it('counts the last ten seconds and no more', () => {
    expect(midnightTick(at(2026, 12, 31, 23, 59, 49, 8), 2027, NONE).countdown).toBeNull();
    expect(midnightTick(at(2026, 12, 31, 23, 59, 50, 8), 2027, NONE).countdown).toBe(10);
    expect(midnightTick(at(2026, 12, 31, 23, 59, 59, 8), 2027, NONE).countdown).toBe(1);
  });

  it('fires at midnight for a phone that watched it come', () => {
    const tick = midnightTick(at(2027, 1, 1, 0, 0, 0, 8), 2027, NONE);
    expect(tick).toMatchObject({ armed: 2027, countdown: null, fire: 2027 });
  });

  it('keeps offering the moment through the grace period, for a phone picked back up', () => {
    expect(midnightTick(at(2027, 1, 1, 0, 0, 40), 2027, NONE).fire).toBe(2027);
    expect(midnightTick(at(2027, 1, 1, 0, 2, 0), 2027, NONE)).toMatchObject({ armed: null, fire: null });
  });

  it('does not fire for a phone opened after midnight', () => {
    expect(midnightTick(at(2027, 1, 1, 0, 0, 5), null, NONE).fire).toBeNull();
  });

  it('does not fire, count or arm once that year has been seen', () => {
    const seen = { '2027': true } as const;
    expect(midnightTick(at(2026, 12, 31, 23, 59, 55), null, seen)).toMatchObject({ armed: null, countdown: null, fire: null });
    expect(midnightTick(at(2027, 1, 1, 0, 0, 1), 2027, seen).fire).toBeNull();
  });

  it('runs a whole last minute without firing early or twice', () => {
    let armed: number | null = null;
    let seen: Record<string, true> = {};
    let clock = at(2026, 12, 31, 23, 59, 0).getTime();
    const counted: number[] = [];
    const fired: number[] = [];
    const end = at(2027, 1, 1, 0, 0, 10).getTime();
    while (clock < end) {
      const tick = midnightTick(new Date(clock), armed, seen);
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
    expect(fired[0] - at(2027, 1, 1, 0, 0, 0).getTime()).toBeLessThan(20);
    expect(fired[0]).toBeGreaterThanOrEqual(at(2027, 1, 1, 0, 0, 0).getTime());
  });
});
