// Dates on the card are calendar days ("2027-02-14"), not instants. They are read and
// written in the phone's own time zone, so a date marked done at 9pm on New Year's Eve
// is New Year's Eve, and "2027-01-01" never shows up as December 31.
import { now } from './clock';

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as YYYY-MM-DD. */
export function toDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function today(): string {
  return toDay(now());
}

/** Parses YYYY-MM-DD as local midnight. Returns null for anything else. */
export function parseDay(day: string | null | undefined): Date | null {
  if (!day) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isValidDay(day: string | null | undefined): day is string {
  const d = parseDay(day);
  return d !== null && toDay(d) === day;
}

const LONG = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const MEDIUM = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' });

/** "Saturday, February 14, 2027" */
export function formatLongDay(day: string | null | undefined): string {
  const d = parseDay(day);
  return d ? LONG.format(d) : '';
}

/** "February 14, 2027" */
export function formatDay(day: string | null | undefined): string {
  const d = parseDay(day);
  return d ? MEDIUM.format(d) : '';
}

/** "Feb 14" */
export function formatShortDay(day: string | null | undefined): string {
  const d = parseDay(day);
  return d ? SHORT.format(d) : '';
}

/** "February" */
export function monthName(day: string | null | undefined): string {
  const d = parseDay(day);
  return d ? MONTH.format(d) : '';
}

export function weekdayName(day: string | null | undefined): string {
  const d = parseDay(day);
  return d ? WEEKDAY.format(d) : '';
}

/** Whole days from a to b (b - a), by calendar day. */
export function daysBetween(a: string, b: string): number {
  const da = parseDay(a);
  const db = parseDay(b);
  if (!da || !db) return 0;
  const utcA = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const utcB = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

export function addDays(day: string, amount: number): string {
  const d = parseDay(day);
  if (!d) return day;
  d.setDate(d.getDate() + amount);
  return toDay(d);
}

/** "today", "tomorrow", "in 3 days", "yesterday", "5 days ago", or the date itself beyond two weeks. */
export function relativeDay(day: string, from: string = today()): string {
  const diff = daysBetween(from, day);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  if (diff > 1 && diff <= 14) return `in ${diff} days`;
  if (diff < -1 && diff >= -14) return `${-diff} days ago`;
  return formatShortDay(day);
}

/** Midnight that starts the given year, local time. */
export function newYearInstant(year: number): Date {
  return new Date(year, 0, 1, 0, 0, 0, 0);
}

export interface Countdown {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  /** True once the moment has passed. */
  done: boolean;
}

export function countdownTo(target: Date, from: Date = now()): Countdown {
  const totalMs = target.getTime() - from.getTime();
  if (totalMs <= 0) return { totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  const totalSeconds = Math.ceil(totalMs / 1000);
  return {
    totalMs,
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    done: false,
  };
}
