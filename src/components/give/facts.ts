// "Before you give it": plain facts about the card as it stands, for the one person
// preparing it. Nobody else ever sees this list, so it is the one place that may count.
// It states and links; it never warns.
import { blankSquares, keptDates, photosOf } from '@/lib/cards';
import type { Board, Photo, Prize, Square } from '@/types';

export interface Fact {
  id: string;
  /** What sits in the margin: a count, a blot (it has happened) or a ball (it has not, yet). */
  mark: number | 'blot' | 'ball';
  text: string;
  /** A quiet remark under the fact. */
  aside?: string;
}

/** Where a fact is changed: another screen, or the line field further down the page. */
export type FactLink = { label: string; to: string } | { label: string; field: 'line' };

/** Facts that are changed in the same place share one link. */
export interface FactGroup {
  id: 'line' | 'envelope' | 'card' | 'keepers';
  facts: Fact[];
  link: FactLink;
}

/** The fact as one sentence, the way it is read aloud. */
export function factSentence(fact: Fact): string {
  return typeof fact.mark === 'number' ? `${fact.mark} ${fact.text}` : fact.text;
}

const hasWords = (text: string | null | undefined) => (text ?? '').trim() !== '';

export interface GivingInput {
  /** The giver's line: not there, typed but not on the card yet, or on it. */
  line: 'blank' | 'unsaved' | 'written';
  /** The squares of the card being prepared. */
  squares: readonly Square[];
  /** Its envelopes. */
  prizes: readonly Prize[];
  /** Last year's card and its squares, when this phone can see it. */
  previous: Pick<Board, 'id' | 'year'> | null;
  previousSquares: readonly Square[];
  photos: readonly Photo[];
  /** The person the card is for. */
  recipientName: string;
}

const LINE_TEXT: Record<GivingInput['line'], string> = {
  blank: 'Your line: not written yet',
  unsaved: 'Your line: not saved yet',
  written: 'Your line: written',
};

export function givingFacts({ line, squares, prizes, previous, previousSquares, photos, recipientName }: GivingInput): FactGroup[] {
  const groups: FactGroup[] = [];

  groups.push({
    id: 'line',
    facts: [{ id: 'line', mark: line === 'written' ? 'blot' : 'ball', text: LINE_TEXT[line] }],
    link: { label: line === 'blank' ? 'Write it' : 'Change it', field: 'line' },
  });

  const firstSealed = hasWords(prizes.find((p) => p.rung === 'first')?.text);
  groups.push({
    id: 'envelope',
    facts: [{ id: 'envelope', mark: firstSealed ? 'blot' : 'ball', text: firstSealed ? 'First envelope: sealed' : 'First envelope: empty' }],
    link: { label: 'Envelopes', to: '/envelopes' },
  });

  const ideas = squares.filter((s) => !s.is_free && hasWords(s.title));
  const sealed = ideas.filter((s) => s.is_surprise && !s.revealed_at);
  const blank = blankSquares(squares);
  groups.push({
    id: 'card',
    facts: [
      ideas.length === 0
        ? { id: 'ideas', mark: 'ball', text: 'No ideas on the card yet' }
        : { id: 'ideas', mark: ideas.length, text: ideas.length === 1 ? 'idea on the card' : 'ideas on the card' },
      sealed.length === 0
        ? { id: 'sealed', mark: 'ball', text: 'None sealed as surprises' }
        : {
            id: 'sealed',
            mark: sealed.length,
            text: sealed.length === 1 ? 'sealed as a surprise' : 'sealed as surprises',
            ...(sealed.length > 4 ? { aside: 'Three or four is plenty. The fewer there are, the more each one counts.' } : {}),
          },
      blank.length === 0
        ? { id: 'blank', mark: 'blot', text: 'Every square is written' }
        : { id: 'blank', mark: blank.length, text: `${blank.length === 1 ? 'blank square' : 'blank squares'} left for ${recipientName}` },
    ],
    link: { label: 'The card', to: '/' },
  });

  if (previous) {
    const kept = keptDates(previousSquares);
    const withPhoto = kept.filter((s) => photosOf(photos, s.id).length > 0).length;
    const to = `/kept/${previous.id}`;
    if (kept.length === 0) {
      groups.push({
        id: 'keepers',
        facts: [{ id: 'keepers', mark: 'ball', text: `No keepers from ${previous.year} yet` }],
        link: { label: `The ${previous.year} card`, to },
      });
    } else {
      const photosPart =
        kept.length === 1 ? (withPhoto === 1 ? 'with a photo' : 'without a photo') : `${withPhoto === 0 ? 'none' : withPhoto} with a photo`;
      groups.push({
        id: 'keepers',
        facts: [{ id: 'keepers', mark: kept.length, text: `${kept.length === 1 ? 'keeper' : 'keepers'} from ${previous.year}, ${photosPart}` }],
        link: { label: 'Touch them up', to },
      });
    }
  }

  return groups;
}
