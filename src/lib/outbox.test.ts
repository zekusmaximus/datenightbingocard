import { describe, expect, it } from 'vitest';
import { addEdit, dropFields, noteSending, parseOutbox, resolveEdit, settleFields, type Outbox } from './outbox';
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

describe('storage', () => {
  it('reads back what it stored and ignores anything else', () => {
    const outbox = noteSending(edit({}, { teaser: 'x' }, square()), 's1', { teaser: 'x' });
    expect(parseOutbox(JSON.stringify(outbox))).toEqual(outbox);
    expect(parseOutbox(null)).toEqual({});
    expect(parseOutbox('{')).toEqual({});
    expect(parseOutbox('[1,2]')).toEqual({});
    // The shape an earlier build wrote (a bare patch) is dropped rather than guessed at.
    expect(parseOutbox(JSON.stringify({ s1: { title: 'old shape' } }))).toEqual({});
    expect(parseOutbox(JSON.stringify({ s1: { patch: {}, base: {} } }))).toEqual({});
  });
});
