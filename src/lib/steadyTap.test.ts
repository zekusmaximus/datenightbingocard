import { describe, expect, it } from 'vitest';
import { isDrift } from './steadyTap';

const start = { x: 100, y: 200 };

describe('isDrift', () => {
  it('lets a fingertip roll a few pixels in any direction', () => {
    for (const [dx, dy] of [[0, 0], [2, 0], [0, -4], [-6, 6], [7, 7], [0, 9]]) {
      expect(isDrift(start, { x: 100 + dx, y: 200 + dy }), `${dx}, ${dy}`).toBe(true);
    }
  });

  it('takes anything further for a drag, measured as a finger travels: straight across', () => {
    for (const [dx, dy] of [[10, 0], [0, 10], [0, -40], [8, 8]]) {
      expect(isDrift(start, { x: 100 + dx, y: 200 + dy }), `${dx}, ${dy}`).toBe(false);
    }
  });
});
