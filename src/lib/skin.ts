// Each year's card wears its own clothes. 2026 was cream and burgundy, and stays that
// way wherever it is shown; from 2027 on a card is a hall sheet.
import type { Board, Persona } from '@/types';

export type Skin = '2026' | 'hall';

export function skinFor(board: Pick<Board, 'year'>): Skin {
  return board.year <= 2026 ? '2026' : 'hall';
}

export type OpeningDecision =
  /** Go straight to the card. */
  | 'no'
  /** Play the opening. */
  | 'play'
  /** The card was a gift and this phone has not said whose it is: ask first. */
  | 'ask-who';

/**
 * Whether a card should open with its opening on this phone.
 *
 * It plays once, for a card that continues an earlier year, has been handed over and
 * has not been opened by anyone yet, on a phone that has not watched it.
 *
 * "Not opened by anyone yet" matters on an iPhone, where the browser and the Home
 * Screen app are two separate phones as far as the web is concerned: once the card
 * has been opened in one, the other goes straight to the card.
 *
 * A gift is opened by the person it was made for. The giver's own phones (including an
 * old laptop that was on last year's card) never play it, so they cannot open the gift
 * by accident before its recipient does. A phone that has not said whose it is gets
 * asked first.
 */
export function openingDecision(
  board: Pick<Board, 'id' | 'year' | 'previous_board_id' | 'released_at' | 'opened_at' | 'given_by'>,
  seen: Record<string, true>,
  persona: Persona | null,
): OpeningDecision {
  const pending =
    skinFor(board) === 'hall' &&
    board.previous_board_id !== null &&
    board.released_at !== null &&
    board.opened_at === null &&
    !seen[board.id];
  if (!pending) return 'no';
  if (board.given_by === null) return 'play';
  if (persona === null) return 'ask-who';
  return persona === board.given_by ? 'no' : 'play';
}

/** True while a card's opening is still waiting to be played by someone (see openingDecision for who). */
export function needsOpening(
  board: Pick<Board, 'id' | 'year' | 'previous_board_id' | 'released_at' | 'opened_at'>,
  seen: Record<string, true>,
): boolean {
  return openingDecision({ ...board, given_by: null }, seen, null) === 'play';
}
