import { describe, expect, it } from 'vitest';
import { IDEAS, IDEA_LABELS } from './ideas';

const vocabulary: readonly string[] = IDEA_LABELS;

describe('the idea deck', () => {
  it('holds about ninety ideas', () => {
    expect(IDEAS.length).toBeGreaterThanOrEqual(85);
    expect(IDEAS.length).toBeLessThanOrEqual(110);
  });

  it('has no two ideas with the same title', () => {
    const titles = IDEAS.map((idea) => idea.title.trim().toLowerCase());
    expect(titles.filter((t, i) => titles.indexOf(t) !== i)).toEqual([]);
  });

  it('keeps every title short, trimmed and in sentence case', () => {
    for (const { title } of IDEAS) {
      expect(title, title).toBe(title.trim());
      expect(title.length, title).toBeGreaterThan(0);
      expect(title.length, title).toBeLessThanOrEqual(32);
      expect(title[0], title).toBe(title[0].toUpperCase());
      // Sentence case: no word after the first is capitalised, and nothing is shouted.
      expect(title.slice(1), title).not.toMatch(/[A-Z]/);
    }
  });

  it('gives every idea a hint of at most 80 characters', () => {
    for (const { title, teaser } of IDEAS) {
      expect(teaser, title).toBe(teaser.trim());
      expect(teaser.length, title).toBeGreaterThan(0);
      expect(teaser.length, `${title}: ${teaser}`).toBeLessThanOrEqual(80);
      expect(teaser, title).toMatch(/[.?!]$/);
    }
  });

  it('uses one to three labels from the vocabulary, with no repeats', () => {
    for (const { title, tags } of IDEAS) {
      expect(tags.length, title).toBeGreaterThanOrEqual(1);
      expect(tags.length, title).toBeLessThanOrEqual(3);
      expect(new Set(tags).size, title).toBe(tags.length);
      for (const tag of tags) expect(vocabulary, `${title}: ${tag}`).toContain(tag);
    }
  });

  it('uses every label in the vocabulary', () => {
    const used = new Set(IDEAS.flatMap((idea) => idea.tags));
    expect(vocabulary.filter((label) => !used.has(label))).toEqual([]);
  });

  it('costs nothing at least a third of the time, and rarely asks for real money', () => {
    const free = IDEAS.filter((idea) => idea.tags.includes('free')).length;
    const splurge = IDEAS.filter((idea) => idea.tags.includes('splurge')).length;
    expect(free * 3).toBeGreaterThanOrEqual(IDEAS.length);
    expect(splurge).toBeLessThanOrEqual(8);
  });

  it('follows the copy rules: no em dashes, no arrows, no joining dots', () => {
    for (const { title, teaser } of IDEAS) {
      expect(`${title} ${teaser}`, title).not.toMatch(/[—–→·]/);
    }
  });
});
