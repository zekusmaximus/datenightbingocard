// Each year's card wears its own clothes. 2026 was cream and burgundy, and stays that
// way wherever it is shown; from 2027 on a card is a hall sheet.
import type { Board } from '@/types';

export type Skin = '2026' | 'hall';

export function skinFor(board: Pick<Board, 'year'>): Skin {
  return board.year <= 2026 ? '2026' : 'hall';
}

/**
 * Whether a card should open with the ball drop on this phone: it continues an
 * earlier year, it has been handed over, and this phone has not watched it yet.
 */
export function needsOpening(board: Pick<Board, 'id' | 'year' | 'previous_board_id' | 'released_at'>, seen: Record<string, true>): boolean {
  return skinFor(board) === 'hall' && board.previous_board_id !== null && board.released_at !== null && !seen[board.id];
}
