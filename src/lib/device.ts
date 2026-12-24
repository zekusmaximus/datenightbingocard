// What kind of phone this is, for the few places where it matters.

/** True when the app runs from the home screen rather than in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

/** iPhone or iPad, including iPadOS that reports itself as a Mac. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** No finger is on and off the screen again in less than this. */
const SHORTEST_TOUCH_MS = 30;

/**
 * True when a touch that just ended was made up. A double tap with VoiceOver sends the page
 * a touch that is over at once, and then a click: the click is what the person meant.
 */
export function isMadeUpTouch(beganAt: number, end: { timeStamp: number; pointerType: string }): boolean {
  return end.pointerType === 'touch' && end.timeStamp - beganAt < SHORTEST_TOUCH_MS;
}
