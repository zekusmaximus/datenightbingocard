import { describe, expect, it } from 'vitest';
import { seededRandom } from '@/lib/ink';
import { INK, MAX_PARTICLES, WHITE, admit, alphaOf, burstFlecks, fireworkPlan, rainBlots, shellFlecks, step, stillFlecks, type Particle } from './particles';

const FRAME = 1 / 60;

/** Runs a particle until it finishes; returns how long it lived and how far it got from `from`. */
function live(p: Particle, from: { x: number; y: number }, limit = 10) {
  let seconds = 0;
  let reach = 0;
  while (seconds < limit && step(p, FRAME)) {
    seconds += FRAME;
    reach = Math.max(reach, Math.hypot(p.x - from.x, p.y - from.y));
  }
  return { seconds, reach };
}

describe('step', () => {
  it('leaves a waiting particle where it is', () => {
    const [p] = burstFlecks({ x: 10, y: 10 }, { count: 1 }, seededRandom(1));
    p.age = -0.5;
    const before = { x: p.x, y: p.y };
    expect(step(p, 0.1)).toBe(true);
    expect({ x: p.x, y: p.y }).toEqual(before);
    expect(alphaOf(p)).toBe(0);
  });

  it('slows a fleck down hard in its first fifth of a second', () => {
    const [p] = burstFlecks({ x: 0, y: 0 }, { count: 1 }, seededRandom(7));
    const speedAtStart = Math.hypot(p.vx, p.vy);
    for (let i = 0; i < 12; i++) step(p, FRAME);
    expect(Math.hypot(p.vx, p.vy)).toBeLessThan(speedAtStart * 0.6);
  });

  it('is finished, and invisible, once its life is over', () => {
    const [p] = burstFlecks({ x: 0, y: 0 }, { count: 1 }, seededRandom(3));
    expect(step(p, p.life + 0.01)).toBe(false);
    expect(alphaOf(p)).toBe(0);
  });
});

describe('alphaOf', () => {
  it('is solid, then fades to nothing by the end of the life', () => {
    const [p] = burstFlecks({ x: 0, y: 0 }, { count: 1 }, seededRandom(2));
    expect(alphaOf(p)).toBe(1);
    p.age = p.life * p.fadeFrom;
    expect(alphaOf(p)).toBe(1);
    p.age = p.life * (p.fadeFrom + (1 - p.fadeFrom) / 2);
    expect(alphaOf(p)).toBeCloseTo(0.5, 5);
    p.age = p.life;
    expect(alphaOf(p)).toBe(0);
  });

  it('never fades a falling blot', () => {
    const [p] = rainBlots({ count: 1 }, 390, 844, seededRandom(2));
    p.age = 1;
    expect(alphaOf(p)).toBe(1);
  });
});

describe('burstFlecks', () => {
  it('throws the asked number of flecks, all round the point, gone in about 700ms', () => {
    const at = { x: 200, y: 300 };
    const flecks = burstFlecks(at, {}, seededRandom(11));
    expect(flecks).toHaveLength(14);
    expect(flecks.every((p) => p.color === INK && p.kind === 'fleck')).toBe(true);
    // Some go each way.
    expect(flecks.some((p) => p.vx > 0) && flecks.some((p) => p.vx < 0)).toBe(true);
    expect(flecks.some((p) => p.vy > 0) && flecks.some((p) => p.vy < 0)).toBe(true);
    for (const p of flecks) {
      const { seconds, reach } = live(p, at);
      expect(seconds).toBeLessThanOrEqual(0.75);
      expect(seconds).toBeGreaterThan(0.4);
      // Stays near the square it came from.
      expect(reach).toBeLessThan(150);
    }
  });

  it('throws further and fatter with more power, and takes the colour it is given', () => {
    const at = { x: 0, y: 0 };
    const reachOf = (power: number) => Math.max(...burstFlecks(at, { count: 40, power, color: WHITE }, seededRandom(5)).map((p) => live(p, at).reach));
    expect(reachOf(2)).toBeGreaterThan(reachOf(1) * 1.5);
    expect(burstFlecks(at, { count: 3, color: WHITE }, seededRandom(5)).every((p) => p.color === WHITE)).toBe(true);
  });
});

describe('stillFlecks', () => {
  it('does not move at all, and fades out', () => {
    const at = { x: 50, y: 50 };
    for (const p of stillFlecks(at, { count: 12 }, seededRandom(9))) {
      const before = { x: p.x, y: p.y };
      step(p, 0.2);
      expect({ x: p.x, y: p.y }).toEqual(before);
      expect(alphaOf(p)).toBeLessThan(1);
      expect(step(p, 0.5)).toBe(false);
    }
  });
});

describe('rainBlots', () => {
  it('starts every blot above the screen and has them all off the bottom in about the time asked', () => {
    const blots = rainBlots({ count: 30, durationMs: 1500 }, 390, 844, seededRandom(4));
    expect(blots).toHaveLength(30);
    for (const p of blots) {
      expect(p.kind).toBe('blot');
      expect(p.y + p.r).toBeLessThanOrEqual(0);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(390);
      // From being let go to leaving the screen, including the wait.
      const waited = -p.age;
      const { seconds } = live(p, { x: p.x, y: p.y });
      expect(seconds).toBeLessThan(1.9);
      expect(seconds).toBeGreaterThan(waited);
      expect(p.y - p.r).toBeGreaterThanOrEqual(844);
    }
  });

  it('spreads across the whole width', () => {
    const xs = rainBlots({ count: 30 }, 390, 844, seededRandom(8)).map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(40);
    expect(Math.max(...xs)).toBeGreaterThan(350);
  });
});

describe('shellFlecks', () => {
  it('opens as a ring: the outer flecks all leave at nearly the same speed', () => {
    const flecks = shellFlecks({ x: 0, y: 0 }, { count: 24 }, seededRandom(6));
    const outer = flecks.slice(0, 24).map((p) => Math.hypot(p.vx, p.vy));
    expect(Math.max(...outer) / Math.min(...outer)).toBeLessThan(1.2);
    expect(flecks.length).toBe(24 + 8);
  });

  it('arcs over and falls: every fleck is on its way down by the end, even one thrown straight up', () => {
    for (const p of shellFlecks({ x: 0, y: 0 }, { count: 12 }, seededRandom(6))) {
      const thrownUp = p.vy < 0;
      let highest = 0;
      while (step(p, FRAME)) highest = Math.min(highest, p.y);
      expect(p.vy).toBeGreaterThan(0);
      if (thrownUp) expect(p.y).toBeGreaterThan(highest);
    }
  });
});

describe('fireworkPlan', () => {
  const plan = fireworkPlan(5000, 390, 844, seededRandom(12));

  it('keeps every shell in the upper two thirds and on screen', () => {
    expect(plan.length).toBeGreaterThan(8);
    for (const shell of plan) {
      expect(shell.y).toBeLessThanOrEqual(844 * (2 / 3));
      expect(shell.y).toBeGreaterThan(0);
      expect(shell.x).toBeGreaterThan(0);
      expect(shell.x).toBeLessThan(390);
    }
  });

  it('starts at once, staggers the rest, and leaves the last one time to fall', () => {
    expect(plan[0].atMs).toBe(0);
    for (let i = 1; i < plan.length; i++) expect(plan[i].atMs).toBeGreaterThan(plan[i - 1].atMs);
    expect(plan[plan.length - 1].atMs).toBeLessThanOrEqual(5000 - 1100);
  });

  it('is pink, with the odd white one, and the first is always pink', () => {
    const long = fireworkPlan(60000, 390, 844, seededRandom(21));
    const white = long.filter((s) => s.color === WHITE).length;
    expect(long[0].color).toBe(INK);
    expect(white).toBeGreaterThan(0);
    expect(white).toBeLessThan(long.length / 2);
    expect(long.every((s) => s.color === INK || s.color === WHITE)).toBe(true);
  });

  it('never needs more particles alive at once than the cap allows for a normal show', () => {
    // Each shell lives at most 1.5s; count the worst overlap.
    const eight = fireworkPlan(8000, 390, 844, seededRandom(33));
    let worst = 0;
    for (const shell of eight) {
      const alive = eight.filter((other) => other.atMs <= shell.atMs && other.atMs > shell.atMs - 1500);
      worst = Math.max(worst, alive.reduce((sum, s) => sum + s.count + Math.round(s.count / 3), 0));
    }
    expect(worst).toBeLessThanOrEqual(MAX_PARTICLES);
  });
});

describe('admit', () => {
  const some = (n: number) => burstFlecks({ x: 0, y: 0 }, { count: n }, seededRandom(1));

  it('lets everything in while there is room', () => {
    expect(admit(0, some(14))).toHaveLength(14);
  });

  it('turns away what would go over the cap', () => {
    expect(admit(MAX_PARTICLES - 5, some(14))).toHaveLength(5);
    expect(admit(MAX_PARTICLES, some(14))).toHaveLength(0);
    expect(admit(MAX_PARTICLES + 20, some(14))).toHaveLength(0);
  });
});
