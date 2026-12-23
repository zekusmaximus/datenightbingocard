// Call numbers, the way a real bingo card has them: B is 1 to 15, I is 16 to 30,
// N is 31 to 45, G is 46 to 60, O is 61 to 75, five different numbers per column.
// They are derived from the card's id, never stored, so both phones always agree.
import { BINGO_LETTERS, GRID_SIZE, colOf, rowOf } from './bingo';
import { hashSeed, seededRandom } from './ink';

const PER_COLUMN = 15;

const cache = new Map<string, number[]>();

/** The 25 numbers of a card, by position. */
export function cardNumbers(boardId: string): number[] {
  const cached = cache.get(boardId);
  if (cached) return cached;
  const numbers = new Array<number>(GRID_SIZE * GRID_SIZE);
  for (let col = 0; col < GRID_SIZE; col++) {
    const rand = seededRandom(hashSeed(`${boardId}:${col}`));
    const pool = Array.from({ length: PER_COLUMN }, (_, i) => col * PER_COLUMN + i + 1);
    // Fisher-Yates, then the first five in ascending order down the column.
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const picked = pool.slice(0, GRID_SIZE).sort((a, b) => a - b);
    for (let row = 0; row < GRID_SIZE; row++) numbers[row * GRID_SIZE + col] = picked[row];
  }
  cache.set(boardId, numbers);
  return numbers;
}

export interface CallNumber {
  letter: (typeof BINGO_LETTERS)[number];
  number: number;
  /** "G 51" */
  label: string;
}

export function callNumber(boardId: string, position: number): CallNumber {
  const letter = BINGO_LETTERS[colOf(position)];
  const number = cardNumbers(boardId)[rowOf(position) * GRID_SIZE + colOf(position)];
  return { letter, number, label: `${letter} ${number}` };
}
