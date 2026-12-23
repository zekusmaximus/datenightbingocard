// What the memory book says, worked out from the card before any page is drawn.
// Pure: no PDF code is loaded to compute it, so it can be tested on its own and the
// heavy renderer only arrives when the book is actually made.
import { bookFileName, giftWords, keepersOf, FREE_TITLE, type KeeperLine } from '@/components/keepers/keepers';
import { coupleNames } from '@/lib/cardCopy';
import { squaresOf } from '@/lib/cards';
import type { Board, Persona, Photo, Square } from '@/types';

/** One square of the card as the book prints it. */
export interface BookCell {
  position: number;
  /** Empty for a blank square and for one that is still sealed. */
  title: string;
  happened: boolean;
  isFree: boolean;
}

export interface BookPhoto {
  /** Where the full photo is stored. */
  path: string;
  width: number | null;
  height: number | null;
}

/** One page: a date that happened. */
export interface BookEntry {
  id: string;
  title: string;
  aside: string;
  teaser: string;
  when: string;
  rating: number | null;
  lines: KeeperLine[];
  notes: string;
  photos: BookPhoto[];
}

export interface BookDedication {
  text: string;
  giver: string;
  /** "Given by Jeff on Thursday, December 31, 2026." */
  given: string;
}

export interface BookContent {
  title: string;
  names: string;
  year: number;
  /** 25 squares in card order. */
  cells: BookCell[];
  /** Oldest first. */
  entries: BookEntry[];
  dedication: BookDedication | null;
  fileName: string;
}

/**
 * Text the book's fonts can print. They are Latin fonts: an emoji or a symbol they do
 * not hold would come out as an empty box (as last year's hearts did), so those are
 * left out and the words around them close up.
 */
export function printable(text: string | null | undefined): string {
  return (text ?? '')
    // Pictographs, flag letters, skin tones, and the joiners and selectors that glue them.
    .replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|\u200D|\uFE0E|\uFE0F|\u20E3/gu, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function cellOf(square: Square): BookCell {
  const happened = square.status === 'completed';
  // A book is paper that gets passed around: a square still under foil prints nothing,
  // whoever is holding the phone that made it.
  const sealed = square.is_surprise && !square.revealed_at;
  const title = square.is_free ? FREE_TITLE : sealed ? '' : printable(square.title);
  return { position: square.position, title, happened, isFree: square.is_free };
}

export function bookContent(
  board: Board,
  squares: readonly Square[],
  photos: readonly Photo[],
  persona: Persona | null,
): BookContent {
  const own = squaresOf(squares, board.id);
  const byId = new Map(own.map((s) => [s.id, s]));
  const gift = giftWords(board);
  const dedication = printable(gift?.dedication);

  return {
    title: printable(board.board_title) || `Date bingo ${board.year}`,
    names: printable(coupleNames(board)),
    year: board.year,
    cells: own.map(cellOf),
    entries: keepersOf(board, squares, photos, persona).map((keeper) => {
      const square = byId.get(keeper.id);
      const sealed = Boolean(square && square.is_surprise && !square.revealed_at);
      return {
        id: keeper.id,
        title: sealed ? 'A sealed square' : printable(keeper.title) || 'A date',
        aside: keeper.aside,
        // A sealed square's teaser is the only word of it the other person has seen.
        teaser: keeper.isFree ? '' : printable(square?.teaser),
        when: keeper.when,
        rating: keeper.rating,
        lines: keeper.lines
          .map((line) => ({ ...line, name: printable(line.name), text: printable(line.text) }))
          .filter((line) => line.text !== ''),
        notes: printable(keeper.notes),
        photos: keeper.photos.map((photo) => ({ path: photo.storage_path, width: photo.width, height: photo.height })),
      };
    }),
    dedication: gift && dedication ? { text: dedication, giver: printable(gift.giver), given: printable(gift.given) } : null,
    fileName: bookFileName(board),
  };
}

/** Every stored photo the book wants, once each, in the order the pages use them. */
export function bookPhotoPaths(content: BookContent): string[] {
  return [...new Set(content.entries.flatMap((entry) => entry.photos.map((photo) => photo.path)))];
}

/** A photo made ready for the page. */
export interface BookImage {
  /** A data URL: the page never has to go and fetch anything. */
  src: string;
  width: number;
  height: number;
}

/** Fits a picture inside a box without stretching it. */
export function fitInside(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: maxWidth, height: maxHeight };
  const scale = Math.min(maxWidth / width, maxHeight / height);
  return { width: width * scale, height: height * scale };
}
