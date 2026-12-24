import { describe, expect, it } from 'vitest';
import { cssGradientLine } from './ScratchFoil';

describe('cssGradientLine', () => {
  it('runs left to right at 90 degrees', () => {
    const line = cssGradientLine(90, 100, 50);
    expect(line.x0).toBeCloseTo(0);
    expect(line.y0).toBeCloseTo(25);
    expect(line.x1).toBeCloseTo(100);
    expect(line.y1).toBeCloseTo(25);
  });

  it('runs top to bottom at 180 degrees, and bottom to top at 0', () => {
    const down = cssGradientLine(180, 100, 50);
    expect(down.y0).toBeCloseTo(0);
    expect(down.y1).toBeCloseTo(50);
    const up = cssGradientLine(0, 100, 50);
    expect(up.y0).toBeCloseTo(50);
    expect(up.y1).toBeCloseTo(0);
  });

  it('reaches the corners on a diagonal, as CSS does', () => {
    // At 135 degrees in a square the line runs corner to corner.
    const line = cssGradientLine(135, 80, 80);
    expect(line.x0).toBeCloseTo(0);
    expect(line.y0).toBeCloseTo(0);
    expect(line.x1).toBeCloseTo(80);
    expect(line.y1).toBeCloseTo(80);
  });

  it('heads right and a little down for the foil’s 115 degrees', () => {
    const line = cssGradientLine(115, 350, 210);
    expect(line.x1).toBeGreaterThan(line.x0);
    expect(line.y1).toBeGreaterThan(line.y0);
    // CSS length: |w sin a| + |h cos a|.
    const length = Math.hypot(line.x1 - line.x0, line.y1 - line.y0);
    const angle = (115 * Math.PI) / 180;
    expect(length).toBeCloseTo(Math.abs(350 * Math.sin(angle)) + Math.abs(210 * Math.cos(angle)));
    // Centered on the box.
    expect((line.x0 + line.x1) / 2).toBeCloseTo(175);
    expect((line.y0 + line.y1) / 2).toBeCloseTo(105);
  });
});
