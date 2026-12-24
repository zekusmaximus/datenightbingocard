import { describe, expect, it } from 'vitest';
import { envelopes } from '@/lib/prizes';
import type { Persona, Prize, PrizeRung } from '@/types';
import {
  SENTENCE_MAX,
  cleanSentence,
  envelopeView,
  fromLine,
  mayWrite,
  nextEnvelopeLine,
  openedDay,
  placeholderFor,
  statusLine,
  takenLine,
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

  it('shuts an envelope the other phone has sealed while this one was still writing, and shows no word of it', () => {
    const shared = prize('full', { giver: null, text: 'A weekend away.' });
    for (const squares of [card(), card(Array.from({ length: 25 }, (_, i) => i))]) {
      const view = envelopeView(pick(envelopes(gifted, [shared], squares, 'b'), 'full'), 'b', true);
      expect(view).toMatchObject({ kind: 'taken', text: null, foil: true, flapUp: false });
      expect(JSON.stringify(view)).not.toContain('weekend');
    }
    const opened = envelopes(gifted, [{ ...shared, opened_at: '2027-12-01T00:00:00.000Z' }], card(), 'b');
    expect(envelopeView(pick(opened, 'full'), 'b', true).kind).toBe('opened');
  });

  it('treats a sentence of only spaces as not written', () => {
    const list = envelopes(gifted, [prize('first', { text: '   ' })], card(), 'b');
    expect(envelopeView(pick(list, 'first'), 'b').kind).toBe('write');
  });
});

describe('the words', () => {
  const status = (list: ReturnType<typeof envelopes>, rung: PrizeRung, persona: Persona) => {
    const envelope = pick(list, rung);
    return statusLine(envelopeView(envelope, persona), envelope, envelope.giver === 'a' ? 'Ashley' : envelope.giver === 'b' ? 'Jeff' : '');
  };

  it('says who an envelope is from', () => {
    expect(fromLine(names, 'b')).toBe('from Jeff');
    expect(fromLine(names, null)).toBe('from both of you');
  });

  it('says where an envelope stands without a word about the other person’s blank', () => {
    const squares = card([12, 3]);
    const mine = envelopes(gifted, [prize('line')], squares, 'b');
    expect(status(mine, 'line', 'b')).toBe('Sealed.');
    expect(status(mine, 'first', 'b')).toBe("Won. Write what’s inside and it opens.");

    const theirs = envelopes(gifted, [prize('line')], squares, 'a');
    expect(status(theirs, 'first', 'a')).toBe('Won. Jeff opens this one.');
    // Written or not, the other person's row says the same.
    expect(status(theirs, 'line', 'a')).toBeNull();
    expect(status(envelopes(gifted, [], squares, 'a'), 'line', 'a')).toBeNull();
    expect(status(theirs, 'three', 'a')).toBeNull();
  });

  it('names whoever sealed it first only when there is no doubt', () => {
    expect(takenLine('Ashley')).toBe('Ashley just sealed this one.');
    expect(takenLine(null)).toBe('This one was sealed somewhere else.');
  });

  it('gives the day an envelope was opened as a local day', () => {
    const local = new Date(2027, 1, 14, 21, 30).toISOString();
    expect(openedDay(local)).toBe('2027-02-14');
    expect(openedDay(null)).toBeNull();
    expect(openedDay('nonsense')).toBeNull();
    expect(status(envelopes(gifted, [prize('first', { opened_at: local })], card([3]), 'a'), 'first', 'a')).toBe('Opened February 14, 2027.');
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

  it('never calls one that was won before it was written the next one', () => {
    const squares = card([12, 3]);
    // The one who writes it is asked for its words. The other one is not told that it is blank.
    expect(nextEnvelopeLine(envelopes(gifted, [], squares, 'b'), false, 'b')).toBe('An envelope is won. Write what’s inside.');
    expect(nextEnvelopeLine(envelopes(gifted, [], squares, 'a'), false, 'a')).toBe('Next envelope: three in a row.');
    expect(nextEnvelopeLine(envelopes(gifted, [], squares, null), false, null)).toBe('Next envelope: three in a row.');
    // On a card nobody gave, either of them writes it.
    expect(nextEnvelopeLine(envelopes({ given_by: null }, [], squares, 'a'), false, 'a')).toBe('An envelope is won. Write what’s inside.');
    // One that can be opened goes before one that wants writing.
    const three = card([0, 1, 2, 12]);
    expect(nextEnvelopeLine(envelopes(gifted, [prize('three')], three, 'b'), false, 'b')).toBe('An envelope is ready to open.');
  });

  it('goes quiet once every envelope is open', () => {
    const all = (['first', 'three', 'line', 'two', 'full'] as const).map((rung) => prize(rung, { opened_at: '2027-12-01T00:00:00.000Z' }));
    expect(nextEnvelopeLine(envelopes(gifted, all, card(Array.from({ length: 25 }, (_, i) => i)), 'a'), false)).toBeNull();
  });
});
