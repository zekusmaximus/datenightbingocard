// The giver's line: one line in their own words, read on the back of last year's card.
import { cut } from '@/lib/cut';

/** As long as the line may be. */
export const LINE_MAX = 400;
/** Past this the field starts showing how long the line is. */
export const LINE_COUNTER_FROM = 320;

/** What is kept for what was typed: the ends trimmed, and nothing at all for an empty line. */
export function storedLine(text: string): string | null {
  const trimmed = cut(text.trim(), LINE_MAX);
  return trimmed === '' ? null : trimmed;
}
