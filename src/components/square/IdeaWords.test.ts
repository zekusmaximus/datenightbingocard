import { describe, expect, it } from 'vitest';
import type { Square } from '@/types';
import { LABEL_MAX, TITLE_MAX, addLabels, cleanLabel, cleanText, fromCalledIdea, fromLastYear, nearlyFull } from './IdeaWords';

describe('the words of an idea', () => {
  it('are trimmed and cut, and never through the middle of an emoji', () => {
    expect(cleanText('  Night swim  ', TITLE_MAX)).toBe('Night swim');
    expect(cleanText('   ', TITLE_MAX)).toBeNull();
    expect(cleanText(`${'x'.repeat(TITLE_MAX - 1)}🌌`, TITLE_MAX)).toBe('x'.repeat(TITLE_MAX - 1));
    expect(cleanLabel(`${'x'.repeat(LABEL_MAX - 1)}🌌`)).toBe('x'.repeat(LABEL_MAX - 1));
  });

  it('are brought back from last year whole, though that app let them be longer', () => {
    const long = { title: 'A '.repeat(60).trim(), teaser: 'b'.repeat(300), description: 'c'.repeat(3000) };
    const back = fromLastYear({ id: 'old', tags: ['Outdoors'], ...long } as Square);
    expect(back).toEqual({ ...long, tags: ['outdoors'], carried_from: 'old' });
    // One from the deck keeps to what this app takes.
    expect(fromCalledIdea({ title: long.title, teaser: '', tags: [] } as never).title?.length).toBeLessThanOrEqual(TITLE_MAX);
  });

  it('keep six labels at most, each of them once', () => {
    expect(addLabels(['free'], 'Free, after dark,, outdoors')).toEqual(['free', 'after dark', 'outdoors']);
    expect(addLabels(['a', 'b', 'c', 'd', 'e'], 'f, g')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('say how much room is left once there is little', () => {
    expect(nearlyFull(20, TITLE_MAX)).toBeNull();
    expect(nearlyFull(TITLE_MAX - 1, TITLE_MAX)).toBe('1 character left');
  });
});
