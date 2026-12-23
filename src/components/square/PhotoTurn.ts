// Turning from one photo to the next in the large view: what a sideways drag means.

export type Turn = 'next' | 'previous';

/** How far a finger moves before a drag has a direction. */
export const SLOP = 8;

/** Which way a drag is heading, once it has moved far enough to tell. */
export function dragAxis(dx: number, dy: number, slop = SLOP): 'x' | 'y' | null {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return null;
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
}

/**
 * What a sideways drag means when the finger lifts: far enough, or a quick flick,
 * turns to the neighbouring photo. Anything else settles back.
 */
export function turnFor(dx: number, width: number, elapsedMs: number): Turn | null {
  const distance = Math.abs(dx);
  const far = distance >= Math.max(48, width * 0.2);
  const flick = distance >= 24 && elapsedMs > 0 && distance / elapsedMs >= 0.5;
  if (!far && !flick) return null;
  return dx < 0 ? 'next' : 'previous';
}

/** The photo a turn lands on: the neighbour, or the same one at either end. */
export function turnedIndex(index: number, count: number, turn: Turn | null): number {
  if (!turn) return index;
  const next = turn === 'next' ? index + 1 : index - 1;
  return Math.min(Math.max(next, 0), Math.max(count - 1, 0));
}

/** Past the first or last photo the picture follows the finger at a third of its speed. */
export function draggedBy(dx: number, index: number, count: number): number {
  const pastStart = dx > 0 && index <= 0;
  const pastEnd = dx < 0 && index >= count - 1;
  return pastStart || pastEnd ? dx / 3 : dx;
}
