import { describe, expect, it } from 'vitest';
import type { Square } from '@/types';
import { callLabels, callOne, plainLabel } from './pick';

function idea(position: number, tags: string[]): Square {
  return {
    id: `s${position}`,
    board_id: 'b',
    position,
    title: `Idea ${position}`,
    teaser: null,
    description: null,
    tags,
    status: 'filled',
    completed_at: null,
    date_notes: null,
    vibe_rating: null,
    updated_at: '2027-01-01T00:00:00Z',
    is_free: false,
    is_surprise: false,
    revealed_at: null,
    author: 'b',
    created_by: null,
    planned_for: null,
    line_a: null,
    line_b: null,
    carried_from: null,
  };
}

describe('a label in its old spelling', () => {
  it('counts as the new one', () => {
    expect(plainLabel(' Cosy ')).toBe('cozy');
    expect(plainLabel('cozy')).toBe('cozy');
    expect(plainLabel('Home')).toBe('home');
  });

  it('shares one chip with the new one', () => {
    expect(callLabels([idea(1, ['cosy']), idea(2, ['cozy']), idea(3, ['home'])], 'a')).toEqual(['cozy']);
  });

  it('is found by the chip, and by a choice this phone still remembers in the old spelling', () => {
    const squares = [idea(1, ['home']), idea(2, ['cosy'])];
    for (const label of ['cozy', 'cosy']) {
      const outcome = callOne(squares, { label, persona: 'a', random: () => 0 });
      expect(outcome).toMatchObject({ kind: 'called', offLabel: null, square: { id: 's2' } });
    }
  });
});
