import { describe, expect, it } from 'vitest';
import { LINES } from '@/lib/bingo';
import {
  FULL_HOUSE_CALL,
  callFor,
  callLines,
  creditFor,
  elsewhereMessage,
  inkOrder,
  rippleOrder,
  subtitleFor,
  unsealedMessage,
  whileAwayMessage,
} from './moments';

const line = (id: string) => {
  const found = LINES.find((l) => l.id === id);
  if (!found) throw new Error(`no line ${id}`);
  return found;
};

describe('callFor and subtitleFor', () => {
  it('calls one line by its name', () => {
    expect(callFor([line('row-2')])).toBe('Bingo!');
    expect(subtitleFor([line('row-2')])).toBe('the middle row');
    expect(subtitleFor([line('col-3')])).toBe('the G column');
    expect(subtitleFor([line('diag-up')])).toBe('a diagonal');
  });

  it('says how many when one daub finishes several', () => {
    const two = [line('row-2'), line('col-2')];
    expect(callFor(two)).toBe('Double bingo!');
    expect(subtitleFor(two)).toBe('two lines at once');
    expect(subtitleFor([...two, line('diag-down')])).toBe('three lines at once');
  });

  it('does not claim lines were finished at once when they were not', () => {
    const two = [line('row-2'), line('col-1')];
    expect(callFor(two, false)).toBe('Bingo!');
    expect(subtitleFor(two, false)).toBe('two lines');
    expect(subtitleFor([line('row-2')], false)).toBe('the middle row');
    expect(creditFor('Jeff', true)).toBe('Jeff daubed them.');
  });

  it('still makes a call when a full house arrives with no lines listed', () => {
    expect(callFor([])).toBe('Bingo!');
    expect(subtitleFor([])).toBe('');
  });
});

describe('creditFor and unsealedMessage', () => {
  it('names the other person when the phone knows who that is', () => {
    expect(creditFor('Jeff')).toBe('Jeff daubed it.');
    expect(unsealedMessage('Ashley')).toBe('Ashley scratched one open.');
  });

  it('says nothing about who when it does not', () => {
    expect(creditFor('')).toBe('');
    expect(creditFor('  ')).toBe('');
    expect(unsealedMessage('')).toBe('One was scratched open.');
  });
});

describe('elsewhereMessage', () => {
  const two = [line('row-2'), line('col-1')];

  it('names the person, the line and the card', () => {
    expect(elsewhereMessage('Ashley', 2026, [line('row-2')], false)).toBe('Ashley finished the middle row on the 2026 card.');
    expect(elsewhereMessage('You', 2026, [line('diag-up')], false)).toBe('You finished a diagonal on the 2026 card.');
    expect(elsewhereMessage('Ashley', 2027, two, false)).toBe('Ashley finished two lines on the 2027 card.');
    expect(elsewhereMessage('Ashley', 2026, two, true)).toBe('Ashley finished the whole 2026 card.');
  });

  it('credits nobody when there is no telling', () => {
    expect(elsewhereMessage('', 2026, [line('row-2')], false)).toBe('The middle row on the 2026 card is finished.');
    expect(elsewhereMessage(' ', 2026, [line('diag-up')], false)).toBe('A diagonal on the 2026 card is finished.');
    expect(elsewhereMessage('', 2026, two, false)).toBe('Two lines on the 2026 card are finished.');
    expect(elsewhereMessage('', 2026, [], true)).toBe('The whole 2026 card is finished.');
  });
});

describe('whileAwayMessage', () => {
  it('names a single date by its title, without doubling the full stop', () => {
    expect(whileAwayMessage(['Picnic at the lake'])).toBe('While you were away: Picnic at the lake.');
    expect(whileAwayMessage(['Dinner out.'])).toBe('While you were away: Dinner out.');
    expect(whileAwayMessage(['Where to?'])).toBe('While you were away: Where to.');
  });

  it('counts what was gained when there are several', () => {
    expect(whileAwayMessage(['a', 'b'])).toBe('Two dates were daubed while you were away.');
    expect(whileAwayMessage(['a', '', 'c'])).toBe('Three dates were daubed while you were away.');
    expect(whileAwayMessage(Array.from({ length: 14 }, () => 'x'))).toBe('14 dates were daubed while you were away.');
  });

  it('keeps a hidden or untitled square to itself', () => {
    expect(whileAwayMessage([''])).toBe('One date was daubed while you were away.');
  });

  it('has nothing to say about nothing', () => {
    expect(whileAwayMessage([])).toBe('');
  });

  it('never counts what is left or scolds', () => {
    for (const message of [whileAwayMessage(['x']), whileAwayMessage(['x', 'y']), whileAwayMessage([''])]) {
      expect(message).not.toMatch(/left|only|missed|still|of 25|%/i);
    }
  });
});

describe('callLines', () => {
  it('leaves a single word alone', () => {
    expect(callLines('Bingo!')).toEqual(['Bingo!']);
  });

  it('breaks longer calls into two lines of about the same length', () => {
    expect(callLines('Double bingo!')).toEqual(['Double', 'bingo!']);
    expect(callLines('Triple bingo!')).toEqual(['Triple', 'bingo!']);
    expect(callLines('Four at once!')).toEqual(['Four at', 'once!']);
    expect(callLines(FULL_HOUSE_CALL)).toEqual(['Full', 'house']);
  });
});

describe('inkOrder', () => {
  it('follows a line in its drawing order', () => {
    expect(inkOrder([line('row-2')])).toEqual([10, 11, 12, 13, 14]);
    expect(inkOrder([line('diag-up')])).toEqual([20, 16, 12, 8, 4]);
  });

  it('daubs a shared square once', () => {
    const order = inkOrder([line('row-2'), line('col-2')]);
    expect(order).toHaveLength(9);
    expect(new Set(order).size).toBe(9);
    expect(order.slice(0, 5)).toEqual([10, 11, 12, 13, 14]);
  });
});

describe('rippleOrder', () => {
  it('covers every square once, starting where the last daub landed', () => {
    const order = rippleOrder(24);
    expect(order).toHaveLength(25);
    expect(new Set(order).size).toBe(25);
    expect(order[0]).toBe(24);
    expect(order[24]).toBe(0);
  });

  it('starts from the middle when it does not know', () => {
    expect(rippleOrder(null)[0]).toBe(12);
  });
});
