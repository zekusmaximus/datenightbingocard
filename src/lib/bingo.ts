// The rules of the card: a 5x5 grid, twelve lines, and what counts as progress.
// Pure functions over positions 0..24 (row-major), so they work for any year's card.

export const GRID_SIZE = 5;
export const SQUARE_COUNT = GRID_SIZE * GRID_SIZE;
export const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'] as const;

export type LineKind = 'row' | 'col' | 'diag';

export interface BingoLine {
  /** Stable id: "row-0".."row-4", "col-0".."col-4", "diag-down", "diag-up". */
  id: string;
  kind: LineKind;
  index: number;
  /** The five positions on the line, in drawing order. */
  cells: readonly number[];
}

function buildLines(): BingoLine[] {
  const lines: BingoLine[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    lines.push({ id: `row-${r}`, kind: 'row', index: r, cells: Array.from({ length: GRID_SIZE }, (_, c) => r * GRID_SIZE + c) });
  }
  for (let c = 0; c < GRID_SIZE; c++) {
    lines.push({ id: `col-${c}`, kind: 'col', index: c, cells: Array.from({ length: GRID_SIZE }, (_, r) => r * GRID_SIZE + c) });
  }
  lines.push({ id: 'diag-down', kind: 'diag', index: 0, cells: Array.from({ length: GRID_SIZE }, (_, i) => i * GRID_SIZE + i) });
  lines.push({ id: 'diag-up', kind: 'diag', index: 1, cells: Array.from({ length: GRID_SIZE }, (_, i) => (GRID_SIZE - 1 - i) * GRID_SIZE + i) });
  return lines;
}

export const LINES: readonly BingoLine[] = buildLines();
export const LINE_COUNT = LINES.length;

export interface SquareLike {
  position: number;
  status: string;
  completed_at?: string | null;
}

/** Positions of the squares that are done. */
export function completedPositions(squares: readonly SquareLike[]): Set<number> {
  const done = new Set<number>();
  for (const s of squares) {
    if (s.status === 'completed') done.add(s.position);
  }
  return done;
}

export function isLineComplete(line: BingoLine, done: ReadonlySet<number>): boolean {
  return line.cells.every((p) => done.has(p));
}

/** Every finished line, in the fixed order of LINES. */
export function completedLines(done: ReadonlySet<number>): BingoLine[] {
  return LINES.filter((line) => isLineComplete(line, done));
}

/** Lines that became complete between two states of the card. */
export function newlyCompletedLines(before: ReadonlySet<number>, after: ReadonlySet<number>): BingoLine[] {
  return LINES.filter((line) => isLineComplete(line, after) && !isLineComplete(line, before));
}

export interface NearLine {
  line: BingoLine;
  /** The one position still open. */
  missing: number;
}

/** Lines with exactly one square to go. */
export function linesOneAway(done: ReadonlySet<number>): NearLine[] {
  const near: NearLine[] = [];
  for (const line of LINES) {
    const open = line.cells.filter((p) => !done.has(p));
    if (open.length === 1) near.push({ line, missing: open[0] });
  }
  return near;
}

/** Lines a given position sits on (2, 3 or 4 of them). */
export function linesThrough(position: number): BingoLine[] {
  return LINES.filter((line) => line.cells.includes(position));
}

/** Lines that completing this position would finish right now. */
export function linesClosedBy(position: number, done: ReadonlySet<number>): BingoLine[] {
  if (done.has(position)) return [];
  const after = new Set(done);
  after.add(position);
  return newlyCompletedLines(done, after);
}

export function isBlackout(done: ReadonlySet<number>): boolean {
  return done.size >= SQUARE_COUNT;
}

/** The day a line was finished: the latest completion date among its squares. */
export function lineFinishedOn(line: BingoLine, squares: readonly SquareLike[]): string | null {
  let latest: string | null = null;
  for (const p of line.cells) {
    const sq = squares.find((s) => s.position === p);
    if (!sq || sq.status !== 'completed') return null;
    if (sq.completed_at && (!latest || sq.completed_at > latest)) latest = sq.completed_at;
  }
  return latest;
}

export interface CardProgress {
  done: number;
  total: number;
  lines: BingoLine[];
  lineCount: number;
  oneAway: NearLine[];
  blackout: boolean;
}

export function cardProgress(squares: readonly SquareLike[]): CardProgress {
  const done = completedPositions(squares);
  const lines = completedLines(done);
  return {
    done: done.size,
    total: SQUARE_COUNT,
    lines,
    lineCount: lines.length,
    oneAway: linesOneAway(done),
    blackout: isBlackout(done),
  };
}

export function rowOf(position: number): number {
  return Math.floor(position / GRID_SIZE);
}

export function colOf(position: number): number {
  return position % GRID_SIZE;
}

/** "B3", "N1"... the way a caller would say it. Rows count from 1. */
export function cellName(position: number): string {
  return `${BINGO_LETTERS[colOf(position)]}${rowOf(position) + 1}`;
}

/** Plain words for a line, for announcements and captions. */
export function lineLabel(line: BingoLine): string {
  if (line.kind === 'row') return `row ${line.index + 1}`;
  if (line.kind === 'col') return `the ${BINGO_LETTERS[line.index]} column`;
  return line.id === 'diag-down' ? 'the diagonal from the top left' : 'the diagonal from the bottom left';
}
