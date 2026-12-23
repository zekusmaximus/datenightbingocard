// Where things go in the opening: the back of a card, the wave the new card prints in,
// the wedge of the hold ring, the heap last year's other ideas settle into. Pure
// functions, so the moves can be checked without watching them.
import { GRID_SIZE, SQUARE_COUNT, colOf, rowOf } from '@/lib/bingo';
import { hashSeed, seededRandom } from '@/lib/ink';

/** The middle square: the free space, where the ball lands. */
export const CENTRE = Math.floor(SQUARE_COUNT / 2);

/** A position seen from the back of the card: the same row, the columns swapped over. */
export function mirrorPosition(position: number): number {
  return rowOf(position) * GRID_SIZE + (GRID_SIZE - 1 - colOf(position));
}

/**
 * The order the squares print in, as a rank per position (0 prints first): from the
 * corners in towards the middle, following the flood as it draws back onto the centre.
 */
export function printRanks(): number[] {
  const mid = (GRID_SIZE - 1) / 2;
  const order = Array.from({ length: SQUARE_COUNT }, (_, position) => {
    const dx = colOf(position) - mid;
    const dy = rowOf(position) - mid;
    // Clockwise from twelve o'clock, so squares the same distance out follow each other round.
    const angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
    return { position, distance: Math.hypot(dx, dy), angle };
  }).sort((a, b) => b.distance - a.distance || a.angle - b.angle);
  const ranks = new Array<number>(SQUARE_COUNT).fill(0);
  order.forEach((entry, rank) => {
    ranks[entry.position] = rank;
  });
  return ranks;
}

const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

/**
 * How much of the hold ring is filled, as a clip-path: a wedge of the ring's box,
 * clockwise from twelve o'clock. 0 shows nothing, 1 the whole ring.
 */
export function wedge(progress: number): string {
  const p = Math.min(1, Math.max(0, progress));
  if (p >= 1) return 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
  const points: Array<[number, number]> = [
    [50, 50],
    [50, 0],
  ];
  // The box's corners the wedge has swept past, in clockwise order.
  const corners: Array<[number, [number, number]]> = [
    [0.125, [100, 0]],
    [0.375, [100, 100]],
    [0.625, [0, 100]],
    [0.875, [0, 0]],
  ];
  for (const [at, corner] of corners) if (p > at) points.push(corner);
  const angle = p * Math.PI * 2;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  // Where the wedge's leading edge meets the side of the box.
  const reach = 50 / Math.max(Math.abs(dx), Math.abs(dy));
  points.push([50 + dx * reach, 50 + dy * reach]);
  return `polygon(${points.map(([x, y]) => `${pct(x)} ${pct(y)}`).join(', ')})`;
}

/** Holding fills the ring in this long. */
export const HOLD_FILL_MS = 1200;
/** Letting go early drains a full ring in this long. */
export const HOLD_DRAIN_MS = 450;

/** One frame of the hold: fills while a finger is down, drains faster once none is. */
export function stepHold(fill: number, held: boolean, elapsedMs: number): number {
  const next = held ? fill + elapsedMs / HOLD_FILL_MS : fill - elapsedMs / HOLD_DRAIN_MS;
  return Math.min(1, Math.max(0, next));
}

export interface PileSpot {
  /** Offset from the middle of the heap, in square widths. */
  x: number;
  y: number;
  /** Degrees. */
  rotate: number;
}

/**
 * Where one square comes to rest in the heap at the foot of the screen. Seeded, so
 * the heap is the same heap each time the show is played.
 */
export function pileSpot(position: number, seed: string): PileSpot {
  const rand = seededRandom(hashSeed(`${seed}:pile:${position}`));
  // Squares from the left of the card land on the left of the heap, so paths do not cross much.
  const lean = (colOf(position) - (GRID_SIZE - 1) / 2) / GRID_SIZE;
  return {
    x: lean * 1.5 + (rand() - 0.5) * 0.9,
    y: (rand() - 0.5) * 0.36,
    rotate: Math.round((rand() - 0.5) * 56),
  };
}

/** The largest box of the given proportions (width over height) that fits in the space. */
export function fitBox(ratio: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const safe = Number.isFinite(ratio) && ratio > 0 ? ratio : 4 / 3;
  const width = Math.max(0, Math.min(maxWidth, maxHeight * safe));
  return { width: Math.round(width), height: Math.round(width / safe) };
}

/** How far the flood must reach from a point to cover a screen of this size. */
export function floodReach(x: number, y: number, width: number, height: number): number {
  return Math.ceil(Math.hypot(Math.max(x, width - x), Math.max(y, height - y))) + 2;
}

/**
 * How large a scene's title can be set: 0 for a short title (largest) to 3 for a long
 * one. A single long word counts against it too, because it cannot wrap.
 */
export function titleStep(title: string): 0 | 1 | 2 | 3 {
  const length = title.trim().length;
  const longestWord = Math.max(0, ...title.split(/\s+/).map((word) => word.length));
  if (length > 40 || longestWord > 16) return 3;
  if (length > 26 || longestWord > 13) return 2;
  if (length > 14 || longestWord > 10) return 1;
  return 0;
}
