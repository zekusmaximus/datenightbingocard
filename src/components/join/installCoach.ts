// When to suggest keeping the card on the Home Screen, and how.
//
// Safari forgets a site's sign-in after seven days without a visit; an app on the Home
// Screen is not affected. So the suggestion is worth making once, at a quiet moment,
// and never again.

/** How long the card has to have been on screen before the suggestion may appear. */
export const COACH_WAIT_MS = 20_000;

export interface CoachFacts {
  /** The app has loaded and this phone is on a card. */
  ready: boolean;
  hasCard: boolean;
  /** The opening has been played or skipped for the card on screen. */
  openingSeen: boolean;
  /** The suggestion has been answered on this phone before. */
  dismissed: boolean;
  /** Already running from the Home Screen. */
  standalone: boolean;
  ios: boolean;
  /** The browser has offered an install prompt. */
  canPrompt: boolean;
  pathname: string;
  search: string;
  /** COACH_WAIT_MS have passed since the card screen first appeared. */
  waited: boolean;
}

/** "ios": spell out Share, then Add to Home Screen. "prompt": the browser can install it itself. */
export type CoachKind = 'ios' | 'prompt';

/** The card screen with nothing open on it: no square's sheet, no first-night slip. */
export function isCardAtRest(pathname: string, search: string): boolean {
  if (pathname !== '/') return false;
  const params = new URLSearchParams(search);
  return !params.has('sq') && !params.has('first');
}

export function coachKind(facts: CoachFacts): CoachKind | null {
  if (!facts.ready || !facts.hasCard || !facts.openingSeen) return null;
  if (facts.dismissed || facts.standalone || !facts.waited) return null;
  if (!isCardAtRest(facts.pathname, facts.search)) return null;
  if (facts.ios) return 'ios';
  return facts.canPrompt ? 'prompt' : null;
}

/**
 * The manifest whose start address carries the couple code. A Home Screen app starts with
 * empty storage: with this it knows its card, where the browser reads it in time.
 */
export function joinAwareManifest(code: string): string {
  return `/api/manifest?j=${encodeURIComponent(code)}`;
}
