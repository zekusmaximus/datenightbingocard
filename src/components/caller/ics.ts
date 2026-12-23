// A called date, written out as a calendar file (RFC 5545) the phone's own calendar
// can take: one all-day event. This is the card's only way out into real life, and it
// goes one way: nothing here ever reminds anyone of anything.
import { addDays, isValidDay } from '@/lib/dates';

export interface CalendarEntry {
  /** Stable per square, so adding it again after changing the day moves the event. */
  uid: string;
  /** The local calendar day, YYYY-MM-DD. */
  day: string;
  title: string;
  description?: string | null;
  /** When the file was made. */
  stamp: Date;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** TEXT values: backslash, semicolon and comma are escaped, a line break becomes \n. */
export function escapeText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .replace(/[\\;,]/g, (c) => `\\${c}`)
    .replace(/\n/g, '\\n');
}

function octets(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/**
 * Lines longer than 75 octets continue on the next line after a single space. The
 * break never falls inside a character.
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const width = octets(char.codePointAt(0) ?? 0);
    if (size + width > 75) {
      parts.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += width;
  }
  parts.push(current);
  return parts.join('\r\n');
}

function compactDay(day: string): string {
  return day.slice(0, 10).replace(/-/g, '');
}

/** An instant in UTC, as DTSTAMP wants it. */
function utcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** The calendar file for one all-day date, or null when the day is not a real day. */
export function calendarFile({ uid, day, title, description, stamp }: CalendarEntry): string | null {
  if (!isValidDay(day)) return null;
  const summary = title.trim();
  const details = (description ?? '').trim();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Date Bingo//The caller//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid.replace(/[^A-Za-z0-9._-]/g, '')}@datebingo`,
    `DTSTAMP:${utcStamp(stamp)}`,
    `DTSTART;VALUE=DATE:${compactDay(day)}`,
    // An all-day event ends at the start of the next day.
    `DTEND;VALUE=DATE:${compactDay(addDays(day, 1))}`,
    `SUMMARY:${escapeText(summary)}`,
    ...(details ? [`DESCRIPTION:${escapeText(details)}`] : []),
    // A day pencilled in does not block the calendar out as busy.
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** "date-bingo-2027-03-06.ics" */
export function calendarFileName(day: string): string {
  return `date-bingo-${day.slice(0, 10)}.ics`;
}
