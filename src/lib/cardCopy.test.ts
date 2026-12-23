import { describe, expect, it } from 'vitest';
import { cardProgress } from './bingo';
import { bingoCall, cardSerial, coupleNames, lineName, statusPhrase, tallyText, yearDigits } from './cardCopy';
import { LINES } from './bingo';

const card = (done: number[]) =>
  Array.from({ length: 25 }, (_, position) => ({ position, status: done.includes(position) ? 'completed' : 'filled' }));

describe('what the card says', () => {
  it('counts what was gained and never what is left', () => {
    expect(tallyText(0)).toBe('No ink on the card yet');
    expect(tallyText(1)).toBe('One square daubed');
    expect(tallyText(5)).toBe('5 squares daubed');
    for (const n of [0, 1, 4, 12, 25]) {
      expect(tallyText(n)).not.toMatch(/of|left|%|\//);
    }
  });

  it('says nothing when there is nothing to say', () => {
    expect(statusPhrase(cardProgress(card([])))).toBe('');
    expect(statusPhrase(cardProgress(card([1, 10, 14, 20])))).toBe('');
  });

  it('points at a line that is one away', () => {
    expect(statusPhrase(cardProgress(card([10, 11, 12, 13])))).toBe('one to go on the middle row');
    expect(statusPhrase(cardProgress(card([3, 8, 13, 18])))).toBe('one to go on the G column');
    expect(statusPhrase(cardProgress(card([0, 6, 12, 18])))).toBe('one to go on a diagonal');
    expect(statusPhrase(cardProgress(card([10, 11, 12, 13, 2, 7, 17])))).toBe('one to go on two lines');
  });

  it('calls lines and a full house', () => {
    expect(statusPhrase(cardProgress(card([10, 11, 12, 13, 14])))).toBe('Bingo, line one');
    expect(statusPhrase(cardProgress(card([10, 11, 12, 13, 14, 2, 7, 17, 22])))).toBe('Bingo, two lines');
    expect(statusPhrase(cardProgress(card(Array.from({ length: 25 }, (_, i) => i))))).toBe('Full house');
    expect(bingoCall(1)).toBe('Bingo!');
    expect(bingoCall(2)).toBe('Double bingo!');
  });

  it('names lines, cards and people', () => {
    expect(lineName(LINES.find((l) => l.id === 'row-0')!)).toBe('the top row');
    expect(lineName(LINES.find((l) => l.id === 'row-4')!)).toBe('the bottom row');
    expect(lineName(LINES.find((l) => l.id === 'col-0')!)).toBe('the B column');
    expect(cardSerial(2, 2027)).toBe('Card no. 2, 2027');
    expect(coupleNames({ person_a: 'Ashley', person_b: 'Jeff' })).toBe('Ashley & Jeff');
    expect(yearDigits(2027)).toBe('27');
    expect(yearDigits(2030)).toBe('30');
  });
});
