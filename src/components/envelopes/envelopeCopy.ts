// What each phone is allowed to see of an envelope, and the words that go with it.
//
// Everything the screen shows comes through envelopeView: when a sentence must stay
// hidden from this phone, the view carries no text at all, so nothing can render it.
import { formatDay, toDay } from '@/lib/dates';
import type { Envelope } from '@/lib/prizes';
import { personaName, type Board, type Persona, type PrizeRung } from '@/types';

export const SENTENCE_MAX = 280;

/** The pattern, short enough to finish a sentence: "Sealed until a bingo." */
const PATTERN: Record<PrizeRung, string> = {
  first: 'the first date',
  three: 'three in a row',
  line: 'a bingo',
  two: 'two lines',
  full: 'a full house',
};

const PLACEHOLDER: Record<PrizeRung, string> = {
  first: 'Breakfast in bed, my treat.',
  three: 'I plan the next one, start to finish.',
  line: 'A whole Saturday, your way.',
  two: 'Dinner at the place we keep talking about.',
  full: 'A weekend away, my surprise.',
};

const PLACEHOLDER_SHARED: Record<PrizeRung, string> = {
  first: 'Dessert first, for both of us.',
  three: 'A night in with the good takeout.',
  line: 'A whole Saturday with no plans.',
  two: 'Dinner at the place we keep talking about.',
  full: 'A weekend away, just us.',
};

export function patternName(rung: PrizeRung): string {
  return PATTERN[rung];
}

export function placeholderFor(rung: PrizeRung, shared: boolean): string {
  return (shared ? PLACEHOLDER_SHARED : PLACEHOLDER)[rung];
}

/** One sentence: line breaks and runs of spaces become single spaces, capped at the limit. */
export function cleanSentence(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, SENTENCE_MAX).trim();
}

export type EnvelopeKind =
  /** Nothing inside yet and this phone may write it. */
  | 'write'
  /** Nothing inside yet and it is not this phone's to write: just the envelope. */
  | 'blank'
  /** Sealed, and this phone wrote it (or it is shared): the sentence shows. */
  | 'kept'
  /** Sealed by the other person: foil. */
  | 'hidden'
  /** The pattern is on the card and there is a sentence inside: hold to open. */
  | 'ready'
  | 'opened';

export interface EnvelopeView {
  kind: EnvelopeKind;
  /** The pattern is on the card. */
  won: boolean;
  /** The sentence, only when this phone may show it. Null means: render nothing. */
  text: string | null;
  /** Drawn in foil: its contents are not this phone's to know yet. */
  foil: boolean;
  flapUp: boolean;
}

/** Whether this phone may write (or rewrite) an envelope. A phone that has not said whose it is may not. */
export function mayWrite(envelope: Pick<Envelope, 'giver'>, persona: Persona | null): boolean {
  return persona !== null && (envelope.giver === null || envelope.giver === persona);
}

export function envelopeView(envelope: Envelope, persona: Persona | null): EnvelopeView {
  const written = envelope.prize?.text?.trim() || null;
  if (envelope.state === 'opened') return { kind: 'opened', won: true, text: written, foil: false, flapUp: true };

  // A phone that has not said whose it is reads nothing that is still sealed, shared or not.
  const reads = persona !== null && envelope.readable;
  const won = envelope.state === 'won' || envelope.state === 'won-empty';

  if (envelope.state === 'empty' || envelope.state === 'won-empty') {
    return mayWrite(envelope, persona)
      ? { kind: 'write', won, text: null, foil: false, flapUp: true }
      : { kind: 'blank', won, text: null, foil: true, flapUp: false };
  }
  if (envelope.state === 'won') return { kind: 'ready', won, text: reads ? written : null, foil: !reads, flapUp: false };
  return reads
    ? { kind: 'kept', won, text: written, foil: false, flapUp: false }
    : { kind: 'hidden', won, text: null, foil: true, flapUp: false };
}

type Names = Pick<Board, 'person_a' | 'person_b'>;

/** "from Jeff" or "from both of you". */
export function fromLine(board: Names, giver: Persona | null): string {
  const name = personaName(board, giver);
  return name ? `from ${name}` : 'from both of you';
}

/** What a foil envelope says on its face: "From Jeff. Sealed until a bingo." */
export function hiddenLine(board: Names, envelope: Pick<Envelope, 'giver' | 'rung'>): string {
  const from = fromLine(board, envelope.giver);
  return `${from.charAt(0).toUpperCase()}${from.slice(1)}. Sealed until ${PATTERN[envelope.rung]}.`;
}

/** The line under an envelope that says where it stands. Null when there is nothing to say. */
export function statusLine(view: EnvelopeView, envelope: Pick<Envelope, 'rung' | 'prize'>): string | null {
  switch (view.kind) {
    case 'write':
      return view.won ? "Won. Write what's inside and it opens." : null;
    case 'blank':
      // Never a word about whether the other person has written it.
      return view.won ? 'Won.' : null;
    case 'kept':
      return `Sealed. Opens with ${PATTERN[envelope.rung]}.`;
    case 'hidden':
      return null;
    case 'ready':
      return 'Won. Hold to open.';
    case 'opened': {
      const day = openedDay(envelope.prize?.opened_at);
      return day ? `Opened ${formatDay(day)}.` : 'Opened.';
    }
  }
}

/** The local calendar day an envelope was opened. */
export function openedDay(openedAt: string | null | undefined): string | null {
  if (!openedAt) return null;
  const instant = new Date(openedAt);
  return Number.isNaN(instant.getTime()) ? null : toDay(instant);
}

/**
 * The one line on the card. Null when there is nothing to point at: every envelope
 * is open, or the card is still being prepared and nothing has been written.
 */
export function nextEnvelopeLine(list: readonly Envelope[], preparing: boolean): string | null {
  if (preparing && !list.some((e) => e.prize?.text?.trim())) return null;
  if (list.some((e) => e.state === 'won')) return 'An envelope is ready to open.';
  const next = list.find((e) => e.state !== 'opened');
  return next ? `Next envelope: ${next.name.toLowerCase()}.` : null;
}
