// When is it midnight on New Year's Eve? Pure functions over a Date, so the last
// minute of the year can be tested without waiting for it.

/** How long before midnight the app starts looking at the clock every second. */
export const WATCH_MINUTES = 5;
/** The last seconds are counted out loud on a ball. */
export const COUNTDOWN_SECONDS = 10;
/** A phone picked up this soon after midnight still gets the moment. Nobody looks at one on the stroke. */
export const GRACE_MS = 10 * 60_000;
/** The opening turns the year itself. A phone that is still in it by now has had its midnight. */
export const OPENING_GRACE_MS = 90_000;

const SLOW_CHECK_MS = 30 * 60_000;

/** The instant the year after `at`'s begins, in local time. */
function nextMidnight(at: Date): Date {
  return new Date(at.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
}

/** How long the year has been running. */
function msIntoYear(at: Date): number {
  return at.getTime() - new Date(at.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
}

/** The year that begins tonight, on 31 December. */
export function yearBeginningTonight(at: Date): number | null {
  return at.getMonth() === 11 && at.getDate() === 31 ? at.getFullYear() + 1 : null;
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

/** The year that has only just begun, if `at` is in the first minutes of 1 January. */
export function yearJustBegun(at: Date): number | null {
  return msIntoYear(at) < GRACE_MS ? at.getFullYear() : null;
}

export type Where =
  /** The app is on screen, on a page where the moment can play. */
  | 'here'
  /** The app is on screen, and the opening is playing or about to. */
  | 'opening'
  /** The screen is off, or something else is on it. */
  | 'away';

export interface MidnightTick {
  /** The year this phone is there for: the app was looked at on the last day before it. */
  armed: number | null;
  /** Seconds to show on the ball, during the countdown. */
  countdown: number | null;
  /** The year to celebrate, right now. Stays set through the grace period until it is marked seen. */
  fire: number | null;
  /** The year whose midnight the opening has taken care of: to be marked seen as it is. */
  had: number | null;
  /** How long to wait before looking at the clock again. (Coming back on screen is a look too.) */
  nextCheckMs: number;
}

/**
 * One look at the clock. `armed` is what the previous look returned; `seen` is the
 * years whose moment this phone has already shown.
 */
export function midnightTick(at: Date, armed: number | null, seen: Readonly<Record<string, true>>, where: Where): MidnightTick {
  // Land just after each whole second, so the count changes when the clock does.
  const toNextSecond = 1000 - (at.getTime() % 1000) + 8;
  const untilWatch = nextMidnight(at).getTime() - WATCH_MINUTES * 60_000 - at.getTime();
  const rarely = Math.min(SLOW_CHECK_MS, Math.max(250, untilWatch + 20));
  const quiet: MidnightTick = { armed: null, countdown: null, fire: null, had: null, nextCheckMs: rarely };

  const tonight = yearBeginningTonight(at);
  if (tonight !== null) {
    const there = where === 'away' ? armed : tonight;
    if (yearBeingWaitedFor(at) === null) return { ...quiet, armed: there };
    const left = secondsToMidnight(at);
    const counting = where === 'here' && left <= COUNTDOWN_SECONDS && !seen[String(tonight)];
    return { ...quiet, armed: there, countdown: counting ? left : null, nextCheckMs: toNextSecond };
  }

  const begun = yearJustBegun(at);
  if (begun === null || armed !== begun || seen[String(begun)]) return quiet;
  if (where === 'here') return { ...quiet, armed, fire: begun, nextCheckMs: toNextSecond };
  if (where === 'opening') return { ...quiet, armed, had: msIntoYear(at) >= OPENING_GRACE_MS ? begun : null, nextCheckMs: toNextSecond };
  return { ...quiet, armed };
}
