import { describe, expect, it } from 'vitest';
import { REVEAL_SHARE, clearedShare, createScratchGrid, distanceToSegment, rubGrid } from './ScratchGrid';

const BRUSH_RADIUS = 22;

describe('createScratchGrid', () => {
  it('lays cells of about a centimetre over the panel', () => {
    const grid = createScratchGrid(350, 210);
    expect(grid.cols).toBe(29);
    expect(grid.rows).toBe(18);
    expect(grid.cells.length).toBe(29 * 18);
    expect(clearedShare(grid)).toBe(0);
  });

  it('never has no cells at all', () => {
    const grid = createScratchGrid(0, 0);
    expect(grid.cols).toBe(1);
    expect(grid.rows).toBe(1);
  });
});

describe('distanceToSegment', () => {
  it('measures to the nearest point of the stroke', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    expect(distanceToSegment(5, 3, a, b)).toBe(3);
    expect(distanceToSegment(-4, 0, a, b)).toBe(4);
    expect(distanceToSegment(13, 4, a, b)).toBe(5);
  });

  it('treats a press without a move as a point', () => {
    expect(distanceToSegment(3, 4, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });
});

describe('rubGrid', () => {
  it('clears a disc where a finger presses', () => {
    const grid = createScratchGrid(350, 210);
    const fresh = rubGrid(grid, 350, 210, { x: 175, y: 105 }, { x: 175, y: 105 }, BRUSH_RADIUS);
    // A 44px brush covers about 1520 square pixels; a cell is about 141.
    expect(fresh).toBeGreaterThanOrEqual(8);
    expect(fresh).toBeLessThanOrEqual(14);
    expect(grid.cleared).toBe(fresh);
  });

  it('clears a band along a stroke, with no gaps however far apart the two points are', () => {
    const grid = createScratchGrid(350, 210);
    rubGrid(grid, 350, 210, { x: 0, y: 105 }, { x: 350, y: 105 }, BRUSH_RADIUS);
    const middleRow = Math.floor(grid.rows / 2);
    for (let col = 0; col < grid.cols; col++) {
      expect(grid.cells[middleRow * grid.cols + col]).toBe(1);
    }
    // The band is one brush tall: 44 of 210 pixels.
    expect(clearedShare(grid)).toBeGreaterThan(0.15);
    expect(clearedShare(grid)).toBeLessThan(0.28);
  });

  it('does not count the same foil twice', () => {
    const grid = createScratchGrid(350, 210);
    const a = { x: 40, y: 40 };
    const b = { x: 200, y: 160 };
    const first = rubGrid(grid, 350, 210, a, b, BRUSH_RADIUS);
    expect(first).toBeGreaterThan(0);
    expect(rubGrid(grid, 350, 210, a, b, BRUSH_RADIUS)).toBe(0);
    expect(grid.cleared).toBe(first);
  });

  it('ignores strokes that never touch the panel', () => {
    const grid = createScratchGrid(350, 210);
    expect(rubGrid(grid, 350, 210, { x: -200, y: -200 }, { x: -100, y: -150 }, BRUSH_RADIUS)).toBe(0);
    expect(rubGrid(grid, 350, 210, { x: 500, y: 400 }, { x: 600, y: 300 }, BRUSH_RADIUS)).toBe(0);
    expect(rubGrid(grid, 0, 0, { x: 1, y: 1 }, { x: 2, y: 2 }, BRUSH_RADIUS)).toBe(0);
    expect(grid.cleared).toBe(0);
  });

  it('counts the edge when a stroke leaves the panel', () => {
    const grid = createScratchGrid(350, 210);
    expect(rubGrid(grid, 350, 210, { x: 340, y: 100 }, { x: 420, y: 100 }, BRUSH_RADIUS)).toBeGreaterThan(0);
  });

  it('passes the reveal mark after a few sweeps, not after one', () => {
    const grid = createScratchGrid(350, 210);
    const sweep = (y: number) => rubGrid(grid, 350, 210, { x: 10, y }, { x: 340, y }, BRUSH_RADIUS);
    sweep(30);
    expect(clearedShare(grid)).toBeLessThan(REVEAL_SHARE);
    sweep(74);
    expect(clearedShare(grid)).toBeLessThan(REVEAL_SHARE);
    sweep(118);
    sweep(162);
    expect(clearedShare(grid)).toBeGreaterThanOrEqual(REVEAL_SHARE);
  });

  it('keeps counting on the same grid after the panel changes size', () => {
    const grid = createScratchGrid(350, 210);
    rubGrid(grid, 350, 210, { x: 0, y: 52 }, { x: 350, y: 52 }, BRUSH_RADIUS);
    const before = grid.cleared;
    // The same band on a narrower panel is already counted; a new band is not.
    expect(rubGrid(grid, 280, 210, { x: 0, y: 52 }, { x: 280, y: 52 }, BRUSH_RADIUS)).toBe(0);
    expect(rubGrid(grid, 280, 210, { x: 0, y: 150 }, { x: 280, y: 150 }, BRUSH_RADIUS)).toBeGreaterThan(0);
    expect(grid.cleared).toBeGreaterThan(before);
  });
});
