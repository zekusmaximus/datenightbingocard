import { describe, expect, it } from 'vitest';
import { blotOffset, blotPath, blotSpecks, hashSeed, seededRandom, streakPath } from './ink';

describe('seeded ink', () => {
  it('gives the same numbers for the same seed and different ones otherwise', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it('hashes ids to stable, spread-out seeds', () => {
    const id = '0665fba3-53c2-479a-b5a6-6292b3fad377';
    expect(hashSeed(id)).toBe(hashSeed(id));
    const seeds = new Set(Array.from({ length: 200 }, (_, i) => hashSeed(`square-${i}`)));
    expect(seeds.size).toBe(200);
  });

  it('draws a closed blot that stays close to its radius and is unique per seed', () => {
    const d = blotPath(7, 50, 50, 40);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect((d.match(/C/g) ?? []).length).toBe(14);
    expect(blotPath(7, 50, 50, 40)).toBe(d);
    expect(blotPath(8, 50, 50, 40)).not.toBe(d);
    const numbers = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...numbers)).toBeGreaterThan(0);
    expect(Math.max(...numbers)).toBeLessThan(100);
  });

  it('throws two or three specks just outside the blot', () => {
    for (let seed = 1; seed < 40; seed++) {
      const specks = blotSpecks(seed, 50, 50, 40);
      expect(specks.length === 2 || specks.length === 3).toBe(true);
      for (const s of specks) {
        const distance = Math.hypot(s.x - 50, s.y - 50);
        expect(distance).toBeGreaterThan(40);
        expect(distance).toBeLessThan(49);
      }
    }
  });

  it('nudges a blot off centre by a few units at most', () => {
    const { dx, dy } = blotOffset(99);
    expect(Math.abs(dx)).toBeLessThanOrEqual(3);
    expect(Math.abs(dy)).toBeLessThanOrEqual(3);
    expect(blotOffset(99)).toEqual({ dx, dy });
  });

  it('draws a streak through a line of centres', () => {
    const row: Array<[number, number]> = [[36, 180], [108, 180], [180, 180], [252, 180], [324, 180]];
    const d = streakPath(row, 16, 3);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    const ys = d.match(/,(-?\d+(\.\d+)?)/g)!.map((s) => Number(s.slice(1)));
    expect(Math.min(...ys)).toBeGreaterThan(160);
    expect(Math.max(...ys)).toBeLessThan(200);
    expect(streakPath([[0, 0]], 16, 3)).toBe('');
    // A diagonal works the same way.
    expect(streakPath([[36, 36], [324, 324]], 16, 3).endsWith('Z')).toBe(true);
  });
});
