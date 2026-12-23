// The keepers: the dates that happened, as the page and the memory book tell them.
// Pure functions over what the store holds; nothing here looks at dates that did not
// happen, so nothing built on it can count them.
import { happenedText } from '@/components/kept/kept';
import { isSealedFor, keptDates, photosOf, squaresOf } from '@/lib/cards';
import { formatLongDay, toDay } from '@/lib/dates';
import { skinFor } from '@/lib/skin';
import { personaName, type Board, type Persona, type Photo, type Square } from '@/types';

export interface KeeperLine {
  who: Persona;
  name: string;
  text: string;
}

/** One date that happened. */
export interface Keeper {
  id: string;
  position: number;
  isFree: boolean;
  title: string;
  /** A sentence under the title that is not theirs: only the free space has one. */
  aside: string;
  /** "Saturday, February 14, 2027", or "February 2026" on a 2026 card. Empty when no day was set. */
  when: string;
  /** 1 to 5, or null when they did not say. */
  rating: number | null;
  /** Only the lines that were written. */
  lines: KeeperLine[];
  notes: string;
  /** Oldest first: the first is the one shown large. */
  photos: Photo[];
}

export const FREE_TITLE = 'Free space';
export const FREE_ASIDE = 'The night the card was opened.';

const clean = (text: string | null | undefined): string => (text ?? '').trim();

function ratingOf(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const whole = Math.round(value);
  return whole >= 1 && whole <= 5 ? whole : null;
}

function titleOf(square: Square, persona: Persona | null): string {
  if (square.is_free) return FREE_TITLE;
  // A square that was daubed while still sealed keeps its words from the other phone.
  if (isSealedFor(square, persona)) return clean(square.teaser) || 'A sealed square';
  return clean(square.title) || 'A date';
}

/** A card's kept dates, oldest first, as this phone may read them. */
export function keepersOf(
  board: Board,
  squares: readonly Square[],
  photos: readonly Photo[],
  persona: Persona | null,
): Keeper[] {
  return keptDates(squaresOf(squares, board.id)).map((square) => {
    const lines: KeeperLine[] = [];
    for (const who of ['a', 'b'] as const) {
      const text = clean(who === 'a' ? square.line_a : square.line_b);
      if (text) lines.push({ who, name: personaName(board, who), text });
    }
    return {
      id: square.id,
      position: square.position,
      isFree: square.is_free,
      title: titleOf(square, persona),
      aside: square.is_free ? FREE_ASIDE : '',
      when: happenedText(board, square.completed_at),
      rating: ratingOf(square.vibe_rating),
      lines,
      notes: clean(square.date_notes),
      photos: photosOf(photos, square.id),
    };
  });
}

/** "11:42 pm", by the phone's own clock. */
export function clockTime(at: Date): string {
  const hours = at.getHours();
  return `${hours % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'am' : 'pm'}`;
}

export interface GiftWords {
  /** "Given by Jeff on Thursday, December 31, 2026." */
  given: string;
  /** "Opened at 11:42 pm." Null until the card has been opened. */
  opened: string | null;
  /** The giver's line, without quotation marks. Null when there is none. */
  dedication: string | null;
  giver: string;
}

function instant(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** What a gifted card says about being given. Null for a card nobody gave, or one still being prepared. */
export function giftWords(board: Board): GiftWords | null {
  const released = instant(board.released_at);
  if (board.given_by === null || !released) return null;
  const giver = personaName(board, board.given_by);
  const givenDay = toDay(released);
  const opened = instant(board.opened_at);
  let openedWords: string | null = null;
  if (opened) {
    const time = clockTime(opened);
    // A bare time means the night it was given; any other day is named.
    openedWords = toDay(opened) === givenDay ? `Opened at ${time}.` : `Opened on ${formatLongDay(toDay(opened))} at ${time}.`;
  }
  return {
    given: `Given by ${giver} on ${formatLongDay(givenDay)}.`,
    opened: openedWords,
    dedication: clean(board.dedication) || null,
    giver,
  };
}

/** Where a tap on a stub goes: the square's own sheet, on whichever screen shows that card. */
export function keeperLink(board: Pick<Board, 'id' | 'year'>, activeBoardId: string | null | undefined, squareId: string): string {
  if (board.id === activeBoardId && skinFor(board) === 'hall') return `/?sq=${squareId}`;
  return `/kept/${board.id}?sq=${squareId}`;
}

/** The way back to the card whose keepers are showing. */
export function cardLink(board: Pick<Board, 'id'>, activeBoardId: string | null | undefined): string {
  return board.id === activeBoardId ? '/' : `/kept/${board.id}`;
}

/** "{board_title}-memory-book.pdf", without the characters a file name cannot hold. */
export function bookFileName(board: Pick<Board, 'board_title'>): string {
  const title = board.board_title
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  return `${title || 'Date bingo'}-memory-book.pdf`;
}
