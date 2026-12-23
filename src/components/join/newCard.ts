// Starting a card from nothing: which year it is for, and the two names printed on it.

/** The longest name the masthead and the buttons can carry. */
export const NAME_MAX = 24;

/** In November and December a new card is for the year about to begin. */
export function defaultCardYear(date: Date): number {
  return date.getMonth() >= 10 ? date.getFullYear() + 1 : date.getFullYear();
}

/** A name as it will be printed: no stray spaces, and not longer than the card can carry. */
export function cleanName(text: string): string {
  const tidy = text.replace(/\s+/g, ' ').trim();
  // Counted in whole characters, so an accent or an emoji is never cut in half.
  return [...tidy].slice(0, NAME_MAX).join('').trim();
}
