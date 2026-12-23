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
 * Every character that all of the book's fonts hold (Latin, extended Latin and
 * Vietnamese, in each weight used). Read from the font files; the test checks it against
 * them. Anything else would not come out as an empty box but as some other letter laid
 * over its neighbours.
 */
const HELD = new RegExp(
  '[' +
    '\\u0020-\\u007E\\u00A0-\\u00B4\\u00B6-\\u0132\\u0134-\\u017E\\u018F\\u0192\\u01A0-\\u01A1\\u01AF-\\u01B0\\u01CD-\\u01CE' +
    '\\u01D4\\u01E6-\\u01E7\\u01E9-\\u01EB\\u01FA-\\u021B\\u0232-\\u0233\\u0237\\u0259\\u02BB-\\u02BC\\u02BE-\\u02BF' +
    '\\u02C6-\\u02C7\\u02CA-\\u02CB\\u02DA\\u02DC-\\u02DD\\u1E0C-\\u1E0F\\u1E20-\\u1E21\\u1E24-\\u1E25\\u1E2A-\\u1E2B' +
    '\\u1E36-\\u1E37\\u1E3A-\\u1E3B\\u1E42-\\u1E49\\u1E5A-\\u1E5B\\u1E5E-\\u1E63\\u1E6C-\\u1E6F\\u1E80-\\u1E85\\u1E8E-\\u1E8F' +
    '\\u1E92-\\u1E93\\u1E97\\u1E9E\\u1EA0-\\u1EF9\\u2009\\u2013-\\u2014\\u2018-\\u201A\\u201C-\\u201E\\u2020\\u2022\\u2026' +
    '\\u2032-\\u2033\\u2039-\\u203A\\u2044\\u20A1\\u20A4\\u20A6-\\u20A7\\u20AB-\\u20AC\\u20AE\\u20B1-\\u20B2\\u20B4-\\u20B5' +
    '\\u20B8-\\u20BA\\u20BD\\u2113\\u2122\\u2212' +
    ']',
  'u',
);

/** What to print for a few common characters the fonts lack. */
const STAND_INS: Record<string, string> = {
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '\u2013',
  '\u2015': '\u2014',
  '\u2190': '\u2013',
  '\u2192': '\u2013',
  '\u2794': '\u2013',
  '\u279C': '\u2013',
  '\u2248': '~',
  '\u2264': '<=',
  '\u2265': '>=',
};

/**
 * Text as the book can print it. Emoji and symbols the fonts do not hold are left out
 * and the words around them close up; a letter with an unusual mark falls back to the
 * plain letter.
 */
export function printable(text: string | null | undefined): string {
  const plain = (text ?? '')
    .normalize('NFC')
    // Pictographs, flag letters, skin tones, and the joiners and selectors that glue them.
    .replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|[\u{1F3FB}-\u{1F3FF}]|\u200D|\uFE0E|\uFE0F|\u20E3/gu, (sign) => STAND_INS[sign] ?? '');
  let out = '';
  for (const sign of plain) {
    if (sign === '\n' || HELD.test(sign)) out += sign;
    else if (/\s/.test(sign)) out += ' ';
    else for (const part of STAND_INS[sign] ?? sign.normalize('NFKD')) if (HELD.test(part)) out += part;
  }
  return out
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
