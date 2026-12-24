import { describe, expect, it } from 'vitest';
import { pickWords, trimWords } from './words';

describe('which words to quote', () => {
  it('takes the first line that has anything in it, then the notes', () => {
    expect(pickWords({ line_a: 'From one.', line_b: 'From the other.', date_notes: 'Notes.' })).toBe('From one.');
    expect(pickWords({ line_a: '   ', line_b: 'From the other.', date_notes: 'Notes.' })).toBe('From the other.');
    expect(pickWords({ line_a: null, line_b: null, date_notes: 'Notes.' })).toBe('Notes.');
  });

  it('has nothing to quote when nothing was written', () => {
    expect(pickWords({ line_a: null, line_b: '', date_notes: ' \n ' })).toBeNull();
  });

  it('reads a note typed over several lines as one', () => {
    expect(pickWords({ line_a: null, line_b: null, date_notes: 'First line.\n\n  Second line.' })).toBe('First line. Second line.');
  });
});

describe('how much of them to quote', () => {
  it('leaves a short note alone', () => {
    expect(trimWords('Your bowl is the good one.')).toBe('Your bowl is the good one.');
    expect(trimWords('No full stop at all')).toBe('No full stop at all');
  });

  it('stops at the end of the first sentence that gets past 60 characters', () => {
    const notes = 'We burned the first pot and started over. Ate it on the floor by the tree at midnight. Best start to a year.';
    expect(trimWords(notes)).toBe('We burned the first pot and started over. Ate it on the floor by the tree at midnight.');
  });

  it('keeps a single sentence that is a little over 60 characters whole', () => {
    const notes = 'Too early for most of the blooms, but the greenhouse was warm.';
    expect(notes.length).toBeGreaterThan(60);
    expect(trimWords(notes)).toBe(notes);
  });

  it('counts question marks, exclamation marks and closing quotes as sentence ends', () => {
    expect(trimWords('You said "this is the best one yet, and I have had a lot of them." Then we went home.')).toBe(
      'You said "this is the best one yet, and I have had a lot of them."',
    );
    expect(trimWords('You said it was the best night of the whole entire year so far! I agreed. Twice.')).toBe(
      'You said it was the best night of the whole entire year so far!',
    );
    expect(trimWords('Did we really walk all the way back from the harbour in that rain? We did. It was great.')).toBe(
      'Did we really walk all the way back from the harbour in that rain?',
    );
  });

  it('does not stop inside a number', () => {
    const notes = 'We got there at 7.30 and the queue was already around the block and down 4.5 flights. Worth it.';
    expect(trimWords(notes)).toBe('We got there at 7.30 and the queue was already around the block and down 4.5 flights.');
  });

  it('cuts a long ramble at 160 characters, on a word, with an ellipsis', () => {
    const ramble = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const out = trimWords(ramble);
    expect(out.endsWith('…')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(161);
    expect(ramble.startsWith(out.slice(0, -1))).toBe(true);
    // It ends on a whole word.
    expect(ramble.charAt(out.length - 1)).toBe(' ');
  });

  it('uses the ellipsis when the sentence that passes 60 ends too late', () => {
    const notes = `Short one. ${'and then '.repeat(30)}the end.`;
    const out = trimWords(notes);
    expect(out.startsWith('Short one. and then')).toBe(true);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/[ ,]…$/);
  });

  it('never leaves half an emoji before the ellipsis', () => {
    const out = trimWords('🎤'.repeat(120));
    expect(out.endsWith('…')).toBe(true);
    expect(/[\uD800-\uDBFF]…$/.test(out)).toBe(false);
  });

  it('keeps a medium note with no sentence end whole', () => {
    const notes = 'the night we got lost on the way home and found the bakery that only opens after midnight';
    expect(trimWords(notes)).toBe(notes);
  });
});
