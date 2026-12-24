// The line under the year. It goes by the clock, so that it is true when it is read.
import { now } from '@/lib/clock';
import { newYearInstant } from '@/lib/dates';

/** True from midnight on 1 January of the card's year, by this phone's clock. */
export function newYearHasCome(year: number, at: Date = now()): boolean {
  return at.getTime() >= newYearInstant(year).getTime();
}

/**
 * "Happy New Year" is only said once it is; on New Year's Eve before midnight, the year
 * that fills the screen above this line "starts here" instead.
 */
export function yearGreeting(year: number, name: string, at: Date = now()): string {
  const to = name.trim() ? `, ${name.trim()}` : '';
  return newYearHasCome(year, at) ? `Happy New Year${to}.` : `It starts here${to}.`;
}
