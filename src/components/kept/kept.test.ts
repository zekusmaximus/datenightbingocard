import { describe, expect, it } from 'vitest';
import type { Board, Square } from '@/types';
import {
  broughtTo,
  dayForMonth,
  describeKeptSquare,
  happenedText,
  isPastOrToday,
  landingSquare,
  monthChoices,
  monthIndexOf,
  nextCard,
  nextYearLine,
  startingDay,
  textToSave,
} from './kept';

const square = (boardId: string, position: number, extra: Partial<Square> = {}): Square => ({
  id: `${boardId}-${position}`,
  board_id: boardId,
  position,
  title: null,
  teaser: null,
  description: null,
  tags: [],
  status: 'empty',
  completed_at: null,
  date_notes: null,
  vibe_rating: null,
  updated_at: '2026-12-23T00:00:00Z',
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

describe('how a kept date is said', () => {
  it('says only the month and year on a 2026 card', () => {
    expect(happenedText({ year: 2026 }, '2026-03-21')).toBe('March 2026');
    // A date from the 2026 card that was done a little late keeps its own year.
    expect(happenedText({ year: 2026 }, '2027-01-02')).toBe('January 2027');
  });

  it('says the whole day from 2027 on', () => {
    expect(happenedText({ year: 2027 }, '2027-03-14')).toBe('Sunday, March 14, 2027');
  });

  it('says nothing without a day', () => {
    expect(happenedText({ year: 2026 }, null)).toBe('');
    expect(happenedText({ year: 2026 }, 'soon')).toBe('');
  });

  it('describes a square for a screen reader without counting anything', () => {
    expect(describeKeptSquare({ year: 2026 }, { title: 'Fondue at home', status: 'completed', completed_at: '2026-01-01', is_free: false })).toBe(
      'Fondue at home. Daubed in January 2026.',
    );
    expect(describeKeptSquare({ year: 2027 }, { title: 'Museum late', status: 'completed', completed_at: '2027-03-14', is_free: false })).toBe(
      'Museum late. Daubed on Sunday, March 14, 2027.',
    );
    expect(describeKeptSquare({ year: 2026 }, { title: 'Mini golf', status: 'completed', completed_at: null, is_free: false })).toBe('Mini golf. Daubed.');
    expect(describeKeptSquare({ year: 2026 }, { title: ' Mini golf ', status: 'filled', completed_at: null, is_free: false })).toBe('Mini golf.');
    expect(describeKeptSquare({ year: 2026 }, { title: '  ', status: 'empty', completed_at: null, is_free: false })).toBe('Blank square. Add an idea.');
    expect(describeKeptSquare({ year: 2027 }, { title: null, status: 'completed', completed_at: '2026-12-31', is_free: true })).toBe(
      'Free space. Daubed on Thursday, December 31, 2026.',
    );
  });
});

describe('roughly when', () => {
  it('stands the 15th in for a month that is over', () => {
    expect(dayForMonth(2026, 2, '2027-02-01')).toBe('2026-03-15');
    expect(dayForMonth(2026, 11, '2027-02-01')).toBe('2026-12-15');
  });

  it('never picks a day that has not come', () => {
    // The month has begun but its 15th is still ahead: today.
    expect(dayForMonth(2026, 11, '2026-12-10')).toBe('2026-12-10');
    expect(dayForMonth(2026, 11, '2026-12-15')).toBe('2026-12-15');
    // The month has not begun at all.
    expect(dayForMonth(2027, 3, '2027-03-31')).toBeNull();
    expect(dayForMonth(2027, 2, '2027-03-01')).toBe('2027-03-01');
  });

  it('offers twelve months, the ones ahead without a day', () => {
    const all = monthChoices(2026, '2027-01-05');
    expect(all).toHaveLength(12);
    expect(all.map((m) => m.label).join(' ')).toBe('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec');
    expect(all[0].name).toBe('January');
    expect(all.every((m) => m.day !== null)).toBe(true);

    const midYear = monthChoices(2027, '2027-03-20');
    expect(midYear.filter((m) => m.day !== null).map((m) => m.label)).toEqual(['Jan', 'Feb', 'Mar']);
    expect(midYear[2].day).toBe('2027-03-15');
  });

  it('knows which month a day belongs to on this card', () => {
    expect(monthIndexOf('2026-03-21', 2026)).toBe(2);
    expect(monthIndexOf('2027-03-21', 2026)).toBeNull();
    expect(monthIndexOf(null, 2026)).toBeNull();
    expect(monthIndexOf('', 2026)).toBeNull();
  });

  it('accepts only real days up to today', () => {
    expect(isPastOrToday('2026-12-23', '2026-12-23')).toBe(true);
    expect(isPastOrToday('2026-03-15', '2026-12-23')).toBe(true);
    expect(isPastOrToday('2026-12-24', '2026-12-23')).toBe(false);
    expect(isPastOrToday('2026-02-31', '2026-12-23')).toBe(false);
    expect(isPastOrToday('', '2026-12-23')).toBe(false);
    expect(isPastOrToday(null, '2026-12-23')).toBe(false);
  });

  it('starts on today while the card’s year is running, and on nothing afterwards', () => {
    expect(startingDay(2026, '2026-12-28')).toBe('2026-12-28');
    expect(startingDay(2026, '2027-01-03')).toBeNull();
  });
});

describe('the line above "Make the card"', () => {
  it('is only said while it is true', () => {
    expect(nextYearLine(2026, new Date(2026, 11, 31, 23, 59, 59))).toBeNull();
    expect(nextYearLine(2026, new Date(2027, 0, 1, 0, 0, 0))).toBe('It’s 2027.');
    expect(nextYearLine(2026, new Date(2027, 6, 4))).toBe('It’s 2027.');
    expect(nextYearLine(2026, new Date(2028, 0, 1))).toBeNull();
  });
});

describe('what a phone may know of the next card', () => {
  const fresh = { next_started_at: null, next_started_by: null };
  const gift = { next_started_at: '2026-12-26T19:00:00Z', next_started_by: 'b' as const };
  const together = { next_started_at: '2026-12-26T19:00:00Z', next_started_by: null };
  const newer = { id: 'b27' } as Board;

  it('is nothing to tell while nobody has started it', () => {
    expect(nextCard(fresh, null, 'a')).toBe('none');
    expect(nextCard(fresh, null, null)).toBe('none');
  });

  it('is that it is here, once it is', () => {
    expect(nextCard(fresh, newer, 'a')).toBe('here');
    expect(nextCard(gift, newer, null)).toBe('here');
  });

  it('is that a surprise is being prepared only for the one who prepares it', () => {
    expect(nextCard(gift, null, 'b')).toBe('elsewhere');
    expect(nextCard(gift, null, 'a')).toBe('hushed');
    expect(nextCard(gift, null, null)).toBe('hushed');
    expect(nextCard(together, null, 'b')).toBe('hushed');
    expect(nextCard(together, null, null)).toBe('hushed');
  });
});

describe('bringing an idea forward', () => {
  const squares: Square[] = [
    square('b26', 0, { title: 'Mini golf', status: 'filled' }),
    square('b26', 1, { title: 'Pho run', status: 'filled' }),
    square('b27', 4, { title: 'Stargazing', status: 'filled' }),
    square('b27', 9),
    square('b27', 3),
    square('b27', 12, { is_free: true, status: 'filled', title: 'Free space' }),
    square('b27', 6, { title: 'Pho run', status: 'filled', carried_from: 'b26-1' }),
  ];

  it('finds where an idea went', () => {
    expect(broughtTo(squares, 'b27', 'b26-1')?.id).toBe('b27-6');
    expect(broughtTo(squares, 'b27', 'b26-0')).toBeNull();
    // A square on some other card that points at it does not count.
    expect(broughtTo(squares, 'b28', 'b26-1')).toBeNull();
  });

  it('lands on the first blank square, never the free space', () => {
    expect(landingSquare(squares, 'b27')?.id).toBe('b27-3');
    const full = squares.filter((s) => s.status !== 'empty');
    expect(landingSquare(full, 'b27')).toBeNull();
  });
});

describe('a field that saves itself', () => {
  it('keeps a trailing space until the field is left', () => {
    expect(textToSave('We burned the first pot ', false)).toBe('We burned the first pot ');
    expect(textToSave('  We burned the first pot \n', true)).toBe('We burned the first pot');
  });

  it('sends nothing for only spaces', () => {
    expect(textToSave('   ', false)).toBe('');
    expect(textToSave(' \n ', true)).toBe('');
    expect(textToSave('', true)).toBe('');
  });
});
