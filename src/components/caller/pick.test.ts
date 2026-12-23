import { describe, expect, it } from 'vitest';
import type { Square } from '@/types';
import { bestLine, callLabels, callOne, callState, callWeight } from './pick';

function square(position: number, over: Partial<Square> = {}): Square {
  return {
    id: `s${position}`,
    board_id: 'b',
    position,
    title: `Idea ${position}`,
    teaser: null,
    description: null,
    tags: [],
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
    ...over,
  };
}

/** A whole card: every square written, the middle one free and daubed. */
function card(over: Record<number, Partial<Square>> = {}): Square[] {
  return Array.from({ length: 25 }, (_, p) =>
    square(p, { ...(p === 12 ? { is_free: true, status: 'completed', title: null } : {}), ...over[p] }),
  );
}

const done = { status: 'completed', completed_at: '2027-02-01' } as const;
const blank = { status: 'empty', title: null } as const;

/** Dice that give the same answers in the same order, round and round. */
function dice(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('callWeight', () => {
  it('is 1 where nothing nearby is daubed', () => {
    expect(callWeight(0, new Set())).toBe(1);
  });

  it('multiplies by four for each daubed square on the best line', () => {
    // Row 0 has two daubed, column 0 has one: the row counts.
    const daubed = new Set([1, 2, 5]);
    expect(bestLine(0, daubed)).toBe(2);
    expect(callWeight(0, daubed)).toBe(16);
    expect(callWeight(3, new Set([0, 1, 2, 4]))).toBe(256);
  });

  it('counts diagonals', () => {
    expect(bestLine(0, new Set([6, 12, 18]))).toBe(3);
    expect(bestLine(1, new Set([6, 12, 18]))).toBe(1);
  });
});

describe('callState', () => {
  it('is ready while an idea is open', () => {
    expect(callState(card())).toBe('ready');
  });

  it('knows a card with nothing written, even with the free space daubed', () => {
    const empty = card(Object.fromEntries(Array.from({ length: 25 }, (_, p) => [p, p === 12 ? {} : blank])));
    expect(callState(empty)).toBe('nothing-written');
    expect(callOne(empty, { persona: 'a', random: Math.random })).toEqual({ kind: 'nothing-written' });
  });

  it('knows a card where every written idea has happened', () => {
    const all = card(Object.fromEntries(Array.from({ length: 25 }, (_, p) => [p, p < 3 ? done : p === 12 ? {} : blank])));
    expect(callState(all)).toBe('all-daubed');
    expect(callOne(all, { persona: 'a', random: Math.random })).toEqual({ kind: 'all-daubed' });
  });
});

describe('callOne', () => {
  it('never calls the free space, a blank, a daubed square or one without a title', () => {
    const squares = card({ 0: done, 1: blank, 2: { title: '   ' } });
    const called = new Set<number>();
    // Dice that come up everywhere once, so that no square is left out by chance.
    const random = dice(...Array.from({ length: 400 }, (_, i) => (i + 0.5) / 400));
    for (let i = 0; i < 400; i++) {
      const outcome = callOne(squares, { persona: 'a', random });
      if (outcome.kind === 'called') called.add(outcome.square.position);
    }
    for (const p of [0, 1, 2, 12]) expect(called.has(p)).toBe(false);
    expect(called.size).toBe(21);
  });

  it('leans towards a line that is under way', () => {
    // Row 0 has four daubed: position 4 weighs 256, the nineteen others far less.
    const squares = card({ 0: done, 1: done, 2: done, 3: done });
    let hits = 0;
    const random = dice(...Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200));
    for (let i = 0; i < 200; i++) {
      const outcome = callOne(squares, { persona: 'a', random });
      if (outcome.kind === 'called' && outcome.square.position === 4) hits++;
    }
    expect(hits).toBeGreaterThan(100);
    expect(hits).toBeLessThan(200);
  });

  it('follows the dice through the weights in card order', () => {
    const squares = [square(0), square(1), square(2, done), square(3)];
    // Weights: position 0 -> 4, position 1 -> 4, position 3 -> 4 (row 0 has one daubed).
    const at = (r: number) => {
      const outcome = callOne(squares, { persona: 'a', random: () => r });
      return outcome.kind === 'called' ? outcome.square.position : -1;
    };
    expect(at(0)).toBe(0);
    expect(at(0.34)).toBe(1);
    expect(at(0.99)).toBe(3);
    expect(at(1)).toBe(3);
  });

  it('never calls the same square twice in a row', () => {
    const squares = [square(0), square(1)];
    for (let i = 0; i < 50; i++) {
      const outcome = callOne(squares, { persona: 'a', avoidId: 's0', random: Math.random });
      expect(outcome.kind === 'called' && outcome.square.id).toBe('s1');
    }
  });

  it('leaves what is already up next alone while there is anything else', () => {
    const squares = [square(0), square(1), square(2)];
    for (let i = 0; i < 50; i++) {
      const outcome = callOne(squares, { persona: 'a', avoidId: 's0', upNextId: 's1', random: Math.random });
      expect(outcome.kind === 'called' && outcome.square.id).toBe('s2');
    }
  });

  it('calls what is up next again rather than the square just called', () => {
    const outcome = callOne([square(0), square(1)], { persona: 'a', avoidId: 's0', upNextId: 's1', random: Math.random });
    expect(outcome.kind === 'called' && outcome.square.id).toBe('s1');
    const only = callOne([square(1)], { persona: 'a', upNextId: 's1', random: Math.random });
    expect(only.kind === 'called' && only.square.id).toBe('s1');
  });

  it('keeps to the label when its other idea is the one up next', () => {
    const squares = [square(0, { tags: ['music'] }), square(1, { tags: ['music'] }), square(2)];
    const outcome = callOne(squares, { persona: 'a', label: 'music', avoidId: 's0', upNextId: 's1', random: Math.random });
    expect(outcome).toMatchObject({ kind: 'called', offLabel: null });
    expect(outcome.kind === 'called' && outcome.square.id).toBe('s1');
  });

  it('calls the last idea again when it is the only one', () => {
    const outcome = callOne([square(0)], { persona: 'a', avoidId: 's0', random: Math.random });
    expect(outcome).toMatchObject({ kind: 'called', offLabel: null });
    expect(outcome.kind === 'called' && outcome.square.id).toBe('s0');
  });

  it('sticks to a label, whatever its case', () => {
    const squares = [square(0, { tags: ['Outdoors'] }), square(1, { tags: ['home'] }), square(2, { tags: ['outdoors ', 'food'] })];
    for (let i = 0; i < 50; i++) {
      const outcome = callOne(squares, { persona: 'a', label: 'outdoors', random: Math.random });
      expect(outcome.kind === 'called' && outcome.offLabel).toBe(null);
      expect(outcome.kind === 'called' && [0, 2].includes(outcome.square.position)).toBe(true);
    }
  });

  it('calls from everything, and says so, when nothing open carries the label', () => {
    const squares = [square(0, { tags: ['home'] }), square(1, { tags: ['music'], ...done })];
    const outcome = callOne(squares, { persona: 'a', label: 'music', random: Math.random });
    expect(outcome).toMatchObject({ kind: 'called', offLabel: 'empty' });
    expect(outcome.kind === 'called' && outcome.square.id).toBe('s0');
  });

  it('moves off the label when its only idea was just called', () => {
    const squares = [square(0, { tags: ['music'] }), square(1), square(2)];
    const outcome = callOne(squares, { persona: 'a', label: 'music', avoidId: 's0', random: Math.random });
    expect(outcome).toMatchObject({ kind: 'called', offLabel: 'spent' });
    expect(outcome.kind === 'called' && outcome.square.id).not.toBe('s0');
  });

  it('does not let a label give away a square sealed for this phone', () => {
    const squares = [square(0, { tags: ['splurge'], is_surprise: true, author: 'b' }), square(1, { tags: ['home'] })];
    const forAshley = callOne(squares, { persona: 'a', label: 'splurge', random: () => 0 });
    expect(forAshley).toMatchObject({ kind: 'called', offLabel: 'empty' });
    const forJeff = callOne(squares, { persona: 'b', label: 'splurge', random: () => 0 });
    expect(forJeff).toMatchObject({ kind: 'called', offLabel: null });
    expect(forJeff.kind === 'called' && forJeff.square.id).toBe('s0');
  });

  it('still calls a sealed square under anything', () => {
    const squares = [square(0, { is_surprise: true, author: 'b' })];
    const outcome = callOne(squares, { persona: 'a', random: Math.random });
    expect(outcome.kind === 'called' && outcome.square.id).toBe('s0');
  });
});

describe('callLabels', () => {
  it('lists labels on at least two open ideas, most common first', () => {
    const squares = [
      square(0, { tags: ['home', 'food'] }),
      square(1, { tags: ['Food', 'outdoors'] }),
      square(2, { tags: ['food', 'home'] }),
      square(3, { tags: ['music'] }),
      square(4, { tags: ['music'], ...done }),
    ];
    expect(callLabels(squares, 'a')).toEqual(['food', 'home']);
  });

  it('counts a label once per square and breaks ties by name', () => {
    const squares = [square(0, { tags: ['silly', 'silly', 'art'] }), square(1, { tags: ['art', 'silly'] })];
    expect(callLabels(squares, 'a')).toEqual(['art', 'silly']);
  });

  it('gives six at most', () => {
    const tags = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const squares = [square(0, { tags }), square(1, { tags }), square(2, { tags: ['h'] })];
    expect(callLabels(squares, 'a')).toEqual(['h', 'a', 'b', 'c', 'd', 'e']);
  });

  it('is empty when no label repeats', () => {
    expect(callLabels([square(0, { tags: ['home'] }), square(1, { tags: ['food'] })], 'a')).toEqual([]);
  });

  it('leaves out labels on squares sealed for this phone', () => {
    const squares = [
      square(0, { tags: ['splurge'], is_surprise: true, author: 'b' }),
      square(1, { tags: ['splurge'], is_surprise: true, author: 'b' }),
    ];
    expect(callLabels(squares, 'a')).toEqual([]);
    expect(callLabels(squares, null)).toEqual([]);
    expect(callLabels(squares, 'b')).toEqual(['splurge']);
  });
});
