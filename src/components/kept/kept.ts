// The small decisions behind last year's card: how a date is said, which months can
// be tapped for "roughly when", and where an idea went when it was brought forward.
// Pure functions; the clock and the day are passed in.
import { blankSquares, squaresOf } from '@/lib/cards';
import { formatLongDay, isValidDay, monthName, parseDay } from '@/lib/dates';
import { skinFor } from '@/lib/skin';
import type { Board, Persona, Square } from '@/types';

const pad = (n: number) => String(n).padStart(2, '0');

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/**
 * When a date happened, in words. The 2026 app stored the day its box was ticked, in
 * UTC, which can be a day out: for that card only the month and year are said.
 */
export function happenedText(board: Pick<Board, 'year'>, day: string | null | undefined): string {
  const date = parseDay(day);
  if (!date) return '';
  return skinFor(board) === '2026' ? `${monthName(day)} ${date.getFullYear()}` : formatLongDay(day);
}

export interface MonthChoice {
  /** 0 for January. */
  index: number;
  /** "Jan" */
  label: string;
  /** "January" */
  name: string;
  /** What a tap picks: the 15th, or today while the 15th is still ahead. Null for a month that has not begun. */
  day: string | null;
}

/** The day a tap on a month stands for. Never in the future. */
export function dayForMonth(year: number, monthIndex: number, today: string): string | null {
  const month = `${year}-${pad(monthIndex + 1)}`;
  if (`${month}-01` > today) return null;
  const middle = `${month}-15`;
  return middle <= today ? middle : today;
}

/** The twelve months of a card's year, for "Roughly when?". */
export function monthChoices(year: number, today: string): MonthChoice[] {
  return SHORT_MONTHS.map((label, index) => ({
    index,
    label,
    name: monthName(`${year}-${pad(index + 1)}-01`),
    day: dayForMonth(year, index, today),
  }));
}

/** Which month chip a day lights up: its month, when the day falls in the card's year. */
export function monthIndexOf(day: string | null | undefined, year: number): number | null {
  const date = parseDay(day);
  return date && date.getFullYear() === year ? date.getMonth() : null;
}

/** A real calendar day that has already come. */
export function isPastOrToday(day: string | null | undefined, today: string): day is string {
  return isValidDay(day) && day <= today;
}

/** Where "Roughly when?" starts: today for a card whose year is still running, otherwise nothing. */
export function startingDay(year: number, today: string): string | null {
  return monthIndexOf(today, year) === null ? null : today;
}

export type NextCard =
  /** Nobody has started it, as far as any phone can tell. */
  | 'none'
  /** It is on this phone. */
  | 'here'
  /** The person this phone belongs to started it as a gift, and not on this phone. */
  | 'elsewhere'
  /** Somebody has started it, and it is not this phone's to know. Nothing may be said of it. */
  | 'hushed';

/**
 * Where next year's card stands, as far as this phone may be told. One that is being
 * prepared as a surprise is mentioned to the person preparing it and to nobody else,
 * a phone that has not said whose it is included.
 */
export function nextCard(
  board: Pick<Board, 'next_started_at' | 'next_started_by'>,
  newer: Board | null,
  persona: Persona | null,
): NextCard {
  if (newer) return 'here';
  if (board.next_started_at === null) return 'none';
  return persona !== null && board.next_started_by === persona ? 'elsewhere' : 'hushed';
}

/** The line above "Make the {year} card", for as long as it is true. */
export function nextYearLine(cardYear: number, at: Date): string | null {
  return at.getFullYear() === cardYear + 1 ? `It’s ${cardYear + 1}.` : null;
}

/** The square on a newer card that an idea was brought to, if it was. */
export function broughtTo(squares: readonly Square[], newerBoardId: string, squareId: string): Square | null {
  return squares.find((s) => s.board_id === newerBoardId && s.carried_from === squareId) ?? null;
}

/** The blank square on a newer card that the next idea brought forward lands on. */
export function landingSquare(squares: readonly Square[], newerBoardId: string): Square | null {
  return blankSquares(squaresOf(squares, newerBoardId))[0] ?? null;
}

/**
 * What a self-saving text field sends. Only spaces is nothing; a trailing space is part
 * of what is being typed until the field is left.
 */
export function textToSave(raw: string, leaving: boolean): string {
  if (raw.trim() === '') return '';
  return leaving ? raw.trim() : raw;
}

/** What a square says to a screen reader on last year's card. */
export function describeKeptSquare(board: Pick<Board, 'year'>, square: Pick<Square, 'title' | 'status' | 'completed_at' | 'is_free'>): string {
  const title = (square.title ?? '').trim() || (square.is_free ? 'Free space' : '');
  if (square.status === 'completed') {
    const when = happenedText(board, square.completed_at);
    const preposition = skinFor(board) === '2026' ? 'in' : 'on';
    return `${title || 'A date'}. Daubed${when ? ` ${preposition} ${when}` : ''}.`;
  }
  if (title === '') return 'Blank square. Add an idea.';
  return `${title}.`;
}
