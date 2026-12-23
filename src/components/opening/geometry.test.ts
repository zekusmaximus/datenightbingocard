import { describe, expect, it } from 'vitest';
import { CENTRE, HOLD_DRAIN_MS, HOLD_FILL_MS, fitBox, floodReach, mirrorPosition, pileSpot, printRanks, stepHold, titleStep, wedge } from './geometry';

describe('the back of the card', () => {
  it('swaps the columns over and keeps the row', () => {
    expect(mirrorPosition(0)).toBe(4);
    expect(mirrorPosition(4)).toBe(0);
    expect(mirrorPosition(10)).toBe(14);
    expect(mirrorPosition(20)).toBe(24);
    expect(mirrorPosition(1)).toBe(3);
  });

  it('leaves the middle column where it is', () => {
    for (const p of [2, 7, 12, 17, 22]) expect(mirrorPosition(p)).toBe(p);
  });

  it('is its own undoing', () => {
    for (let p = 0; p < 25; p++) expect(mirrorPosition(mirrorPosition(p))).toBe(p);
  });
});

describe('the order the card prints in', () => {
  const ranks = printRanks();

  it('gives every square its own turn', () => {
    expect([...ranks].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i));
  });

  it('starts at the corners and ends on the middle square', () => {
    expect([0, 4, 20, 24].map((p) => ranks[p]).sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    expect(ranks[CENTRE]).toBe(24);
  });

  it('prints the squares next to the middle after the ones further out', () => {
    for (const near of [7, 11, 13, 17]) {
      for (const far of [1, 3, 5, 9, 15, 19, 21, 23, 2, 10, 14, 22, 6, 8, 16, 18]) expect(ranks[near]).toBeGreaterThan(ranks[far]);
    }
  });
});

describe('the hold ring', () => {
  it('shows nothing at the start and everything at the end', () => {
    expect(wedge(0)).toBe('polygon(50% 50%, 50% 0%, 50% 0%)');
    expect(wedge(1)).toBe('polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)');
    expect(wedge(-3)).toBe(wedge(0));
    expect(wedge(7)).toBe(wedge(1));
  });

  it('sweeps clockwise from twelve o\'clock', () => {
    expect(wedge(0.25)).toBe('polygon(50% 50%, 50% 0%, 100% 0%, 100% 50%)');
    expect(wedge(0.5)).toBe('polygon(50% 50%, 50% 0%, 100% 0%, 100% 100%, 50% 100%)');
    expect(wedge(0.75)).toBe('polygon(50% 50%, 50% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 50%)');
  });

  it('reaches a corner exactly at an eighth', () => {
    expect(wedge(0.125)).toBe('polygon(50% 50%, 50% 0%, 100% 0%)');
  });

  it('fills in 1.2 seconds of holding', () => {
    let fill = 0;
    for (let t = 0; t < HOLD_FILL_MS; t += 16) fill = stepHold(fill, true, 16);
    expect(fill).toBeGreaterThan(0.98);
    expect(stepHold(fill, true, 100)).toBe(1);
  });

  it('drains faster than it fills, and stops at empty', () => {
    expect(HOLD_DRAIN_MS).toBeLessThan(HOLD_FILL_MS);
    expect(stepHold(0.5, false, HOLD_DRAIN_MS / 2)).toBe(0);
    expect(stepHold(0.5, false, 16)).toBeLessThan(0.5);
    expect(stepHold(0, false, 1000)).toBe(0);
  });

  it('picks up where it was when pressed again', () => {
    const half = stepHold(0, true, HOLD_FILL_MS / 2);
    const dipped = stepHold(half, false, 45);
    expect(dipped).toBeCloseTo(0.4, 5);
    expect(stepHold(dipped, true, HOLD_FILL_MS * 0.6)).toBe(1);
  });
});

describe('the heap', () => {
  it('is the same heap every time', () => {
    expect(pileSpot(7, 'b26')).toEqual(pileSpot(7, 'b26'));
    expect(pileSpot(7, 'b26')).not.toEqual(pileSpot(8, 'b26'));
  });

  it('stays small: a couple of squares wide, well under one high', () => {
    for (let p = 0; p < 25; p++) {
      const spot = pileSpot(p, 'b26');
      expect(Math.abs(spot.x)).toBeLessThanOrEqual(1.05);
      expect(Math.abs(spot.y)).toBeLessThanOrEqual(0.18);
      expect(Math.abs(spot.rotate)).toBeLessThanOrEqual(28);
    }
  });

  it('lands squares from the left of the card on the left of the heap', () => {
    const left = [0, 5, 10, 15, 20].reduce((sum, p) => sum + pileSpot(p, 'b26').x, 0);
    const right = [4, 9, 14, 19, 24].reduce((sum, p) => sum + pileSpot(p, 'b26').x, 0);
    expect(left).toBeLessThan(0);
    expect(right).toBeGreaterThan(0);
  });
});

describe('fitting a snapshot', () => {
  it('fills the width for a landscape photo', () => {
    expect(fitBox(4 / 3, 300, 400)).toEqual({ width: 300, height: 225 });
  });

  it('fills the height for a portrait photo', () => {
    expect(fitBox(3 / 4, 300, 320)).toEqual({ width: 240, height: 320 });
  });

  it('assumes four by three when the proportions are not known', () => {
    expect(fitBox(Number.NaN, 300, 400)).toEqual({ width: 300, height: 225 });
    expect(fitBox(0, 300, 400)).toEqual({ width: 300, height: 225 });
  });

  it('never goes negative when there is no room', () => {
    expect(fitBox(1, 300, -20)).toEqual({ width: 0, height: 0 });
  });
});

describe('the flood', () => {
  it('reaches the farthest corner from where the ball lands', () => {
    expect(floodReach(195, 300, 390, 844)).toBe(Math.ceil(Math.hypot(195, 544)) + 2);
    expect(floodReach(0, 0, 390, 844)).toBe(Math.ceil(Math.hypot(390, 844)) + 2);
  });
});

describe('how large a title can be set', () => {
  it('sets short titles largest', () => {
    expect(titleStep('Pho run')).toBe(0);
    expect(titleStep('Fondue at home')).toBe(0);
  });

  it('steps down as titles get longer', () => {
    expect(titleStep('Pottery wheel class')).toBe(1);
    expect(titleStep('Day trip with no plan whatsoever')).toBe(2);
    expect(titleStep('Karaoke night 🎤 no backing out now, promise me')).toBe(3);
  });

  it('steps down for a word that cannot wrap', () => {
    expect(titleStep('Stargazing')).toBe(0);
    expect(titleStep('Thanksgiving')).toBe(1);
    expect(titleStep('Rollercoasters!')).toBe(2);
  });
});
