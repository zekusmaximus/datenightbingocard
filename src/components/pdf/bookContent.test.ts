import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import { describe, expect, it } from 'vitest';
import { board, photo, square } from '@/components/keepers/testCards';
import type { Square } from '@/types';
import { bookContent, bookPhotoPaths, fitInside, printable } from './bookContent';

function card(over: Record<number, Partial<Square>> = {}): Square[] {
  return Array.from({ length: 25 }, (_, position) => square(position, over[position]));
}

const files = fileURLToPath(new URL('../../../node_modules/@fontsource/', import.meta.url));

/** Characters present in a family's style across the three files the book registers. */
function heldBy(family: string, style: string): Set<number> {
  const held = new Set<number>();
  for (const subset of ['latin', 'latin-ext', 'vietnamese']) {
    const font = fontkit.create(readFileSync(`${files}${family}/files/${family}-${subset}-${style}.woff`)) as { characterSet: number[] };
    for (const code of font.characterSet) held.add(code);
  }
  return held;
}

describe('the fonts and the text agree', () => {
  it('never lets a character through that one of the fonts lacks', () => {
    const styles = [
      ['cormorant-garamond', '500-normal'],
      ['cormorant-garamond', '500-italic'],
      ['cormorant-garamond', '700-normal'],
      ['nunito', '400-normal'],
      ['nunito', '400-italic'],
      ['nunito', '600-normal'],
    ].map(([family, style]) => heldBy(family, style));
    // Everything a phone keyboard could produce in the lower planes, one by one.
    for (let code = 0x20; code < 0xffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      for (const sign of printable(`x${String.fromCodePoint(code)}x`)) {
        const out = sign.codePointAt(0) ?? 0;
        if (!styles.every((held) => held.has(out))) throw new Error(`U+${code.toString(16)} prints as U+${out.toString(16)}, which a font lacks`);
      }
    }
  });
});

describe('printable', () => {
  it('keeps names and places from further away', () => {
    expect(printable('Caf\u00E9 Zo\u00EB in \u0141\u00F3d\u017A, then ph\u1EDF')).toBe('Caf\u00E9 Zo\u00EB in \u0141\u00F3d\u017A, then ph\u1EDF');
    // Typed as a letter and a loose accent, as some keyboards do.
    expect(printable('Cafe\u0301')).toBe('Caf\u00E9');
  });

  it('finds something to print for signs the fonts lack, and leaves out what it cannot', () => {
    expect(printable('Museum \u2192 noodles')).toBe('Museum \u2013 noodles');
    expect(printable('Museum \u279C noodles')).toBe('Museum \u2013 noodles');
    expect(printable('\u6771\u4EAC night')).toBe('night');
    expect(printable('\u6771\u4EAC')).toBe('');
  });

  it('leaves out emoji and closes the gap', () => {
    expect(printable('Sushi night \u{1F363} downtown')).toBe('Sushi night downtown');
    expect(printable('Hearts \u2764\uFE0F and flags \u{1F1EB}\u{1F1F7}')).toBe('Hearts and flags');
    expect(printable('\u{1F469}\u200D\u{1F373} Cook together')).toBe('Cook together');
  });

  it('keeps accents, quotes, dashes and line breaks', () => {
    expect(printable('Caf\u00E9 \u201CLe Midi\u201D \u2013 d\u00E9j\u00E0 vu\u2026')).toBe('Caf\u00E9 \u201CLe Midi\u201D \u2013 d\u00E9j\u00E0 vu\u2026');
    expect(printable('  one \n  two  ')).toBe('one\ntwo');
    expect(printable(null)).toBe('');
  });
});

describe('bookContent', () => {
  it('has a cover: title, names, year, and a file name', () => {
    const content = bookContent(board({ board_title: 'Our 2027 \u{1F389}' }), card(), [], 'a');
    expect(content.title).toBe('Our 2027');
    expect(content.names).toBe('Ashley & Jeff');
    expect(content.year).toBe(2027);
    expect(content.fileName).toBe('Our 2027 \u{1F389}-memory-book.pdf');
  });

  it('prints the card as 25 squares in order, marking the ones that happened', () => {
    const squares = card({
      3: { status: 'completed', completed_at: '2027-02-01' },
      8: { status: 'empty', title: null },
      12: { is_free: true, title: null, status: 'completed', completed_at: '2026-12-31' },
    });
    const { cells } = bookContent(board(), [...squares].reverse(), [], 'a');
    expect(cells).toHaveLength(25);
    expect(cells.map((c) => c.position)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(cells.filter((c) => c.happened).map((c) => c.position)).toEqual([3, 12]);
    expect(cells[3].title).toBe('Idea 3');
    expect(cells[8].title).toBe('');
    expect(cells[12]).toMatchObject({ title: 'Free space', isFree: true, happened: true });
  });

  it('never prints the words of a square that is still sealed, for either person', () => {
    const squares = card({
      5: { is_surprise: true, author: 'b', title: 'Hot air balloon', teaser: 'Bring a sweater' },
      6: { is_surprise: true, author: 'b', title: 'Opera', revealed_at: '2027-03-01T00:00:00Z' },
      7: { is_surprise: true, author: 'b', title: 'Secret picnic', teaser: 'Outdoors', status: 'completed', completed_at: '2027-04-01' },
    });
    for (const persona of ['a', 'b', null] as const) {
      const content = bookContent(board(), squares, [], persona);
      expect(content.cells[5].title).toBe('');
      expect(content.cells[6].title).toBe('Opera');
      expect(content.cells[7].title).toBe('');
      expect(content.entries[0]).toMatchObject({ title: 'A sealed square', teaser: 'Outdoors' });
      expect(JSON.stringify(content)).not.toContain('Hot air balloon');
      expect(JSON.stringify(content)).not.toContain('Secret picnic');
    }
  });

  it('has one entry per kept date, oldest first, with its memory', () => {
    const squares = card({
      2: { status: 'completed', completed_at: '2027-05-01', teaser: 'Somewhere new \u{1F30D}' },
      9: {
        status: 'completed',
        completed_at: '2027-02-14',
        vibe_rating: 5,
        line_a: 'The oysters.',
        line_b: 'You, laughing \u{1F602}',
        date_notes: 'Rained all day.\n\nDid not matter.',
      },
    });
    const photos = [photo('p2', 's9', '2027-02-15T00:00:00Z'), photo('p1', 's9', '2027-02-14T00:00:00Z', { width: null, height: null })];
    const { entries } = bookContent(board(), squares, photos, 'a');
    expect(entries.map((e) => e.id)).toEqual(['s9', 's2']);
    expect(entries[0]).toMatchObject({
      title: 'Idea 9',
      when: 'Sunday, February 14, 2027',
      rating: 5,
      notes: 'Rained all day.\n\nDid not matter.',
      teaser: '',
    });
    expect(entries[0].lines).toEqual([
      { who: 'a', name: 'Ashley', text: 'The oysters.' },
      { who: 'b', name: 'Jeff', text: 'You, laughing' },
    ]);
    expect(entries[0].photos).toEqual([
      { path: 'b27/p1.jpg', width: null, height: null },
      { path: 'b27/p2.jpg', width: 1600, height: 1200 },
    ]);
    expect(entries[1].teaser).toBe('Somewhere new');
    expect(entries[1].photos).toEqual([]);
  });

  it('drops a line that was only an emoji', () => {
    const squares = card({ 1: { status: 'completed', completed_at: '2027-01-05', line_a: '\u{1F60D}', line_b: 'Yes.' } });
    expect(bookContent(board(), squares, [], 'a').entries[0].lines.map((l) => l.who)).toEqual(['b']);
  });

  it('uses month and year only for a 2026 card', () => {
    const squares = card({ 1: { status: 'completed', completed_at: '2026-06-20' } });
    expect(bookContent(board({ year: 2026 }), squares, [], 'a').entries[0].when).toBe('June 2026');
  });

  it('has a back page only when there is a dedication', () => {
    const released = new Date(2026, 11, 31, 21, 0).toISOString();
    expect(bookContent(board(), card(), [], 'a').dedication).toBeNull();
    expect(bookContent(board({ released_at: released, given_by: 'b' }), card(), [], 'a').dedication).toBeNull();
    expect(bookContent(board({ released_at: released, given_by: 'b', dedication: 'For us.' }), card(), [], 'a').dedication).toEqual({
      text: 'For us.',
      giver: 'Jeff',
      given: 'Given by Jeff on Thursday, December 31, 2026.',
    });
  });
});

describe('bookPhotoPaths', () => {
  it('lists each stored photo once, in page order', () => {
    const squares = card({
      1: { status: 'completed', completed_at: '2027-03-01' },
      2: { status: 'completed', completed_at: '2027-01-01' },
    });
    const photos = [photo('a', 's1', '2027-03-01T00:00:00Z'), photo('b', 's2', '2027-01-01T00:00:00Z'), photo('c', 's3', '2027-01-01T00:00:00Z')];
    expect(bookPhotoPaths(bookContent(board(), squares, photos, 'a'))).toEqual(['b27/b.jpg', 'b27/a.jpg']);
  });
});

describe('fitInside', () => {
  it('scales to the tighter side and never stretches the shape', () => {
    expect(fitInside(1600, 1200, 400, 400)).toEqual({ width: 400, height: 300 });
    expect(fitInside(1200, 1600, 400, 400)).toEqual({ width: 300, height: 400 });
    expect(fitInside(100, 100, 400, 300)).toEqual({ width: 300, height: 300 });
  });

  it('falls back to the box when the size is not known', () => {
    expect(fitInside(0, 0, 400, 300)).toEqual({ width: 400, height: 300 });
  });
});
