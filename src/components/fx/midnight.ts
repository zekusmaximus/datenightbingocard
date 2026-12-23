// When is it midnight on New Year's Eve? Pure functions over a Date, so the last
// minute of the year can be tested without waiting for it.

/** How long before midnight the app starts looking at the clock every second. */
export const WATCH_MINUTES = 5;
/** The last seconds are counted out loud on a ball. */
export const COUNTDOWN_SECONDS = 10;
/** A phone picked back up this soon after midnight still gets the moment. */
export const GRACE_MS = 90_000;

const SLOW_CHECK_MS = 30 * 60_000;

/** The instant the year after `at`'s begins, in local time. */
function nextMidnight(at: Date): Date {
  return new Date(at.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
}

/** The year about to begin, if `at` is in the last minutes of 31 December. */
export function yearBeingWaitedFor(at: Date): number | null {
  const left = nextMidnight(at).getTime() - at.getTime();
  return left > 0 && left <= WATCH_MINUTES * 60_000 ? at.getFullYear() + 1 : null;
}

/** Whole seconds until the year turns, rounded up: 10 at 23:59:50, 1 at 23:59:59. */
export function secondsToMidnight(at: Date): number {
  return Math.ceil((nextMidnight(at).getTime() - at.getTime()) / 1000);
}

/** The year that has only just begun, if `at` is in the first moments of 1 January. */
export function yearJustBegun(at: Date): number | null {
  const since = at.getTime() - new Date(at.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
  return since >= 0 && since < GRACE_MS ? at.getFullYear() : null;
}

export interface MidnightTick {
  /** The year this phone has watched approach. The moment is only for a phone that was there for it. */
  armed: number | null;
  /** Seconds to show on the ball, during the countdown. */
  countdown: number | null;
  /** The year to celebrate, right now. Stays set through the grace period until it is marked seen. */
  fire: number | null;
  /** How long to wait before looking at the clock again. */
  nextCheckMs: number;
}

/**
 * One look at the clock. `armed` is what the previous look returned; `seen` is the
 * years whose moment this phone has already shown.
 */
export function midnightTick(at: Date, armed: number | null, seen: Readonly<Record<string, true>>): MidnightTick {
  // Land just after each whole second, so the count changes when the clock does.
  const toNextSecond = 1000 - (at.getTime() % 1000) + 8;

  const waiting = yearBeingWaitedFor(at);
  if (waiting !== null) {
    if (seen[String(waiting)]) return { armed: null, countdown: null, fire: null, nextCheckMs: toNextSecond };
    const left = secondsToMidnight(at);
    return { armed: waiting, countdown: left <= COUNTDOWN_SECONDS ? left : null, fire: null, nextCheckMs: toNextSecond };
  }

  const begun = yearJustBegun(at);
  if (begun !== null && armed === begun && !seen[String(begun)]) {
    return { armed, countdown: null, fire: begun, nextCheckMs: toNextSecond };
  }

  const untilWatch = nextMidnight(at).getTime() - WATCH_MINUTES * 60_000 - at.getTime();
  return { armed: null, countdown: null, fire: null, nextCheckMs: Math.min(SLOW_CHECK_MS, Math.max(250, untilWatch + 20)) };
}
