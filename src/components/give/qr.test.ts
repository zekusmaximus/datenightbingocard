import { encode } from 'uqr';
import { describe, expect, it } from 'vitest';
import { qrPath } from './qr';

/** Reads a path made by qrPath back into a grid, the way a renderer would fill it. */
function paint(d: string, size: number): boolean[][] {
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const match of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
    const [x, y, run, back] = match.slice(1).map(Number);
    expect(back).toBe(run);
    for (let i = 0; i < run; i++) {
      expect(grid[y][x + i]).toBe(false);
      grid[y][x + i] = true;
    }
  }
  return grid;
}

describe('qrPath', () => {
  it('draws rows across and columns down, not the other way round', () => {
    const modules = [
      [true, true, false],
      [false, false, false],
      [false, false, true],
    ];
    expect(qrPath(modules)).toBe('M0 0h2v1h-2zM2 2h1v1h-1z');
  });

  it('shifts the code in by the quiet zone', () => {
    expect(qrPath([[true]], 4)).toBe('M4 4h1v1h-1z');
  });

  it('is empty for an empty code', () => {
    expect(qrPath([])).toBe('');
    expect(qrPath([[false, false]])).toBe('');
  });

  it('paints exactly the modules of a real invitation link', () => {
    const link = 'https://example.test/#j=u7c3-j849-jedy-m2dd&p=a';
    const qr = encode(link, { ecc: 'M', border: 0 });
    const d = qrPath(qr.data, 4);
    const painted = paint(d, qr.size + 8);
    for (let row = 0; row < qr.size + 8; row++) {
      for (let col = 0; col < qr.size + 8; col++) {
        const inside = row >= 4 && col >= 4 && row < qr.size + 4 && col < qr.size + 4;
        expect(painted[row][col]).toBe(inside ? qr.data[row - 4][col - 4] : false);
      }
    }
    // Nothing in the path but the rectangles read above.
    expect(d.replace(/M\d+ \d+h\d+v1h-\d+z/g, '')).toBe('');
  });
});
