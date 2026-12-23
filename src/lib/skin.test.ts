import { describe, expect, it } from 'vitest';
import { needsOpening, skinFor } from './skin';

const card = (extra: Partial<Parameters<typeof needsOpening>[0]> = {}) => ({
  id: 'b27',
  year: 2027,
  previous_board_id: 'b26',
  released_at: '2026-12-31T23:00:00Z',
  opened_at: null,
  ...extra,
});

describe('skins and openings', () => {
  it('dresses 2026 in last year\'s clothes and everything after as a hall sheet', () => {
    expect(skinFor({ year: 2026 })).toBe('2026');
    expect(skinFor({ year: 2025 })).toBe('2026');
    expect(skinFor({ year: 2027 })).toBe('hall');
    expect(skinFor({ year: 2030 })).toBe('hall');
  });

  it('plays the opening once, for a card that was given and not yet opened', () => {
    expect(needsOpening(card(), {})).toBe(true);
    expect(needsOpening(card(), { b27: true })).toBe(false);
    // Still being prepared: the maker never gets it revealed.
    expect(needsOpening(card({ released_at: null }), {})).toBe(false);
    // Already opened somewhere else (her other browser, his phone on the night).
    expect(needsOpening(card({ opened_at: '2027-01-01T04:42:00Z' }), {})).toBe(false);
    // A couple's very first card has no last year to look back on.
    expect(needsOpening(card({ previous_board_id: null }), {})).toBe(false);
    expect(needsOpening(card({ year: 2026 }), {})).toBe(false);
  });
});
