import { describe, expect, it } from 'vitest';
import {
  addEdit,
  dropEntry,
  dropFields,
  forKeptCard,
  hasWords,
  ideaOf,
  isClear,
  markArrived,
  markHeld,
  moveEntry,
  noteSending,
  parseOutbox,
  putIdea,
  resolveEdit,
  settleFields,
  standing,
  wordsOf,
  type Outbox,
} from './outbox';
import type { Square, SquarePatch } from '@/types';

const square = (extra: Partial<Square> = {}): Square => ({
  id: 's1',
  board_id: 'b27',
  position: 3,
  title: 'Pho run',
  teaser: null,
  description: null,
  tags: [],
  status: 'filled',
  completed_at: null,
  date_notes: null,
  vibe_rating: null,
  updated_at: '2027-02-01T00:00:00Z',
  is_free: false,
  is_surprise: false,
  revealed_at: null,
  author: null,
  created_by: null,
  planned_for: null,
  line_a: null,
  line_b: null,
  carried_from: null,
  ...extra,
});

const blank = (extra: Partial<Square> = {}) => square({ title: null, status: 'empty', ...extra });
/** An edit where the store added nothing of its own. */
const edit = (outbox: Outbox, patch: SquarePatch, before: Square) => addEdit(outbox, 's1', patch, before, patch);
/** First words on a blank square: the store adds the status. */
const firstWords = (outbox: Outbox, title: string, before: Square) => addEdit(outbox, 's1', { title, status: 'filled' }, before, { title });
/** The same, by b, who has said whose phone this is. */
const ideaByB = (title: string, before: Square = blank()) =>
  addEdit({}, 's1', { title, status: 'filled', author: 'b' }, before, { title, author: 'b' });
/** "Clear this square". */
const clear = (before: Square) =>
  addEdit({}, 's1', { title: null, teaser: null, description: null, tags: [], author: null, is_surprise: false, status: 'empty' }, before, {
    title: null,
  });

describe('edits the server has not confirmed', () => {
  it('are sent when nobody has touched the square since', () => {
    const before = square();
    const { send, overtaken } = resolveEdit(edit({}, { title: 'Pho run, the place by the lake' }, before).s1, before);
    expect(send).toEqual({ title: 'Pho run, the place by the lake' });
    expect(overtaken).toEqual([]);
  });

  it('never take a daub away: words written offline do not un-daub a date the other phone daubed since', () => {
    const outbox = firstWords({}, 'Night swim', blank());
    // Meanwhile, on the other phone: the same words, daubed, with a line.
    const server = square({ title: 'Night swim', status: 'completed', completed_at: '2027-02-14', line_b: 'Cold.' });
    expect(resolveEdit(outbox.s1, server)).toEqual({ send: {}, overtaken: [] });
  });

  it("leave the other phone's newer words alone and say which fields were overtaken", () => {
    const before = square();
    let outbox = edit({}, { title: 'My older words' }, before);
    outbox = edit(outbox, { teaser: 'Bring cash' }, before);
    const { send, overtaken } = resolveEdit(outbox.s1, square({ title: 'Their newer words' }));
    expect(send).toEqual({ teaser: 'Bring cash' });
    expect(overtaken).toEqual(['title']);
  });

  it('have nothing to send when the other phone wrote the same thing', () => {
    const outbox = edit({}, { line_a: 'Again soon.' }, square());
    expect(resolveEdit(outbox.s1, square({ line_a: 'Again soon.' }))).toEqual({ send: {}, overtaken: [] });
  });

  it('send a daub made offline, unless the other phone daubed first (then their day stands)', () => {
    const before = square();
    const daub: SquarePatch = { status: 'completed', completed_at: '2027-03-01' };
    const outbox = edit({}, daub, before);
    expect(resolveEdit(outbox.s1, before).send).toEqual(daub);
    const resolved = resolveEdit(outbox.s1, square({ status: 'completed', completed_at: '2027-02-27' }));
    expect(resolved).toEqual({ send: {}, overtaken: ['completed_at'] });
  });

  it('remember where a field started, however many times it is edited', () => {
    const before = square({ date_notes: 'first' });
    let outbox = edit({}, { date_notes: 'second' }, before);
    outbox = edit(outbox, { date_notes: 'third' }, square({ date_notes: 'second' }));
    expect(outbox.s1.base.date_notes).toBe('first');
    expect(resolveEdit(outbox.s1, before).send).toEqual({ date_notes: 'third' });
  });

  it('keep a lift made on purpose as a lift, even if the title is edited afterwards', () => {
    const before = square({ status: 'completed', completed_at: '2027-01-10' });
    let outbox = edit({}, { status: 'filled', completed_at: null }, before);
    outbox = addEdit(outbox, 's1', { title: '', status: 'empty' }, square(), { title: '' });
    outbox = addEdit(outbox, 's1', { title: 'Pho again', status: 'filled' }, blank(), { title: 'Pho again' });
    expect(outbox.s1.statusFollowsTitle).toBe(false);
    expect(resolveEdit(outbox.s1, before).send).toEqual({ status: 'filled', completed_at: null, title: 'Pho again' });
  });
});

describe('a status that only follows the words', () => {
  it('is worked out from the title at the time of sending', () => {
    const outbox = firstWords({}, 'Night swim', blank());
    expect(resolveEdit(outbox.s1, blank()).send).toEqual({ title: 'Night swim', status: 'filled' });
    // Taking the words away again.
    const cleared = addEdit({}, 's1', { title: '', status: 'empty' }, square(), { title: '' });
    expect(resolveEdit(cleared.s1, square()).send).toEqual({ title: '', status: 'empty' });
    // The free space keeps its place whatever the title.
    expect(resolveEdit(cleared.s1, square({ is_free: true })).send).toEqual({ title: '' });
  });

  it('follows the words that end up on the square, not the ones that lost', () => {
    // Both wrote in the same blank square; the other phone got there first.
    const outbox = firstWords({}, 'Mine', blank());
    expect(resolveEdit(outbox.s1, square({ title: 'Theirs' }))).toEqual({ send: {}, overtaken: ['title'] });
  });

  it('is put right if only the words arrived', () => {
    const outbox = firstWords({}, 'Night swim', blank());
    expect(resolveEdit(outbox.s1, blank({ title: 'Night swim' })).send).toEqual({ status: 'filled' });
  });
});

describe('a request that was never answered', () => {
  it('may have arrived: its value on the server is this phone\'s own, not the other person\'s', () => {
    // The first letter went out and stalled; the rest of the idea was typed behind it.
    let outbox = firstWords({}, 'N', blank());
    outbox = noteSending(outbox, 's1', { title: 'N', status: 'filled' });
    outbox = edit(outbox, { title: 'Night swim at the lake', teaser: 'Bring towels' }, square({ title: 'N' }));
    const { send, overtaken } = resolveEdit(outbox.s1, square({ title: 'N' }));
    expect(send).toEqual({ title: 'Night swim at the lake', teaser: 'Bring towels' });
    expect(overtaken).toEqual([]);
  });

  it('still gives way to words the other phone wrote', () => {
    let outbox = firstWords({}, 'N', blank());
    outbox = noteSending(outbox, 's1', { title: 'N', status: 'filled' });
    expect(resolveEdit(outbox.s1, square({ title: 'Museum late' })).overtaken).toEqual(['title']);
  });

  it('remembers only the last few values', () => {
    let outbox = edit({}, { title: 'x' }, square());
    for (let i = 0; i < 20; i++) outbox = noteSending(outbox, 's1', { title: `try ${i}` });
    expect(outbox.s1.tried.title).toHaveLength(8);
    expect(outbox.s1.tried.title).toContain('try 19');
  });
});

describe('crossing off', () => {
  it('forgets a field once it is saved, and the square once nothing is left', () => {
    let outbox = edit({}, { teaser: 'x', line_a: 'y' }, square());
    outbox = settleFields(outbox, 's1', { teaser: 'x' });
    expect(Object.keys(outbox.s1.patch)).toEqual(['line_a']);
    outbox = settleFields(outbox, 's1', { line_a: 'y' });
    expect(outbox).toEqual({});
  });

  it('keeps a field that was edited again while its save was on the way, from its new starting point', () => {
    let outbox = edit({}, { title: 'First' }, square());
    outbox = noteSending(outbox, 's1', { title: 'First' });
    outbox = edit(outbox, { title: 'Second' }, square({ title: 'First' }));
    outbox = settleFields(outbox, 's1', { title: 'First' });
    expect(outbox.s1).toEqual({ patch: { title: 'Second' }, base: { title: 'First' }, tried: {}, statusFollowsTitle: false });
  });

  it('lets go of refused or overtaken fields only', () => {
    const outbox = edit({}, { title: 'a', teaser: 'b' }, square());
    expect(Object.keys(dropFields(outbox, 's1', ['title']).s1.patch)).toEqual(['teaser']);
    expect(dropFields(outbox, 's1', ['title', 'teaser'])).toEqual({});
    expect(dropFields(outbox, 'other', ['title'])).toBe(outbox);
  });
});

describe('a new idea', () => {
  it('is whatever is written in a blank square, whichever field came first', () => {
    expect(edit({}, { teaser: 'Bring towels' }, blank()).s1.fresh).toBe(true);
    expect(edit({}, { is_surprise: true, author: 'b' }, blank()).s1.fresh).toBe(true);
    expect(firstWords({}, 'Night swim', blank()).s1.fresh).toBe(true);
    expect(edit({}, { title: 'Pho again' }, square()).s1.fresh).toBeUndefined();
    expect(edit({}, { title: 'Tonight' }, blank({ is_free: true })).s1.fresh).toBeUndefined();
    // Daubed without a title on last year's card: a title given now belongs to that date.
    expect(edit({}, { title: 'Pho run' }, square({ title: null, status: 'completed' })).s1.fresh).toBeUndefined();
  });

  it('stays one when the other phone fills the square between the hint and the title', () => {
    let outbox = edit({}, { teaser: 'Bring towels' }, blank());
    // "before" is what the store holds by now: their idea.
    outbox = addEdit(outbox, 's1', { title: 'Night swim', status: 'filled', author: 'b' }, square({ title: 'Tango lesson', author: 'a' }), {
      title: 'Night swim',
      author: 'b',
    });
    expect(standing(outbox.s1, square({ title: 'Tango lesson', author: 'a' }), 'b')).toBe('taken');
    expect(ideaOf(outbox.s1, blank())).toEqual({ teaser: 'Bring towels', title: 'Night swim', status: 'filled', author: 'b' });
  });

  it('is not one when an idea was cleared and written anew before the clear arrived', () => {
    let outbox = clear(square());
    outbox = firstWords(outbox, 'Museum late', blank());
    expect(outbox.s1.fresh).toBeUndefined();
    expect(resolveEdit(outbox.s1, square()).send).toMatchObject({ title: 'Museum late' });
  });

  it('may only go into a square that is still blank', () => {
    const { s1 } = ideaByB('Night swim');
    expect(standing(s1, blank(), 'b')).toBe('blank');
    // Somebody is only writing there: that is not an idea yet.
    expect(standing(s1, blank({ author: 'a' }), 'b')).toBe('blank');
    expect(standing(s1, square({ title: 'Tango lesson', author: 'a' }), 'b')).toBe('taken');
    expect(standing(s1, square({ title: 'Tango lesson', author: 'a', status: 'completed' }), 'b')).toBe('taken');
    // Foil over a hint, without a title: it covers something all the same.
    expect(standing(s1, blank({ teaser: 'Pack light', is_surprise: true, author: 'a' }), 'b')).toBe('taken');
    expect(standing(s1, blank({ teaser: 'Pack light', is_surprise: true, author: 'b' }), 'b')).toBe('blank');
  });

  it('knows itself when an earlier try arrived and only the answer was lost', () => {
    let outbox = ideaByB('Night swim');
    outbox = noteSending(outbox, 's1', ideaOf(outbox.s1, blank()));
    expect(standing(outbox.s1, square({ title: 'Night swim', author: 'b' }), 'b')).toBe('mine');
    // Reworded here since: the first wording is on the card.
    outbox = edit(outbox, { title: 'Night swim at the lake' }, square({ title: 'Night swim', author: 'b' }));
    const arrived = square({ title: 'Night swim', author: 'b' });
    expect(standing(outbox.s1, arrived, 'b')).toBe('mine');
    expect(resolveEdit(markArrived(outbox, 's1').s1, arrived)).toEqual({ send: { title: 'Night swim at the lake' }, overtaken: [] });
    // The same words from the other person are their idea.
    expect(standing(outbox.s1, square({ title: 'Night swim', author: 'a' }), 'b')).toBe('taken');
  });

  it('goes out in one piece, daubed or not', () => {
    const { s1 } = ideaByB('Night swim');
    expect(ideaOf(s1, blank())).toEqual({ title: 'Night swim', status: 'filled', author: 'b' });
    const daubed = edit({ s1 }, { status: 'completed', completed_at: '2027-02-14' }, square({ title: 'Night swim' }));
    expect(ideaOf(daubed.s1, blank())).toEqual({ title: 'Night swim', status: 'completed', completed_at: '2027-02-14', author: 'b' });
  });

  it('leaves a hint without a title in the blank square, and nothing when nothing is left', () => {
    let outbox = firstWords({}, 'N', blank());
    outbox = addEdit(outbox, 's1', { title: null, status: 'empty', teaser: 'Bring towels' }, square({ title: 'N' }), { title: null, teaser: 'Bring towels' });
    expect(ideaOf(outbox.s1, blank())).toEqual({ teaser: 'Bring towels' });
    outbox = edit(outbox, { teaser: null }, blank({ teaser: 'Bring towels' }));
    expect(ideaOf(outbox.s1, blank())).toEqual({});
    expect(hasWords(outbox.s1.patch)).toBe(false);
  });

  it('is an ordinary idea once it is on the card', () => {
    let outbox = ideaByB('Night swim');
    const sent = ideaOf(outbox.s1, blank());
    outbox = noteSending(outbox, 's1', sent);
    // Edited again while it was on its way.
    outbox = edit(outbox, { teaser: 'Bring towels' }, square({ title: 'Night swim' }));
    outbox = settleFields(outbox, 's1', sent);
    expect(outbox.s1.patch).toEqual({ teaser: 'Bring towels' });
    expect(outbox.s1.fresh).toBeUndefined();
    // A hint that was saved without a title leaves the square blank, and the idea still new.
    const hint = settleFields(edit(edit({}, { teaser: 'a' }, blank()), { description: 'b' }, blank()), 's1', { teaser: 'a' });
    expect(hint.s1.fresh).toBe(true);
  });

  it('moves whole to another blank square, and remembers that it did', () => {
    let outbox = ideaByB('Night swim');
    outbox = noteSending(outbox, 's1', { title: 'Night swim' });
    outbox = moveEntry(outbox, 's1', blank({ id: 's2', author: 'a' }), 'shared');
    expect(Object.keys(outbox)).toEqual(['s2']);
    expect(outbox.s2).toEqual({
      patch: { title: 'Night swim', status: 'filled', author: 'b' },
      base: { title: null, status: 'empty', author: 'a' },
      tried: {},
      statusFollowsTitle: true,
      fresh: true,
      moved: 'shared',
    });
    // On from there, if that one is taken too; the reason stays the first one.
    expect(moveEntry(outbox, 's2', blank({ id: 's3' }), 'waited').s3.moved).toBe('shared');
    expect(moveEntry(outbox, 'other', blank(), 'shared')).toBe(outbox);
    const waited = putIdea({}, blank({ id: 's4' }), { title: 'Late dumplings', status: 'completed' }, false, 'waited');
    expect(waited.s4).toMatchObject({ fresh: true, moved: 'waited', base: { title: null, status: 'empty' } });
  });
});

describe('an idea still being written', () => {
  it('is marked as such until its writer is done', () => {
    const outbox = markHeld(ideaByB('Night swim'), 's1', true);
    expect(outbox.s1.held).toBe(true);
    // More words do not finish it.
    expect(edit(outbox, { teaser: 'x' }, square()).s1.held).toBe(true);
    expect('held' in markHeld(outbox, 's1', false).s1).toBe(false);
    expect(markHeld(outbox, 's1', true)).toBe(outbox);
    expect(markHeld(outbox, 'other', true)).toBe(outbox);
  });
});

describe('clearing a square', () => {
  it('goes through while the idea is as it was', () => {
    const outbox = clear(square());
    expect(isClear(outbox.s1)).toBe(true);
    expect(resolveEdit(outbox.s1, square()).send).toMatchObject({ title: null, status: 'empty' });
  });

  it('leaves an idea alone that the other phone has changed or daubed since', () => {
    const outbox = clear(square({ teaser: 'Bring cash' }));
    expect(resolveEdit(outbox.s1, square({ title: 'Pho at home', teaser: 'Bring cash' }))).toEqual({ send: {}, overtaken: [], stays: true });
    expect(resolveEdit(outbox.s1, square({ teaser: 'Bring cash', status: 'completed', completed_at: '2027-02-14' }))).toEqual({
      send: {},
      overtaken: [],
      stays: true,
    });
  });

  it("can still take the title off last year's date", () => {
    const done = square({ status: 'completed', completed_at: '2026-05-01' });
    const outbox = edit({}, { title: null }, done);
    expect(resolveEdit(outbox.s1, done)).toEqual({ send: { title: null }, overtaken: [] });
  });
});

describe('a card that was kept in the meantime', () => {
  it('still takes the date: the refused words go into the notes', () => {
    const patch: SquarePatch = {
      title: 'Ice cream at midnight',
      teaser: 'Two spoons',
      status: 'completed',
      completed_at: '2026-12-31',
      line_a: 'The kitchen floor.',
      author: 'a',
    };
    expect(forKeptCard(patch, blank(), false)).toEqual({
      status: 'completed',
      completed_at: '2026-12-31',
      line_a: 'The kitchen floor.',
      author: 'a',
      date_notes: 'Ice cream at midnight\nTwo spoons',
    });
  });

  it('adds to the notes that are there, once, and only the words that are new', () => {
    const patch: SquarePatch = { title: 'Pho run', teaser: 'Bring cash', completed_at: '2026-12-30' };
    const rest = forKeptCard(patch, square({ status: 'completed', date_notes: 'So cold.' }), false);
    expect(rest).toEqual({ completed_at: '2026-12-30', date_notes: 'So cold.\nBring cash' });
    expect(forKeptCard(patch, square({ status: 'completed', date_notes: 'So cold.\nBring cash' }), false)).toEqual({ completed_at: '2026-12-30' });
  });

  it('has nothing to send when only the idea was edited', () => {
    expect(forKeptCard({ teaser: 'Bring cash' }, square(), false)).toBeNull();
    expect(forKeptCard({ title: 'Night swim', status: 'filled', author: 'b' }, blank(), true)).toBeNull();
    expect(wordsOf({ title: 'Night swim', tags: ['wet', 'free'], description: ' ' })).toBe('Night swim\nwet, free');
  });
});

describe('letting go', () => {
  it('takes everything waiting on a square off the list', () => {
    const outbox = ideaByB('Night swim');
    expect(dropEntry(outbox, 's1')).toEqual({});
    expect(dropEntry(outbox, 'other')).toBe(outbox);
  });
});

describe('storage', () => {
  it('reads back what it stored and ignores anything else', () => {
    const outbox = noteSending(edit({}, { teaser: 'x' }, square()), 's1', { teaser: 'x' });
    expect(parseOutbox(JSON.stringify(outbox))).toEqual(outbox);
    const writing = markHeld(moveEntry(ideaByB('Night swim'), 's1', blank(), 'shared'), 's1', true);
    expect(parseOutbox(JSON.stringify(writing))).toEqual(writing);
    expect(parseOutbox(null)).toEqual({});
    expect(parseOutbox('{')).toEqual({});
    expect(parseOutbox('[1,2]')).toEqual({});
    // The shape an earlier build wrote (a bare patch) is dropped rather than guessed at.
    expect(parseOutbox(JSON.stringify({ s1: { title: 'old shape' } }))).toEqual({});
    expect(parseOutbox(JSON.stringify({ s1: { patch: {}, base: {} } }))).toEqual({});
  });
});
