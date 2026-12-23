import { describe, expect, it } from 'vitest';
import { envelopes } from '@/lib/prizes';
import type { Persona, Prize, PrizeRung } from '@/types';
import {
  SENTENCE_MAX,
  cleanSentence,
  envelopeView,
  fromLine,
  hiddenLine,
  mayWrite,
  nextEnvelopeLine,
  openedDay,
  placeholderFor,
  statusLine,
} from './envelopeCopy';

const names = { person_a: 'Ashley', person_b: 'Jeff' };
const gifted = { given_by: 'b' as Persona };
const SECRET = 'Breakfast in bed, my treat.';

function prize(rung: PrizeRung, patch: Partial<Prize> = {}): Prize {
  return {
    board_id: 'board',
    rung,
    giver: 'b',
    text: SECRET,
    sealed_at: '2026-12-30T12:00:00.000Z',
    opened_at: null,
    done_on: null,
    updated_at: '2026-12-30T12:00:00.000Z',
    ...patch,
  };
}

/** 25 squares with the given positions daubed; 12 is the free space. */
function card(done: number[] = []) {
  return Array.from({ length: 25 }, (_, position) => ({
    position,
    status: done.includes(position) ? ('completed' as const) : ('filled' as const),
    is_free: position === 12,
  }));
}

const pick = (list: ReturnType<typeof envelopes>, rung: PrizeRung) => list.find((e) => e.rung === rung)!;

describe('envelopeView', () => {
  it('never hands a sealed sentence to the other phone', () => {
    const list = envelopes(gifted, [prize('first'), prize('line')], card(), 'a');
    for (const rung of ['first', 'line'] as const) {
      const view = envelopeView(pick(list, rung), 'a');
      expect(view).toMatchObject({ kind: 'hidden', text: null, foil: true, flapUp: false });
      expect(JSON.stringify(view)).not.toContain(SECRET);
    }
  });

  it('shows the writer their own sealed sentence', () => {
    const list = envelopes(gifted, [prize('first')], card(), 'b');
    expect(envelopeView(pick(list, 'first'), 'b')).toMatchObject({ kind: 'kept', text: SECRET, foil: false });
  });

  it('keeps a won envelope in foil for the other phone until it is opened', () => {
    const squares = card([12, 3]);
    const before = envelopes(gifted, [prize('first')], squares, 'a');
    expect(envelopeView(pick(before, 'first'), 'a')).toMatchObject({ kind: 'ready', won: true, text: null, foil: true });
    const writers = envelopes(gifted, [prize('first')], squares, 'b');
    expect(envelopeView(pick(writers, 'first'), 'b')).toMatchObject({ kind: 'ready', text: SECRET, foil: false });

    const after = envelopes(gifted, [prize('first', { opened_at: '2027-01-09T20:00:00.000Z' })], squares, 'a');
    expect(envelopeView(pick(after, 'first'), 'a')).toMatchObject({ kind: 'opened', text: SECRET, foil: false, flapUp: true });
  });

  it('hides everything still sealed from a phone that has not said whose it is', () => {
    const shared = prize('full', { giver: null, text: 'A weekend away.' });
    const list = envelopes(gifted, [prize('first'), shared], card(), null);
    expect(envelopeView(pick(list, 'first'), null)).toMatchObject({ kind: 'hidden', text: null });
    expect(envelopeView(pick(list, 'full'), null)).toMatchObject({ kind: 'hidden', text: null });
    expect(envelopeView(pick(list, 'three'), null)).toMatchObject({ kind: 'blank', text: null, foil: true });
  });

  it('offers the field only to the phone that may write', () => {
    const list = envelopes(gifted, [], card(), 'a');
    expect(envelopeView(pick(list, 'three'), 'a').kind).toBe('write');
    expect(envelopeView(pick(list, 'first'), 'a').kind).toBe('blank');
    expect(envelopeView(pick(list, 'full'), 'a').kind).toBe('write');
    expect(mayWrite({ giver: null }, null)).toBe(false);
    expect(mayWrite({ giver: 'b' }, 'a')).toBe(false);
    expect(mayWrite({ giver: 'b' }, 'b')).toBe(true);
  });

  it('treats a sentence of only spaces as not written', () => {
    const list = envelopes(gifted, [prize('first', { text: '   ' })], card(), 'b');
    expect(envelopeView(pick(list, 'first'), 'b').kind).toBe('write');
  });
});

describe('the words', () => {
  it('says who an envelope is from', () => {
    expect(fromLine(names, 'b')).toBe('from Jeff');
    expect(fromLine(names, null)).toBe('from both of you');
    expect(hiddenLine(names, { giver: 'b', rung: 'line' })).toBe('From Jeff. Sealed until a bingo.');
    expect(hiddenLine(names, { giver: null, rung: 'full' })).toBe('From both of you. Sealed until a full house.');
  });

  it('says where an envelope stands without a word about the other person’s blank', () => {
    const squares = card([12, 3]);
    const mine = envelopes(gifted, [prize('line')], squares, 'b');
    expect(statusLine(envelopeView(pick(mine, 'line'), 'b'), pick(mine, 'line'))).toBe('Sealed. Opens with a bingo.');
    expect(statusLine(envelopeView(pick(mine, 'first'), 'b'), pick(mine, 'first'))).toBe("Won. Write what's inside and it opens.");

    const theirs = envelopes(gifted, [], squares, 'a');
    expect(statusLine(envelopeView(pick(theirs, 'first'), 'a'), pick(theirs, 'first'))).toBe('Won.');
    expect(statusLine(envelopeView(pick(theirs, 'line'), 'a'), pick(theirs, 'line'))).toBeNull();
    expect(statusLine(envelopeView(pick(theirs, 'three'), 'a'), pick(theirs, 'three'))).toBeNull();
  });

  it('gives the day an envelope was opened as a local day', () => {
    const local = new Date(2027, 1, 14, 21, 30).toISOString();
    expect(openedDay(local)).toBe('2027-02-14');
    expect(openedDay(null)).toBeNull();
    expect(openedDay('nonsense')).toBeNull();
    const list = envelopes(gifted, [prize('first', { opened_at: local })], card([3]), 'a');
    expect(statusLine(envelopeView(pick(list, 'first'), 'a'), pick(list, 'first'))).toBe('Opened February 14, 2027.');
  });

  it('cleans a sentence', () => {
    expect(cleanSentence('  Breakfast\n in   bed. ')).toBe('Breakfast in bed.');
    expect(cleanSentence('x'.repeat(400))).toHaveLength(SENTENCE_MAX);
    expect(cleanSentence(' \n ')).toBe('');
    expect(placeholderFor('first', false)).toBe('Breakfast in bed, my treat.');
    expect(placeholderFor('first', true)).not.toContain('my');
  });
});

describe('nextEnvelopeLine', () => {
  it('says nothing while the card is being prepared and nothing is written', () => {
    expect(nextEnvelopeLine(envelopes(gifted, [], card(), 'b'), true)).toBeNull();
    expect(nextEnvelopeLine(envelopes(gifted, [prize('first')], card(), 'b'), true)).toBe('Next envelope: first date.');
  });

  it('points at one that is ready before the next to win', () => {
    const squares = card([12, 3]);
    expect(nextEnvelopeLine(envelopes(gifted, [prize('first')], squares, 'a'), false)).toBe('An envelope is ready to open.');
    const opened = prize('first', { opened_at: '2027-01-09T20:00:00.000Z' });
    expect(nextEnvelopeLine(envelopes(gifted, [opened], squares, 'a'), false)).toBe('Next envelope: three in a row.');
  });

  it('goes quiet once every envelope is open', () => {
    const all = (['first', 'three', 'line', 'two', 'full'] as const).map((rung) => prize(rung, { opened_at: '2027-12-01T00:00:00.000Z' }));
    expect(nextEnvelopeLine(envelopes(gifted, all, card(Array.from({ length: 25 }, (_, i) => i)), 'a'), false)).toBeNull();
  });
});
