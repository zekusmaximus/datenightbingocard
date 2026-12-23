// Envelopes: what the two of them play for.
//
// Five rungs. Each has an envelope with one sentence in it, written by its giver and
// hidden from the other person until the pattern is on the card and someone opens it.
// The first two rungs are within reach of a handful of dates; the last is a full card.
import { GRID_SIZE, LINES, SQUARE_COUNT, completedLines, completedPositions, type SquareLike } from './bingo';
import type { Board, Persona, Prize, PrizeRung } from '@/types';

export interface RungInfo {
  rung: PrizeRung;
  /** Printed on the envelope. */
  name: string;
  /** How it is won, in a sentence. */
  rule: string;
}

export const RUNGS: readonly RungInfo[] = [
  { rung: 'first', name: 'First date', rule: 'Opens when you daub your first date after the free space.' },
  { rung: 'three', name: 'Three in a row', rule: 'Opens when three squares in a row are daubed, along a row, a column or a long diagonal.' },
  { rung: 'line', name: 'Bingo', rule: 'Opens when a whole line of five is daubed.' },
  { rung: 'two', name: 'Two lines', rule: 'Opens when a second line is daubed.' },
  { rung: 'full', name: 'Full house', rule: 'Opens when every square is daubed.' },
];

export function rungInfo(rung: PrizeRung): RungInfo {
  return RUNGS.find((r) => r.rung === rung)!;
}

/** Every run of three neighbouring squares along a row, a column or a long diagonal: 36 of them. */
export const THREES: ReadonlyArray<readonly [number, number, number]> = LINES.flatMap((line) =>
  Array.from({ length: GRID_SIZE - 2 }, (_, i) => [line.cells[i], line.cells[i + 1], line.cells[i + 2]] as const),
);

export interface SquareForPrizes extends SquareLike {
  is_free?: boolean;
}

/** Which rungs the card has earned so far. */
export function rungsWon(squares: readonly SquareForPrizes[]): Record<PrizeRung, boolean> {
  const done = completedPositions(squares);
  const lines = completedLines(done).length;
  const datesDone = squares.filter((s) => s.status === 'completed' && !s.is_free).length;
  return {
    first: datesDone >= 1,
    three: THREES.some((run) => run.every((p) => done.has(p))),
    line: lines >= 1,
    two: lines >= 2,
    full: done.size >= SQUARE_COUNT,
  };
}

/** The squares that make up the pattern that won a rung (for drawing a pen stroke through them). */
export function winningCells(rung: PrizeRung, squares: readonly SquareForPrizes[]): number[] {
  const done = completedPositions(squares);
  if (rung === 'three') return [...(THREES.find((run) => run.every((p) => done.has(p))) ?? [])];
  if (rung === 'line') return [...(completedLines(done)[0]?.cells ?? [])];
  if (rung === 'two') return completedLines(done).slice(0, 2).flatMap((l) => [...l.cells]);
  if (rung === 'full') return done.size >= SQUARE_COUNT ? [...done] : [];
  const first = squares.find((s) => s.status === 'completed' && !s.is_free);
  return first ? [first.position] : [];
}

/**
 * Who writes which envelope. On a card given as a gift the two take turns, starting
 * with the giver, and the last one is written together. Otherwise all are shared.
 */
export function defaultGiver(rung: PrizeRung, board: Pick<Board, 'given_by'>): Persona | null {
  const giver = board.given_by;
  if (!giver) return null;
  const other: Persona = giver === 'a' ? 'b' : 'a';
  switch (rung) {
    case 'first':
    case 'line':
      return giver;
    case 'three':
    case 'two':
      return other;
    default:
      return null;
  }
}

export type EnvelopeState =
  /** Nothing written yet. */
  | 'empty'
  /** Written and waiting for its pattern. */
  | 'sealed'
  /** The pattern is on the card: ready to open. */
  | 'won'
  /** Won, but nobody has written it yet. */
  | 'won-empty'
  | 'opened';

export interface Envelope extends RungInfo {
  prize: Prize | null;
  giver: Persona | null;
  state: EnvelopeState;
  /** Whether this phone may read the sentence inside. */
  readable: boolean;
}

/** The five envelopes of a card, with what this phone is allowed to see. */
export function envelopes(
  board: Pick<Board, 'given_by'>,
  prizes: readonly Prize[],
  squares: readonly SquareForPrizes[],
  persona: Persona | null,
): Envelope[] {
  const won = rungsWon(squares);
  return RUNGS.map((info) => {
    const prize = prizes.find((p) => p.rung === info.rung) ?? null;
    const giver = prize ? prize.giver : defaultGiver(info.rung, board);
    const written = Boolean(prize?.text && prize.text.trim() !== '');
    let state: EnvelopeState;
    if (prize?.opened_at) state = 'opened';
    else if (won[info.rung]) state = written ? 'won' : 'won-empty';
    else state = written ? 'sealed' : 'empty';
    // Opened envelopes are for both; shared ones always were; otherwise only the writer may look.
    const readable = state === 'opened' || giver === null || (persona !== null && persona === giver);
    return { ...info, prize, giver, state, readable };
  });
}

/** The envelope to show on the card: one ready to open, else the next one still to win. */
export function nextEnvelope(list: readonly Envelope[]): Envelope | null {
  return list.find((e) => e.state === 'won') ?? list.find((e) => e.state !== 'opened') ?? null;
}
