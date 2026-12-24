import { describe, expect, it } from 'vitest';
import type { Board, Photo, Prize, Square } from '@/types';
import { backLineOf, buildScript, cameTrueLine, cardAsGiven, castOf, envelopeLineOf, type ShowInput } from './beats';

function board(extra: Partial<Board> = {}): Board {
  return {
    id: 'b27',
    couple_code: 'aaaa-bbbb-cccc-dddd',
    board_title: '2027 Date Bingo',
    year: 2027,
    person_a: 'Ashley',
    person_b: 'Jeff',
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
    previous_board_id: 'b26',
    created_by: null,
    released_at: '2026-12-31T23:00:00Z',
    given_by: 'b',
    dedication: 'More of these, with you. Happy New Year.',
    opened_at: null,
    archived_at: null,
    next_started_at: null,
    next_started_by: null,
    up_next_square_id: null,
    up_next_at: null,
    ...extra,
  };
}

const lastYear = board({ id: 'b26', year: 2026, board_title: '2026 Date Bingo', previous_board_id: null, given_by: null, dedication: null });

function square(position: number, extra: Partial<Square> = {}): Square {
  return {
    id: `s${position}`,
    board_id: 'b26',
    position,
    title: `Idea ${position}`,
    teaser: null,
    description: null,
    tags: [],
    status: 'filled',
    completed_at: null,
    date_notes: null,
    vibe_rating: null,
    updated_at: '2026-01-01T00:00:00Z',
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
  };
}

function photo(squareId: string, name: string, uploadedAt: string, extra: Partial<Photo> = {}): Photo {
  return {
    id: name,
    board_id: 'b26',
    square_id: squareId,
    storage_path: `b26/${squareId}/${name}`,
    thumb_path: null,
    mime: 'image/jpeg',
    bytes: 1000,
    width: 1600,
    height: 1200,
    uploaded_at: uploadedAt,
    uploaded_by: null,
    ...extra,
  };
}

function prize(extra: Partial<Prize> = {}): Prize {
  return {
    board_id: 'b27',
    rung: 'first',
    giver: 'b',
    text: 'Breakfast in bed, my treat.',
    sealed_at: '2026-12-30T10:00:00Z',
    opened_at: null,
    done_on: null,
    updated_at: '2026-12-30T10:00:00Z',
    ...extra,
  };
}

/** The real 2026 card in miniature: 25 ideas, four dates done, three photos on two of them. */
function card2026(): Square[] {
  const done: Record<number, Partial<Square>> = {
    20: {
      title: 'Fondue at home',
      completed_at: '2026-01-01',
      date_notes: 'We burned the first pot and started over. Ate it on the floor by the tree at midnight. Best start to a year.',
    },
    10: { title: 'Botanical gardens', completed_at: '2026-03-21', date_notes: 'Too early for most of the blooms, but the greenhouse was warm.' },
    1: { title: 'Pottery wheel class', completed_at: '2026-08-30', date_notes: 'Your bowl is the good one.' },
    14: { title: 'Dance lesson', completed_at: '2026-08-30' },
  };
  return Array.from({ length: 25 }, (_, p) => square(p, done[p] ? { status: 'completed', ...done[p] } : {}));
}

const photos2026 = [
  photo('s20', 'fondue', '2026-01-02T10:00:00Z'),
  photo('s10', 'garden-late', '2026-03-22T12:00:00Z'),
  photo('s10', 'garden-early', '2026-03-22T10:00:00Z', { width: null, height: null }),
];

const evening = new Date(2026, 11, 31, 21);
const morning = new Date(2027, 0, 1, 10, 30);

function input(extra: Partial<ShowInput> = {}): ShowInput {
  return { board: board(), previous: lastYear, previousSquares: card2026(), photos: photos2026, prizes: [prize()], at: evening, ...extra };
}

const kinds = (extra: Partial<ShowInput> = {}) => buildScript(input(extra)).beats.map((b) => b.kind);

describe('who the show speaks to', () => {
  it('speaks to the person a gift was made for, and names who made it', () => {
    expect(castOf(board())).toEqual({ recipient: 'Ashley', giver: 'Jeff' });
    expect(castOf(board({ given_by: 'a' }))).toEqual({ recipient: 'Jeff', giver: 'Ashley' });
  });

  it('speaks to both when they made the card together', () => {
    expect(castOf(board({ given_by: null }))).toEqual({ recipient: 'Ashley & Jeff', giver: null });
  });

  it('takes every name from the card', () => {
    const script = buildScript(input({ board: board({ person_a: 'Rosalind', person_b: 'Kit' }) }));
    expect(script.lines.cover).toEqual(['Rosalind.', 'Kit made you something.']);
    expect(script.lines.back.signedBy).toBe('Kit');
    expect(script.lines.envelope).toBe('From Kit. It opens on your first date of 2027.');
  });
});

describe('the beats', () => {
  it('plays the whole show for the real 2026 card', () => {
    expect(kinds()).toEqual(['cover', 'card', 'date', 'date', 'date', 'date', 'rest', 'back', 'ball', 'daub', 'envelope']);
  });

  it('gives each date that happened one scene, oldest first', () => {
    const { scenes, kept } = buildScript(input());
    expect(scenes.map((s) => s.title)).toEqual(['Fondue at home', 'Botanical gardens', 'Pottery wheel class', 'Dance lesson']);
    expect(kept).toEqual([20, 10, 1, 14]);
  });

  it('says the month and never the day', () => {
    const { scenes } = buildScript(input());
    expect(scenes.map((s) => s.month)).toEqual(['January', 'March', 'August', 'August']);
    // Nothing in a scene carries the stored day: not as a date, not as a number.
    expect(JSON.stringify(scenes)).not.toMatch(/2026-\d\d-\d\d/);
    expect(scenes.map((s) => s.month).join(' ')).not.toMatch(/\d/);
  });

  it("uses each date's first photo, at full size", () => {
    const { scenes } = buildScript(input());
    expect(scenes[0].photo).toEqual({ path: 'b26/s20/fondue', width: 1600, height: 1200 });
    expect(scenes[1].photo).toEqual({ path: 'b26/s10/garden-early', width: null, height: null });
    expect(scenes[2].photo).toBeNull();
  });

  it('quotes their words, trimmed, and leaves a wordless date wordless', () => {
    const { scenes } = buildScript(input());
    expect(scenes[0].words).toBe('We burned the first pot and started over. Ate it on the floor by the tree at midnight.');
    expect(scenes[2].words).toBe('Your bowl is the good one.');
    expect(scenes[3]).toMatchObject({ title: 'Dance lesson', month: 'August', words: null, aside: null, photo: null });
  });

  it('prefers a line of their own to the old notes', () => {
    const squares = card2026();
    squares[1] = { ...squares[1], line_b: 'Mine collapsed. Twice.' };
    expect(buildScript(input({ previousSquares: squares })).scenes[2].words).toBe('Mine collapsed. Twice.');
  });

  it('counts what came true and nothing else', () => {
    const script = buildScript(input());
    expect(script.lines.lastCard).toBe('Your 2026 card.');
    expect(script.lines.afterCard).toBe('These four came true.');
    expect(script.lines.rest).toBe('The rest are still good.');
    expect(script.rest).toHaveLength(21);
    const said = Object.values(script.lines).flat().join(' ');
    expect(said).not.toMatch(/21|25|twenty/i);
  });

  it('has a kind word for a year with nothing daubed, and skips the scenes and the pile', () => {
    const squares = Array.from({ length: 25 }, (_, p) => square(p));
    const script = buildScript(input({ previousSquares: squares }));
    expect(script.beats.map((b) => b.kind)).toEqual(['cover', 'card', 'back', 'ball', 'daub', 'envelope']);
    expect(script.quiet).toBe(true);
    expect(script.lines.afterCard).toBe('A quiet year on the card. This one starts tonight.');
    expect(script.scenes).toEqual([]);
  });

  it('says "tonight" in the evening and "today" before it', () => {
    const quiet = Array.from({ length: 25 }, (_, p) => square(p));
    expect(buildScript(input()).lines.middle).toBe('The middle square is tonight.');
    expect(buildScript(input({ at: morning })).lines.middle).toBe('The middle square is today.');
    expect(buildScript(input({ previousSquares: quiet, at: morning })).lines.afterCard).toBe('A quiet year on the card. This one starts today.');
    expect(JSON.stringify([buildScript(input({ at: morning })), buildScript(input({ previousSquares: quiet, at: morning }))])).not.toMatch(/tonight/i);
  });

  it('has no pile when nothing is left over', () => {
    const squares = Array.from({ length: 25 }, (_, p) => square(p, { status: 'completed', completed_at: '2026-06-01' }));
    const script = buildScript(input({ previousSquares: squares }));
    expect(script.beats.filter((b) => b.kind === 'date')).toHaveLength(25);
    expect(script.beats.some((b) => b.kind === 'rest')).toBe(false);
    expect(script.lines.afterCard).toBe('These 25 came true.');
  });

  it('leaves blank squares out of the pile', () => {
    const squares = card2026();
    squares[3] = { ...squares[3], status: 'empty', title: null };
    expect(buildScript(input({ previousSquares: squares })).rest).not.toContain(3);
  });

  it('goes straight to the ball when this phone cannot see last year', () => {
    expect(kinds({ previous: null, previousSquares: [] })).toEqual(['cover', 'ball', 'daub', 'envelope']);
    expect(kinds({ previousSquares: [] })).toEqual(['cover', 'ball', 'daub', 'envelope']);
  });

  it('puts undated dates last, in card order', () => {
    const squares = card2026();
    squares[5] = { ...squares[5], status: 'completed', completed_at: null, title: 'No day on it' };
    const { scenes } = buildScript(input({ previousSquares: squares }));
    expect(scenes[scenes.length - 1]).toMatchObject({ title: 'No day on it', month: null });
  });
});

describe('next December, from a hall card', () => {
  it('makes the free space the first scene: the night the card was opened', () => {
    // The 2027 card a year on: the free space daubed on New Year's Eve, four dates in 2027.
    const squares = card2026().map((s) => ({ ...s, board_id: 'b27', completed_at: s.completed_at?.replace('2026', '2027') ?? null }));
    squares[12] = { ...squares[12], is_free: true, title: 'Free space', status: 'completed', completed_at: '2026-12-31' };
    const script = buildScript(
      input({ board: board({ id: 'b28', year: 2028, previous_board_id: 'b27' }), previous: board(), previousSquares: squares, prizes: [] }),
    );
    expect(script.scenes[0]).toMatchObject({ title: 'Free space', month: 'December', aside: 'The night the card was opened.' });
    expect(script.scenes[1]).toMatchObject({ title: 'Fondue at home', month: 'January' });
    expect(script.lines.lastCard).toBe('Your 2027 card.');
    expect(script.lines.afterCard).toBe('These five came true.');
    // The free space is never one of "the rest".
    expect(script.rest).not.toContain(12);
  });

  it('lets their own words replace the aside', () => {
    const squares = [square(12, { is_free: true, title: 'Free space', status: 'completed', completed_at: '2026-12-31', line_a: 'Midnight on the balcony.' })];
    const script = buildScript(input({ previousSquares: squares }));
    expect(script.scenes[0]).toMatchObject({ words: 'Midnight on the balcony.', aside: null });
  });
});

describe('the cover', () => {
  it('names the giver for a gift', () => {
    expect(buildScript(input()).lines.cover).toEqual(['Ashley.', 'Jeff made you something.']);
  });

  it('says the card is ready when they made it together', () => {
    expect(buildScript(input({ board: board({ given_by: null }) })).lines.cover).toEqual(['Ashley & Jeff.', 'Your 2027 card is ready.']);
  });
});

describe('the back of the card', () => {
  const cast = { recipient: 'Ashley', giver: 'Jeff' };

  it("carries the giver's own line, signed", () => {
    expect(backLineOf(board(), cast)).toEqual({ text: 'More of these, with you. Happy New Year.', signedBy: 'Jeff' });
  });

  it('supplies a line, unsigned, when there is none or the card was not a gift', () => {
    expect(backLineOf(board({ dedication: null }), cast)).toEqual({ text: 'More of these in 2027.', signedBy: null });
    expect(backLineOf(board({ dedication: '   ' }), cast)).toEqual({ text: 'More of these in 2027.', signedBy: null });
    expect(backLineOf(board(), { recipient: 'Ashley & Jeff', giver: null })).toEqual({ text: 'More of these in 2027.', signedBy: null });
    // Of what, when nothing happened?
    expect(backLineOf(board({ dedication: null }), cast, true)).toEqual({ text: 'Here comes 2027.', signedBy: null });
  });

  it('does not double quotation marks typed around the whole line', () => {
    expect(backLineOf(board({ dedication: '“Same again.”' }), cast).text).toBe('Same again.');
    expect(backLineOf(board({ dedication: '"Same again."' }), cast).text).toBe('Same again.');
    // Quotes inside the line are theirs to keep.
    expect(backLineOf(board({ dedication: '"Yes" and "always"' }), cast).text).toBe('"Yes" and "always"');
  });

  it('keeps the line breaks they typed', () => {
    expect(backLineOf(board({ dedication: 'One line.\nAnother.' }), cast).text).toBe('One line.\nAnother.');
  });
});

describe('the envelope', () => {
  it('is shown when the first envelope has something in it and is still shut', () => {
    expect(envelopeLineOf(board(), [prize()])).toBe('From Jeff. It opens on your first date of 2027.');
  });

  it('never shows what is inside', () => {
    expect(JSON.stringify(buildScript(input()))).not.toContain('Breakfast');
  });

  it('is left out when it is empty, opened, missing, or on another card', () => {
    expect(envelopeLineOf(board(), [])).toBeNull();
    expect(envelopeLineOf(board(), [prize({ text: '  ' })])).toBeNull();
    expect(envelopeLineOf(board(), [prize({ text: null })])).toBeNull();
    expect(envelopeLineOf(board(), [prize({ opened_at: '2027-01-10T10:00:00Z' })])).toBeNull();
    expect(envelopeLineOf(board(), [prize({ rung: 'line' })])).toBeNull();
    expect(envelopeLineOf(board(), [prize({ board_id: 'b26' })])).toBeNull();
    expect(kinds({ prizes: [] })).not.toContain('envelope');
  });

  it('is from both of them when they wrote it together', () => {
    expect(envelopeLineOf(board(), [prize({ giver: null })])).toBe('From both of you. It opens on your first date of 2027.');
  });
});

describe('counting what came true', () => {
  it('uses words, capitalized', () => {
    expect(cameTrueLine(1)).toBe('This one came true.');
    expect(cameTrueLine(2)).toBe('These two came true.');
    expect(cameTrueLine(4)).toBe('These four came true.');
    expect(cameTrueLine(12)).toBe('These twelve came true.');
    expect(cameTrueLine(13)).toBe('These 13 came true.');
  });
});

describe('the new card as it was given', () => {
  it('leaves a fresh card exactly as it is', () => {
    const fresh = [square(0), square(12, { is_free: true, title: 'Free space' }), square(3, { is_surprise: true, author: 'b' })];
    const staged = cardAsGiven(fresh);
    expect(staged).toEqual(fresh);
    // Untouched squares are the same objects, so the card does not redraw them.
    staged.forEach((s, i) => expect(s).toBe(fresh[i]));
  });

  it('lifts every daub for a replay later in the year', () => {
    const played = [
      square(6, { status: 'completed', completed_at: '2027-01-16' }),
      square(12, { is_free: true, title: 'Free space', status: 'completed', completed_at: '2026-12-31' }),
      square(9, { status: 'completed', completed_at: '2027-02-01', title: null }),
    ];
    expect(cardAsGiven(played).map((s) => [s.status, s.completed_at])).toEqual([
      ['filled', null],
      ['filled', null],
      ['empty', null],
    ]);
    expect(played[0].status).toBe('completed');
  });

  it('seals a scratched surprise again', () => {
    const scratched = square(22, { is_surprise: true, author: 'b', revealed_at: '2027-03-01T10:00:00Z' });
    expect(cardAsGiven([scratched])[0]).toMatchObject({ is_surprise: true, revealed_at: null, status: 'filled' });
  });

  it('keeps the words, hints and authors', () => {
    const done = square(7, { status: 'completed', completed_at: '2027-05-05', title: 'Stargazing', teaser: 'Blankets', author: 'b', line_a: 'Cold.' });
    expect(cardAsGiven([done])[0]).toMatchObject({ title: 'Stargazing', teaser: 'Blankets', author: 'b', line_a: 'Cold.' });
  });
});
