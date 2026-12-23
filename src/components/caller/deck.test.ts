import { describe, expect, it } from 'vitest';
import { drawIdea } from './deck';
import type { CalledIdea } from './IdeaCaller';

const deck: CalledIdea[] = ['One', 'Two', 'Three', 'Four'].map((title) => ({ title, teaser: '', tags: ['home'] }));

describe('drawIdea', () => {
  it('never suggests a title already on the card, whatever its case', () => {
    for (let i = 0; i < 40; i++) {
      const draw = drawIdea(deck, { exclude: ['ONE', ' two '], random: Math.random });
      expect(['Three', 'Four']).toContain(draw?.idea.title);
    }
  });

  it('gives nothing when every idea is already on the card', () => {
    expect(drawIdea(deck, { exclude: ['one', 'two', 'three', 'four'], random: Math.random })).toBeNull();
  });

  it('goes through the whole deck before repeating', () => {
    let seen: string[] = [];
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      const draw = drawIdea(deck, { seen, random: Math.random });
      if (!draw) throw new Error('the deck ran dry');
      order.push(draw.idea.title);
      seen = draw.seen;
    }
    expect([...order].sort()).toEqual(['Four', 'One', 'Three', 'Two']);
    expect(seen).toEqual(order);
  });

  it('starts again when the deck is spent, with a different idea from the last one', () => {
    for (let i = 0; i < 40; i++) {
      const draw = drawIdea(deck, { seen: ['One', 'Two', 'Three', 'Four'], random: Math.random });
      expect(draw?.idea.title).not.toBe('Four');
      expect(draw?.seen).toEqual([draw?.idea.title]);
    }
  });

  it('repeats the only idea there is', () => {
    const draw = drawIdea(deck, { exclude: ['one', 'two', 'three'], seen: ['Four'], random: Math.random });
    expect(draw?.idea.title).toBe('Four');
  });

  it('follows the dice', () => {
    expect(drawIdea(deck, { random: () => 0 })?.idea.title).toBe('One');
    expect(drawIdea(deck, { random: () => 0.5 })?.idea.title).toBe('Three');
    expect(drawIdea(deck, { random: () => 1 })?.idea.title).toBe('Four');
  });
});
