// Who a card is from, and who it is for.
import { otherPersona, type Board, type Persona } from '@/types';

export interface GiftRoles {
  giver: Persona;
  recipient: Persona;
}

/**
 * Null when the card is not a gift. While a card is still being prepared the only
 * phone that can see it is the giver's, so that phone's persona fills in where the
 * card itself does not say yet (it was started before the phone said whose it is).
 */
export function giftRoles(board: Pick<Board, 'given_by' | 'released_at'>, myPersona: Persona | null): GiftRoles | null {
  const giver = board.given_by ?? (board.released_at === null ? myPersona : null);
  return giver ? { giver, recipient: otherPersona(giver) } : null;
}
