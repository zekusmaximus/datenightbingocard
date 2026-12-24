// The small sums behind the pieces of the square sheet: what a date stamp prints, what
// tapping a dab means, which prompt a line gets, what the hold ring asks when it is
// pressed instead of held. Pure, so they can be checked without a browser.
import { isValidDay, parseDay } from '@/lib/dates';
import { hashSeed } from '@/lib/ink';

// ------------------------------------------------------------------ the hold ring

/** How long the ring is held before the ink takes. */
export const HOLD_MS = 600;
/** How long the ink takes to recede when the ring is let go early. */
export const RECEDE_MS = 200;

export interface HoldConfirmCopy {
  title: string;
  confirmLabel: string;
}

/**
 * What the ring asks when it is pressed rather than held. A label of the form
 * "Hold to open" asks "Open it?"; anything else is a daub.
 */
export function holdConfirmCopy(label: string): HoldConfirmCopy {
  const verb = /^hold to (\p{L}+)$/iu.exec(label.trim())?.[1]?.toLowerCase() ?? 'daub';
  const capital = verb.charAt(0).toUpperCase() + verb.slice(1);
  return { title: `${capital} it?`, confirmLabel: `${capital} it` };
}

// ------------------------------------------------------------------ the date stamp

const SHORT_MONTH = new Intl.DateTimeFormat('en-US', { month: 'short' });

export interface StampParts {
  /** "14" */
  day: string;
  /** "Mar" */
  month: string;
}

/** What the face of a date stamp prints. Null when there is no day to print. */
export function stampParts(day: string | null | undefined): StampParts | null {
  const date = parseDay(day);
  return date ? { day: String(date.getDate()), month: SHORT_MONTH.format(date) } : null;
}

/** A postmark never lands quite straight: up to six degrees either way, fixed per day. */
export function stampTilt(day: string | null | undefined): number {
  return ((hashSeed(`tilt:${day ?? ''}`) % 9) - 4) * 1.5;
}

/** The day a picker handed back, if it is a real day and no later than `latest`. */
export function pickableDay(value: string, latest: string): string | null {
  return isValidDay(value) && value <= latest ? value : null;
}

// ------------------------------------------------------------------ the dabs

export const DAB_COUNT = 5;

/** A stored rating as a whole number of dabs, or null when there is none. */
export function dabValue(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const whole = Math.round(value);
  return whole >= 1 && whole <= DAB_COUNT ? whole : null;
}

/** Tapping a dab sets the rating to it; tapping the current one again clears it. */
export function tapDab(current: number | null, tapped: number): number | null {
  return current === tapped ? null : tapped;
}

/**
 * Where an arrow key takes the rating, the way a radio group moves. Null when the key
 * is not one of the group's.
 */
export function stepDab(current: number | null, key: string): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(DAB_COUNT, (current ?? 0) + 1);
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(1, (current ?? 2) - 1);
    case 'Home':
      return 1;
    case 'End':
      return DAB_COUNT;
    default:
      return null;
  }
}

// ------------------------------------------------------------------ one line each

export const LINE_PROMPTS = ["The part you’ll remember", 'What went wrong, the good kind', "What you’d do again"] as const;

/**
 * The prompt a line field shows. It rotates by square, and the second field of the
 * same square (`slot` 1) gets the next one along, so the two never read the same.
 */
export function linePrompt(squareId: string, slot: 0 | 1 = 0): string {
  return LINE_PROMPTS[(hashSeed(squareId) + slot) % LINE_PROMPTS.length];
}

// ------------------------------------------------------------------ the keyboard

/** A phone keyboard covers far more than this; a browser toolbar sliding away covers less. */
export const KEYBOARD_MIN_INSET = 140;

/** How much of the page the on-screen keyboard is covering, in CSS pixels. */
export function keyboardInset(layoutHeight: number, visualHeight: number, scale = 1): number {
  return Math.max(0, Math.round(layoutHeight - visualHeight * scale));
}
