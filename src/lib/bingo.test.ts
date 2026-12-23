import { describe, expect, it } from 'vitest';
import {
  LINES,
  cardProgress,
  cellName,
  completedLines,
  completedPositions,
  isBlackout,
  lineFinishedOn,
  lineLabel,
  linesClosedBy,
  linesOneAway,
  linesThrough,
  newlyCompletedLines,
} from './bingo';

const done = (...positions: number[]) => new Set(positions);
const square = (position: number, completed_at: string | null = null) => ({
  position,
  status: completed_at ? 'completed' : 'filled',
  completed_at,
});

describe('lines', () => {
  it('has twelve lines of five distinct cells', () => {
    expect(LINES).toHaveLength(12);
    for (const line of LINES) {
      expect(new Set(line.cells).size).toBe(5);
      expect(line.cells.every((c) => c >= 0 && c < 25)).toBe(true);
    }
    expect(new Set(LINES.map((l) => l.id)).size).toBe(12);
  });

  it('lays rows, columns and diagonals out row-major', () => {
    expect(LINES.find((l) => l.id === 'row-2')!.cells).toEqual([10, 11, 12, 13, 14]);
    expect(LINES.find((l) => l.id === 'col-3')!.cells).toEqual([3, 8, 13, 18, 23]);
    expect(LINES.find((l) => l.id === 'diag-down')!.cells).toEqual([0, 6, 12, 18, 24]);
    expect(LINES.find((l) => l.id === 'diag-up')!.cells).toEqual([20, 16, 12, 8, 4]);
  });

  it('puts the centre on four lines, other diagonal cells on three, the rest on two', () => {
    expect(linesThrough(12)).toHaveLength(4);
    expect(linesThrough(0)).toHaveLength(3);
    expect(linesThrough(24)).toHaveLength(3);
    expect(linesThrough(1)).toHaveLength(2);
    expect(linesThrough(6)).toHaveLength(3);
    expect(linesThrough(7)).toHaveLength(2);
  });
});

describe('progress', () => {
  it('finds no line on the real 2026 card (squares 1, 10, 14 and 20)', () => {
    const d = done(1, 10, 14, 20);
    expect(completedLines(d)).toEqual([]);
    expect(linesOneAway(d)).toEqual([]);
  });

  it('detects a finished row and a line that is one away', () => {
    const d = done(5, 6, 7, 8, 9, 0, 12, 18, 24);
    expect(completedLines(d).map((l) => l.id)).toEqual(['row-1', 'diag-down']);
    const d2 = done(0, 6, 12, 18);
    expect(linesOneAway(d2)).toEqual([{ line: LINES.find((l) => l.id === 'diag-down'), missing: 24 }]);
  });

  it('reports only the lines a new square closes', () => {
    const before = done(0, 1, 2, 3, 9, 14, 19, 24);
    expect(linesClosedBy(4, before).map((l) => l.id).sort()).toEqual(['col-4', 'row-0']);
    expect(linesClosedBy(4, done(...before, 4))).toEqual([]);
    expect(linesClosedBy(12, before)).toEqual([]);
    const after = done(...before, 4);
    expect(newlyCompletedLines(before, after)).toHaveLength(2);
    expect(newlyCompletedLines(after, after)).toEqual([]);
  });

  it('can close four lines at once through the centre', () => {
    const before = done(10, 11, 13, 14, 2, 7, 17, 22, 0, 6, 18, 24, 20, 16, 8, 4);
    expect(linesClosedBy(12, before)).toHaveLength(4);
  });

  it('knows a blackout', () => {
    const all = done(...Array.from({ length: 25 }, (_, i) => i));
    expect(isBlackout(all)).toBe(true);
    expect(completedLines(all)).toHaveLength(12);
    expect(isBlackout(done(...Array.from({ length: 24 }, (_, i) => i)))).toBe(false);
  });

  it('summarises a card from its squares', () => {
    const squares = Array.from({ length: 25 }, (_, i) => square(i, i < 5 ? '2027-03-0' + (i + 1) : null));
    const p = cardProgress(squares);
    expect(p.done).toBe(5);
    expect(p.lineCount).toBe(1);
    expect(p.blackout).toBe(false);
    expect(completedPositions(squares)).toEqual(done(0, 1, 2, 3, 4));
  });

  it('dates a line by its last square', () => {
    const squares = [square(0, '2027-01-10'), square(1, '2027-06-02'), square(2, '2027-02-14'), square(3, '2027-03-01'), square(4, '2027-05-20')];
    expect(lineFinishedOn(LINES[0], squares)).toBe('2027-06-02');
    expect(lineFinishedOn(LINES[1], squares)).toBeNull();
  });
});

describe('names', () => {
  it('names cells the way a caller would', () => {
    expect(cellName(0)).toBe('B1');
    expect(cellName(12)).toBe('N3');
    expect(cellName(24)).toBe('O5');
    expect(cellName(9)).toBe('O2');
  });

  it('describes lines in plain words', () => {
    expect(lineLabel(LINES.find((l) => l.id === 'row-0')!)).toBe('row 1');
    expect(lineLabel(LINES.find((l) => l.id === 'col-2')!)).toBe('the N column');
    expect(lineLabel(LINES.find((l) => l.id === 'diag-up')!)).toBe('the diagonal from the bottom left');
  });
});
