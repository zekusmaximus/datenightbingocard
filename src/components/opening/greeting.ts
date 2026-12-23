// The one line of the opening that looks at the clock.
import { now } from '@/lib/clock';
import { newYearInstant } from '@/lib/dates';

/** True from midnight on 1 January of the card's year, by this phone's clock. */
export function newYearHasCome(year: number, at: Date = now()): boolean {
  return at.getTime() >= newYearInstant(year).getTime();
}

/**
 * The line under the year. "Happy New Year" is only said once it is true; on New
 * Year's Eve before midnight the year "starts here" instead.
 */
export function yearGreeting(year: number, name: string, at: Date = now()): string {
  const to = name.trim() ? `, ${name.trim()}` : '';
  return newYearHasCome(year, at) ? `Happy New Year${to}.` : `${year} starts here${to}.`;
}
