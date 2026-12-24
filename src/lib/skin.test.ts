import { describe, expect, it } from 'vitest';
import { openingDecision, skinFor } from './skin';

type Card = Parameters<typeof openingDecision>[0];
const card = (extra: Partial<Card> = {}): Card => ({
  id: 'b27',
  year: 2027,
  previous_board_id: 'b26',
  released_at: '2026-12-31T23:00:00Z',
  opened_at: null,
  given_by: 'b',
  ...extra,
});

describe('skins', () => {
  it("dresses 2026 in last year's clothes and everything after as a hall sheet", () => {
    expect(skinFor({ year: 2026 })).toBe('2026');
    expect(skinFor({ year: 2025 })).toBe('2026');
    expect(skinFor({ year: 2027 })).toBe('hall');
    expect(skinFor({ year: 2030 })).toBe('hall');
  });
});

describe('who gets the opening', () => {
  it('plays for the person a gift was made for', () => {
    expect(openingDecision(card(), {}, 'a')).toBe('play');
  });

  it("never plays on the giver's own phones, so they cannot open the gift first", () => {
    expect(openingDecision(card(), {}, 'b')).toBe('no');
  });

  it('asks whose phone it is before deciding, when it does not know', () => {
    expect(openingDecision(card(), {}, null)).toBe('ask-who');
  });

  it('plays for either of them when the card was made together', () => {
    expect(openingDecision(card({ given_by: null }), {}, null)).toBe('play');
    expect(openingDecision(card({ given_by: null }), {}, 'b')).toBe('play');
  });

  it('plays once: not after this phone watched it, not after anyone opened the card', () => {
    expect(openingDecision(card(), { b27: true }, 'a')).toBe('no');
    // Opened somewhere else already: Ashley's other browser, or Jeff's phone on the night.
    expect(openingDecision(card({ opened_at: '2027-01-01T04:42:00Z' }), {}, 'a')).toBe('no');
  });

  it('never plays for a card still being prepared, a first card, or a 2026 card', () => {
    expect(openingDecision(card({ released_at: null }), {}, 'a')).toBe('no');
    expect(openingDecision(card({ previous_board_id: null }), {}, 'a')).toBe('no');
    expect(openingDecision(card({ year: 2026 }), {}, 'a')).toBe('no');
  });
});
