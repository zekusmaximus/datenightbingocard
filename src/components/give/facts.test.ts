import { describe, expect, it } from 'vitest';
import { factSentence, givingFacts, type FactGroup, type GivingInput } from './facts';
import { giftRoles } from './people';
import type { Photo, Prize, Square } from '@/types';

const square = (board: string, position: number, extra: Partial<Square> = {}): Square => ({
  id: `${board}-${position}`,
  board_id: board,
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

const idea = (board: string, position: number, extra: Partial<Square> = {}) =>
  square(board, position, { title: `Idea ${position}`, status: 'filled', ...extra });

const photo = (squareId: string, n = 0): Photo => ({
  id: `${squareId}-photo-${n}`,
  board_id: 'b26',
  square_id: squareId,
  storage_path: `b26/${squareId}/${n}`,
  thumb_path: null,
  mime: 'image/jpeg',
  bytes: 1000,
  width: 1600,
  height: 1200,
  uploaded_at: `2026-06-0${n + 1}T00:00:00Z`,
  uploaded_by: null,
});

const prize = (extra: Partial<Prize> = {}): Prize => ({
  board_id: 'b27',
  rung: 'first',
  giver: 'b',
  text: 'Breakfast in bed, my treat.',
  sealed_at: '2026-12-23T00:00:00Z',
  opened_at: null,
  done_on: null,
  updated_at: '2026-12-23T00:00:00Z',
  ...extra,
});

/** A 2027 card: the free space, `ideas` written squares (the first `sealed` of them sealed), the rest blank. */
function card(ideas: number, sealed = 0): Square[] {
  const positions = Array.from({ length: 25 }, (_, i) => i).filter((p) => p !== 12);
  return [
    square('b27', 12, { is_free: true, title: 'Free space', status: 'filled' }),
    ...positions.map((p, i) => (i < ideas ? idea('b27', p, i < sealed ? { is_surprise: true, author: 'b' } : {}) : square('b27', p))),
  ];
}

const base: GivingInput = {
  line: 'blank',
  squares: card(17, 3),
  prizes: [],
  previous: { id: 'b26', year: 2026 },
  previousSquares: [],
  photos: [],
  recipientName: 'Ashley',
};

const sentences = (groups: FactGroup[], id: FactGroup['id']) => groups.find((g) => g.id === id)?.facts.map(factSentence);
const link = (groups: FactGroup[], id: FactGroup['id']) => groups.find((g) => g.id === id)?.link;

describe('before you give it', () => {
  it('says whether the line is written, and points at the field', () => {
    const empty = givingFacts(base);
    expect(sentences(empty, 'line')).toEqual(['Your line: not written yet']);
    expect(link(empty, 'line')).toEqual({ label: 'Write it', field: 'line' });
    expect(empty[0].facts[0].mark).toBe('ball');

    // Typed, but not on the card: that is not "written".
    const unsaved = givingFacts({ ...base, line: 'unsaved' });
    expect(sentences(unsaved, 'line')).toEqual(['Your line: not saved yet']);
    expect(link(unsaved, 'line')).toEqual({ label: 'Change it', field: 'line' });
    expect(unsaved[0].facts[0].mark).toBe('ball');

    const written = givingFacts({ ...base, line: 'written' });
    expect(sentences(written, 'line')).toEqual(['Your line: written']);
    expect(link(written, 'line')).toEqual({ label: 'Change it', field: 'line' });
    expect(written[0].facts[0].mark).toBe('blot');
  });

  it('says whether the first envelope has something in it', () => {
    expect(sentences(givingFacts(base), 'envelope')).toEqual(['First envelope: empty']);
    expect(sentences(givingFacts({ ...base, prizes: [prize()] }), 'envelope')).toEqual(['First envelope: sealed']);
    // Another envelope, or a first one with nothing written in it, does not count.
    expect(sentences(givingFacts({ ...base, prizes: [prize({ rung: 'line' })] }), 'envelope')).toEqual(['First envelope: empty']);
    expect(sentences(givingFacts({ ...base, prizes: [prize({ text: '  ' })] }), 'envelope')).toEqual(['First envelope: empty']);
    expect(link(givingFacts(base), 'envelope')).toEqual({ label: 'Envelopes', to: '/envelopes' });
  });

  it('counts ideas, surprises and the squares left blank', () => {
    const groups = givingFacts(base);
    expect(sentences(groups, 'card')).toEqual(['17 ideas on the card', '3 sealed as surprises', '7 blank squares left for Ashley']);
    expect(link(groups, 'card')).toEqual({ label: 'The card', to: '/' });
  });

  it('does not count the free space as an idea or as blank', () => {
    const groups = givingFacts({ ...base, squares: card(24) });
    expect(sentences(groups, 'card')).toEqual(['24 ideas on the card', 'None sealed as surprises', 'Every square is written']);
  });

  it('gets its singulars right', () => {
    expect(sentences(givingFacts({ ...base, squares: card(1, 1) }), 'card')).toEqual([
      '1 idea on the card',
      '1 sealed as a surprise',
      '23 blank squares left for Ashley',
    ]);
    expect(sentences(givingFacts({ ...base, squares: card(23) }), 'card')?.[2]).toBe('1 blank square left for Ashley');
    expect(sentences(givingFacts({ ...base, squares: card(0) }), 'card')?.[0]).toBe('No ideas on the card yet');
  });

  it('stops counting a surprise once it has been scratched open', () => {
    const squares = card(5, 2).map((s) => (s.is_surprise && s.position === 0 ? { ...s, revealed_at: '2026-12-31T23:00:00Z' } : s));
    expect(sentences(givingFacts({ ...base, squares }), 'card')?.[1]).toBe('1 sealed as a surprise');
  });

  it('says that three or four surprises is plenty, only past four', () => {
    const aside = (sealed: number) => givingFacts({ ...base, squares: card(12, sealed) })[2].facts[1].aside;
    expect(aside(3)).toBeUndefined();
    expect(aside(4)).toBeUndefined();
    expect(aside(5)).toBe('Three or four is plenty. The fewer there are, the more each one counts.');
  });

  it('counts last year\'s keepers and how many have a photo', () => {
    const previousSquares = [
      idea('b26', 0),
      idea('b26', 1, { status: 'completed', completed_at: '2026-08-30' }),
      idea('b26', 10, { status: 'completed', completed_at: '2026-03-21' }),
      idea('b26', 14, { status: 'completed', completed_at: '2026-08-30' }),
      idea('b26', 20, { status: 'completed', completed_at: '2026-01-01' }),
    ];
    const photos = [photo('b26-20'), photo('b26-10', 0), photo('b26-10', 1), photo('b26-0')];
    const groups = givingFacts({ ...base, previousSquares, photos });
    expect(sentences(groups, 'keepers')).toEqual(['4 keepers from 2026, 2 with a photo']);
    expect(link(groups, 'keepers')).toEqual({ label: 'Touch them up', to: '/kept/b26' });

    expect(sentences(givingFacts({ ...base, previousSquares, photos: [] }), 'keepers')).toEqual(['4 keepers from 2026, none with a photo']);
    expect(sentences(givingFacts({ ...base, previousSquares: previousSquares.slice(0, 2), photos }), 'keepers')).toEqual([
      '1 keeper from 2026, without a photo',
    ]);
    expect(sentences(givingFacts({ ...base, previousSquares: [previousSquares[4]], photos }), 'keepers')).toEqual([
      '1 keeper from 2026, with a photo',
    ]);
  });

  it('with no keepers, points at last year\'s card without a number', () => {
    const groups = givingFacts({ ...base, previousSquares: [idea('b26', 0)] });
    expect(sentences(groups, 'keepers')).toEqual(['No keepers from 2026 yet']);
    expect(link(groups, 'keepers')).toEqual({ label: 'The 2026 card', to: '/kept/b26' });
  });

  it('leaves last year out when this phone cannot see it', () => {
    expect(givingFacts({ ...base, previous: null }).map((g) => g.id)).toEqual(['line', 'envelope', 'card']);
  });

  it('states and never warns', () => {
    const all = [
      ...givingFacts(base),
      ...givingFacts({ ...base, squares: card(0), previousSquares: [idea('b26', 0)] }),
      ...givingFacts({ ...base, squares: card(12, 6) }),
    ];
    for (const group of all) {
      for (const fact of group.facts) {
        expect(`${factSentence(fact)} ${fact.aside ?? ''}`).not.toMatch(/only|missing|missed|unfinished|overdue|should|must|!|%/i);
      }
    }
  });
});

describe('who a card is from', () => {
  it('reads the giver from the card', () => {
    expect(giftRoles({ given_by: 'b', released_at: null }, 'b')).toEqual({ giver: 'b', recipient: 'a' });
    expect(giftRoles({ given_by: 'b', released_at: '2026-12-31T23:00:00Z' }, 'a')).toEqual({ giver: 'b', recipient: 'a' });
    expect(giftRoles({ given_by: 'a', released_at: '2026-12-31T23:00:00Z' }, null)).toEqual({ giver: 'a', recipient: 'b' });
  });

  it('takes the phone preparing the card as the giver until the card says so', () => {
    expect(giftRoles({ given_by: null, released_at: null }, 'a')).toEqual({ giver: 'a', recipient: 'b' });
    expect(giftRoles({ given_by: null, released_at: null }, null)).toBeNull();
  });

  it('is nobody\'s gift when the card was made together', () => {
    expect(giftRoles({ given_by: null, released_at: '2026-12-23T00:00:00Z' }, 'a')).toBeNull();
  });
});
