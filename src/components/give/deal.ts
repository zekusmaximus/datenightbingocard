// Dealing next year's card: which square each idea that comes along lands on.
import { SQUARE_COUNT } from '@/lib/bingo';
import { hashSeed, seededRandom } from '@/lib/ink';
import type { CarryItem } from '@/types';

/** The middle square: the free space on every card from 2027 on. */
export const FREE_POSITION = 12;

/** How many ideas a new card has room for. */
export const MAX_CARRIED = SQUARE_COUNT - 1;

/**
 * The 24 squares around the free space, shuffled. The order depends only on the seed
 * (the id of the card the ideas come from), so the same choice always deals the same card.
 */
export function shuffledPositions(seed: string): number[] {
  const positions = Array.from({ length: SQUARE_COUNT }, (_, i) => i).filter((p) => p !== FREE_POSITION);
  const rand = seededRandom(hashSeed(seed));
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  return positions;
}

/**
 * Where each chosen idea goes. Because the squares are shuffled rather than filled
 * from the top, the squares left blank end up scattered over the card too.
 */
export function dealCarry(sourceBoardId: string, squareIds: readonly string[]): CarryItem[] {
  const positions = shuffledPositions(sourceBoardId);
  return squareIds.slice(0, MAX_CARRIED).map((square_id, i) => ({ square_id, position: positions[i] }));
}
