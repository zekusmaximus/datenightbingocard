import { describe, expect, it } from 'vitest';
import { DEFAULT_ASPECT, snapshotAspect, snapshotTilt } from './SnapshotShape';

describe('snapshotTilt', () => {
  it('leans a degree or two, never flat', () => {
    for (let i = 0; i < 200; i++) {
      const tilt = snapshotTilt(`photo-${i}`);
      expect(Math.abs(tilt)).toBeGreaterThanOrEqual(1);
      expect(Math.abs(tilt)).toBeLessThanOrEqual(2.2);
    }
  });

  it('stays put for the same photo', () => {
    const id = '6f1c0f5e-6b0e-4b7e-9a57-2f1d7c1f1c11';
    expect(snapshotTilt(id)).toBe(snapshotTilt(id));
  });

  it('leans both ways across a set of photos', () => {
    const tilts = Array.from({ length: 40 }, (_, i) => snapshotTilt(`photo-${i}`));
    expect(tilts.some((t) => t > 0)).toBe(true);
    expect(tilts.some((t) => t < 0)).toBe(true);
  });
});

describe('snapshotAspect', () => {
  it("keeps the photo's own proportions", () => {
    expect(snapshotAspect(1600, 1200)).toBeCloseTo(4 / 3);
    expect(snapshotAspect(1200, 1600)).toBeCloseTo(3 / 4);
    expect(snapshotAspect(1000, 1000)).toBe(1);
  });

  it('falls back when the size is not known', () => {
    expect(snapshotAspect(null, null)).toBe(DEFAULT_ASPECT);
    expect(snapshotAspect(1600, null)).toBe(DEFAULT_ASPECT);
    expect(snapshotAspect(0, 1200)).toBe(DEFAULT_ASPECT);
    expect(snapshotAspect(undefined, undefined)).toBe(DEFAULT_ASPECT);
    expect(snapshotAspect(-4, 3)).toBe(DEFAULT_ASPECT);
  });

  it('keeps a panorama or a tall screenshot within what a print can be', () => {
    expect(snapshotAspect(6000, 1000)).toBeCloseTo(16 / 9);
    expect(snapshotAspect(1080, 2400)).toBeCloseTo(3 / 4);
  });
});
