// How much of the foil is gone, counted on a coarse grid laid over the panel. Coarse is
// enough: the only question is whether more than half of it is off yet.

export interface Point {
  x: number;
  y: number;
}

export interface ScratchGrid {
  cols: number;
  rows: number;
  /** 1 where the foil is gone. */
  cells: Uint8Array;
  cleared: number;
}

/** The share of the panel that has to be rubbed off before the rest falls away. */
export const REVEAL_SHARE = 0.55;

const CELL = 12;

export function createScratchGrid(width: number, height: number, cell = CELL): ScratchGrid {
  const cols = Math.max(1, Math.round(width / cell));
  const rows = Math.max(1, Math.round(height / cell));
  return { cols, rows, cells: new Uint8Array(cols * rows), cleared: 0 };
}

export function distanceToSegment(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / lengthSquared));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

/**
 * Marks the cells a round brush passed over on its way from one point to another (both
 * in panel pixels; the panel is `width` by `height` right now). The grid is changed in
 * place. Returns how many cells this newly cleared.
 */
export function rubGrid(grid: ScratchGrid, width: number, height: number, from: Point, to: Point, radius: number): number {
  if (!(width > 0) || !(height > 0)) return 0;
  const cellW = width / grid.cols;
  const cellH = height / grid.rows;
  const firstCol = Math.max(0, Math.floor((Math.min(from.x, to.x) - radius) / cellW));
  const lastCol = Math.min(grid.cols - 1, Math.floor((Math.max(from.x, to.x) + radius) / cellW));
  const firstRow = Math.max(0, Math.floor((Math.min(from.y, to.y) - radius) / cellH));
  const lastRow = Math.min(grid.rows - 1, Math.floor((Math.max(from.y, to.y) + radius) / cellH));
  let fresh = 0;
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) {
      const index = row * grid.cols + col;
      if (grid.cells[index]) continue;
      // A cell counts once the brush has covered its center.
      if (distanceToSegment((col + 0.5) * cellW, (row + 0.5) * cellH, from, to) <= radius) {
        grid.cells[index] = 1;
        fresh += 1;
      }
    }
  }
  grid.cleared += fresh;
  return fresh;
}

/** 0 when the foil is whole, 1 when it is all gone. */
export function clearedShare(grid: ScratchGrid): number {
  return grid.cleared / (grid.cols * grid.rows);
}
