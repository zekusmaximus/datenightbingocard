// Whether a year has begun, by this phone's clock, for a screen that may well be open
// as it does.
import { useEffect, useState } from 'react';
import { nowMs } from '@/lib/clock';
import { newYearInstant } from '@/lib/dates';

/** The longest a browser can wait. Asked for longer, it does not wait at all. */
const LONGEST_WAIT_MS = 2 ** 31 - 1;

const msUntil = (year: number) => newYearInstant(year).getTime() - nowMs();

export function useYearHasCome(year: number): boolean {
  const [come, setCome] = useState(() => msUntil(year) <= 0);
  useEffect(() => {
    if (come) return;
    let timer: number | undefined;
    const look = () => {
      window.clearTimeout(timer);
      const left = msUntil(year);
      if (left <= 0) setCome(true);
      else timer = window.setTimeout(look, Math.min(left, LONGEST_WAIT_MS));
    };
    look();
    // A phone that was asleep at midnight: its timers were too.
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [come, year]);
  return come;
}
