import { describe, expect, it } from 'vitest';
import { bookFileName, cardLink, clockTime, giftWords, keeperLink, keepersOf, FREE_ASIDE, FREE_TITLE } from './keepers';
import { board, photo, square } from './testCards';

describe('keepersOf', () => {
  it('lists only dates that happened, oldest first, undated last', () => {
    const squares = [
      square(0),
      square(1, { status: 'completed', completed_at: '2027-03-02' }),
      square(2, { status: 'completed', completed_at: null }),
      square(3, { status: 'completed', completed_at: '2027-01-09' }),
      square(4, { status: 'empty', title: null }),
      square(5, { board_id: 'other', status: 'completed', completed_at: '2027-01-01' }),
    ];
    const keepers = keepersOf(board(), squares, [], 'a');
    expect(keepers.map((k) => k.id)).toEqual(['s3', 's1', 's2']);
    expect(keepers[0].when).toBe('Saturday, January 9, 2027');
    expect(keepers[2].when).toBe('');
  });

  it('says only the month and year on a 2026 card', () => {
    const [keeper] = keepersOf(board({ year: 2026 }), [square(7, { status: 'completed', completed_at: '2026-02-14' })], [], 'a');
    expect(keeper.when).toBe('February 2026');
  });

  it('carries the memory: rating, the lines that were written with their names, notes, photos in order', () => {
    const squares = [
      square(1, {
        status: 'completed',
        completed_at: '2027-02-14',
        vibe_rating: 4,
        line_a: '  The oysters.  ',
        line_b: '   ',
        date_notes: ' We stayed until they closed.\n',
      }),
    ];
    const photos = [photo('p2', 's1', '2027-02-15T10:00:00Z'), photo('p1', 's1', '2027-02-14T22:00:00Z'), photo('p3', 's9', '2027-01-01T00:00:00Z')];
    const [keeper] = keepersOf(board(), squares, photos, 'a');
    expect(keeper.rating).toBe(4);
    expect(keeper.lines).toEqual([{ who: 'a', name: 'Ashley', text: 'The oysters.' }]);
    expect(keeper.notes).toBe('We stayed until they closed.');
    expect(keeper.photos.map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('ignores a rating that is not 1 to 5', () => {
    const squares = [
      square(1, { status: 'completed', completed_at: '2027-01-01', vibe_rating: 0 }),
      square(2, { status: 'completed', completed_at: '2027-01-02', vibe_rating: 9 }),
    ];
    expect(keepersOf(board(), squares, [], 'a').map((k) => k.rating)).toEqual([null, null]);
  });

  it('gives the free space its own words', () => {
    const [keeper] = keepersOf(board(), [square(12, { is_free: true, title: null, status: 'completed', completed_at: '2026-12-31' })], [], 'a');
    expect(keeper.title).toBe(FREE_TITLE);
    expect(keeper.aside).toBe(FREE_ASIDE);
  });

  it('names a date with no title, and keeps a sealed title from the other phone', () => {
    const squares = [
      square(1, { status: 'completed', completed_at: '2027-01-01', title: '  ' }),
      square(2, { status: 'completed', completed_at: '2027-01-02', title: 'Hot air balloon', teaser: 'Bring a sweater', is_surprise: true, author: 'b' }),
    ];
    expect(keepersOf(board(), squares, [], 'a').map((k) => k.title)).toEqual(['A date', 'Bring a sweater']);
    expect(keepersOf(board(), squares, [], 'b')[1].title).toBe('Hot air balloon');
    expect(keepersOf(board(), squares, [], null)[1].title).toBe('Bring a sweater');
  });
});

describe('clockTime', () => {
  it('reads like a clock on the wall', () => {
    expect(clockTime(new Date(2026, 11, 31, 23, 42))).toBe('11:42 pm');
    expect(clockTime(new Date(2027, 0, 1, 0, 5))).toBe('12:05 am');
    expect(clockTime(new Date(2027, 0, 1, 12, 0))).toBe('12:00 pm');
    expect(clockTime(new Date(2027, 0, 1, 9, 7))).toBe('9:07 am');
  });
});

describe('giftWords', () => {
  const given = new Date(2026, 11, 31, 21, 0).toISOString();

  it('says nothing for a card nobody gave, or one still being prepared', () => {
    expect(giftWords(board({ released_at: given, given_by: null }))).toBeNull();
    expect(giftWords(board({ released_at: null, given_by: 'b' }))).toBeNull();
  });

  it('says who gave it and on which local day', () => {
    const words = giftWords(board({ released_at: given, given_by: 'b' }));
    expect(words?.given).toBe('Given by Jeff on Thursday, December 31, 2026.');
    expect(words?.opened).toBeNull();
    expect(words?.dedication).toBeNull();
    expect(words?.giver).toBe('Jeff');
  });

  it('adds the time it was opened, and the day too when that was another day', () => {
    const sameNight = giftWords(board({ released_at: given, given_by: 'b', opened_at: new Date(2026, 11, 31, 23, 42).toISOString() }));
    expect(sameNight?.opened).toBe('Opened at 11:42 pm.');
    const later = giftWords(board({ released_at: given, given_by: 'b', opened_at: new Date(2027, 0, 1, 0, 3).toISOString() }));
    expect(later?.opened).toBe('Opened on Friday, January 1, 2027 at 12:03 am.');
  });

  it('carries the dedication without its spaces, and none when it is blank', () => {
    expect(giftWords(board({ released_at: given, given_by: 'b', dedication: '  For us.  ' }))?.dedication).toBe('For us.');
    expect(giftWords(board({ released_at: given, given_by: 'b', dedication: '   ' }))?.dedication).toBeNull();
  });
});

describe('links', () => {
  it('opens a square on the card that is on screen, or on the kept card', () => {
    expect(keeperLink({ id: 'b27', year: 2027 }, 'b27', 's1')).toBe('/?sq=s1');
    expect(keeperLink({ id: 'b26', year: 2026 }, 'b27', 's1')).toBe('/kept/b26?sq=s1');
    expect(keeperLink({ id: 'b26', year: 2026 }, 'b26', 's1')).toBe('/kept/b26?sq=s1');
    expect(keeperLink({ id: 'b27', year: 2027 }, 'b28', 's1')).toBe('/kept/b27?sq=s1');
  });

  it('goes back to the card whose keepers are showing', () => {
    expect(cardLink({ id: 'b27' }, 'b27')).toBe('/');
    expect(cardLink({ id: 'b26' }, 'b27')).toBe('/kept/b26');
  });
});

describe('bookFileName', () => {
  it('is the card title and "-memory-book.pdf"', () => {
    expect(bookFileName({ board_title: "Ashley & Jeff's Date Bingo 2026" })).toBe("Ashley & Jeff's Date Bingo 2026-memory-book.pdf");
  });

  it('leaves out what a file name cannot hold', () => {
    expect(bookFileName({ board_title: 'Us: 2027 / "the good one"?' })).toBe('Us 2027 the good one-memory-book.pdf');
    expect(bookFileName({ board_title: '  ' })).toBe('Date bingo-memory-book.pdf');
  });
});
