import { describe, expect, it } from 'vitest';
import { asideNotice, parseAsides, putAside, quoteOf, takeAside, type Aside } from './aside';

const facts = { otherName: 'Ashley', year: 2027, sealed: false };
const aside = (extra: Partial<Aside> = {}): Aside => ({
  id: 'x',
  kind: 'gave-way',
  boardId: 'b27',
  squareId: 's1',
  patch: { title: 'Pho run' },
  ...extra,
});

describe('words put aside', () => {
  it('are read back as they were stored, and nothing else is', () => {
    const list = [aside(), aside({ id: 'y', kind: 'homeless' })];
    expect(parseAsides(JSON.stringify(list))).toEqual(list);
    expect(parseAsides(null)).toEqual([]);
    expect(parseAsides('{')).toEqual([]);
    expect(parseAsides('{"a":1}')).toEqual([]);
    expect(parseAsides(JSON.stringify([{ id: 'x' }, aside({ kind: 'other' as never })]))).toEqual([]);
  });

  it('are kept together per square, except new ideas, which each stand alone', () => {
    let list = putAside([], aside(), 'one');
    list = putAside(list, aside({ patch: { teaser: 'Bring cash' } }), 'two');
    expect(list).toEqual([aside({ id: 'one', patch: { title: 'Pho run', teaser: 'Bring cash' } })]);
    list = putAside(list, aside({ kind: 'homeless' }), 'three');
    list = putAside(list, aside({ kind: 'homeless', patch: { title: 'Night swim' } }), 'four');
    expect(list.map((a) => a.id)).toEqual(['one', 'three', 'four']);
    expect(takeAside(list, 'three').map((a) => a.id)).toEqual(['one', 'four']);
  });
});

describe('quoteOf', () => {
  it('puts the words on one line, the title first', () => {
    expect(quoteOf({ teaser: 'Bring towels', title: 'Night swim' })).toBe('Night swim. Bring towels');
    expect(quoteOf({ title: 'Really?', description: 'Yes.\nThe lake.' })).toBe('Really? Yes. The lake.');
    expect(quoteOf({ line_b: 'Cold.' })).toBe('Cold.');
    expect(quoteOf({ title: null })).toBe('');
  });

  it('cuts a long text to a line or two', () => {
    const quote = quoteOf({ description: 'word '.repeat(60) });
    expect(quote.length).toBeLessThanOrEqual(90);
    expect(quote.endsWith('…')).toBe(true);
  });

  it('shows of a long text what was changed in it', () => {
    const plan = 'Wait for a clear night with no moon. Bring the big thermos and the star app. Phones away after ten minutes.';
    expect(quoteOf({ description: `${plan} Bring gloves.` }, { title: 'Stargazing', description: plan })).toBe('…Bring gloves.');
    expect(quoteOf({ description: plan.replace('big thermos', 'small thermos') }, { description: plan })).toBe('…small thermos and the star app. Phones away after ten minutes.');
    // Cut short, or all new: from the beginning.
    expect(quoteOf({ description: plan }, { description: `${plan} Bring gloves.` })).toMatch(/^Wait for a clear night.*…$/);
    expect(quoteOf({ description: plan }, { description: null })).toMatch(/^Wait for a clear night.*…$/);
    // Short enough to be read whole.
    expect(quoteOf({ title: 'Pho run on Grand' }, { title: 'Pho run' })).toBe('Pho run on Grand');
  });
});

describe('asideNotice', () => {
  const about = { title: 'Cook something new' };

  it('offers the person their own words back', () => {
    expect(asideNotice(aside({ about }), facts)).toEqual({
      message: "You both changed “Cook something new”. Ashley’s words are on the card.",
      description: 'Yours: “Pho run”',
      act: 'Use mine',
      end: 'Keep theirs',
    });
    expect(asideNotice(aside({ about }), { ...facts, otherName: '' }).message).toBe(
      "You both changed “Cook something new”. The other phone’s words are on the card.",
    );
    expect(asideNotice(aside(), facts).message).toBe("You both changed the same square. Ashley’s words are on the card.");
  });

  it('never offers to write over a surprise, or to put nothing back', () => {
    const sealed = asideNotice(aside({ about }), { ...facts, sealed: true });
    expect(sealed.act).toBeUndefined();
    expect(sealed.message).toBe('Ashley has since sealed that square.');
    expect(asideNotice(aside({ about, patch: { teaser: null } }), facts).act).toBeUndefined();
  });

  it('says where an idea without a square will go', () => {
    const notice = asideNotice(aside({ kind: 'homeless', patch: { title: 'Night swim' } }), facts);
    expect(notice.message).toBe('The card is full, so “Night swim” has no square yet.');
    expect(notice.act).toBeUndefined();
  });

  it('stands in the way only for a question', () => {
    expect(asideNotice(aside({ kind: 'homeless', patch: { title: 'Night swim' } }), facts).passing).toBe(true);
    expect(asideNotice(aside(), facts).passing).toBeUndefined();
  });

  it('hands back words a kept card no longer takes', () => {
    expect(asideNotice(aside({ kind: 'refused', patch: { teaser: 'Two spoons' } }), { ...facts, year: 2026 })).toEqual({
      message: 'The 2026 card is kept now and takes no new ideas. You wrote: “Two spoons”',
      act: 'Copy it',
      end: 'Let it go',
    });
  });
});
