// Their own words about a date, for the opening's scenes: which ones to quote, and
// how much of them fits under a photo.
import type { Square } from '@/types';

/** A quote may stop at the end of the first sentence that gets this far. */
const SOFT_LIMIT = 60;
/** Past this it is cut, with an ellipsis. */
const HARD_LIMIT = 160;

/** A note typed over several lines reads as one. */
function tidy(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

/** The first of their two lines that has anything in it, then the shared notes. */
export function pickWords(square: Pick<Square, 'line_a' | 'line_b' | 'date_notes'>): string | null {
  for (const candidate of [square.line_a, square.line_b, square.date_notes]) {
    const text = tidy(candidate);
    if (text) return text;
  }
  return null;
}

// A full stop, question mark, exclamation mark or ellipsis, with any closing quote or
// bracket, followed by a space or the end. "7.30" and "3.5 stars" do not count.
const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s|$)/g;

/**
 * Whole sentences until 60 characters have gone by. If no sentence ends between there
 * and 160 characters, the first 160 characters (to the nearest word) and an ellipsis.
 */
export function trimWords(text: string): string {
  const clean = tidy(text);
  if (clean.length <= SOFT_LIMIT) return clean;

  for (const match of clean.matchAll(SENTENCE_END)) {
    const end = (match.index ?? 0) + match[0].length;
    if (end > HARD_LIMIT) break;
    if (end >= SOFT_LIMIT) return clean.slice(0, end);
  }
  if (clean.length <= HARD_LIMIT) return clean;

  let cut = clean.slice(0, HARD_LIMIT);
  const lastSpace = cut.lastIndexOf(' ');
  // Only back up to a space when that does not throw away most of the quote.
  if (lastSpace > HARD_LIMIT * 0.6) cut = cut.slice(0, lastSpace);
  // Half an emoji, or a comma, should not be the last thing before the ellipsis.
  cut = cut.replace(/[\uD800-\uDBFF]$/, '').replace(/[\s,;:.!?…–-]+$/, '');
  return `${cut}…`;
}
