// What each phone is allowed to see of an envelope, and the words that go with it.
//
// Everything the screen shows comes through envelopeView: when a sentence must stay
// hidden from this phone, the view carries no text at all, so nothing can render it.
import { cut } from '@/lib/cut';
import { formatDay, toDay } from '@/lib/dates';
import type { Envelope } from '@/lib/prizes';
import { personaName, type Board, type Persona, type PrizeRung } from '@/types';

export const SENTENCE_MAX = 280;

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

export function placeholderFor(rung: PrizeRung, shared: boolean): string {
  return (shared ? PLACEHOLDER_SHARED : PLACEHOLDER)[rung];
}

/** One sentence: line breaks and runs of spaces become single spaces, capped at the limit. */
export function cleanSentence(text: string): string {
  return cut(text.replace(/\s+/g, ' ').trim(), SENTENCE_MAX).trim();
}

export type EnvelopeKind =
  /** Nothing inside yet and this phone may write it. */
  | 'write'
  /** Nothing inside yet and it is not this phone's to write: just the envelope. */
  | 'blank'
  /** Sealed, and this phone wrote it (or it is shared): the sentence shows. */
  | 'kept'
  /** Sealed on another phone while this one was still writing it: foil, until one of the two is chosen. */
  | 'taken'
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

/** `taken`: this phone is writing a sentence for it, and there is another one inside by now. */
export function envelopeView(envelope: Envelope, persona: Persona | null, taken = false): EnvelopeView {
  const written = envelope.prize?.text?.trim() || null;
  if (envelope.state === 'opened') return { kind: 'opened', won: true, text: written, foil: false, flapUp: true };

  // A phone that has not said whose it is reads nothing that is still sealed, shared or not.
  const reads = persona !== null && envelope.readable;
  const won = envelope.state === 'won' || envelope.state === 'won-empty';
  if (taken) return { kind: 'taken', won, text: null, foil: true, flapUp: false };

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

/**
 * The line under an envelope that says where it stands. Null when there is nothing to
 * say. `giver` is the name of the one who writes it, empty when that is both of them.
 */
export function statusLine(view: EnvelopeView, envelope: Pick<Envelope, 'prize'>, giver: string): string | null {
  switch (view.kind) {
    case 'write':
      return view.won ? "Won. Write what’s inside and it opens." : null;
    case 'blank':
      // Never a word about whether the other person has written it.
      return view.won ? (giver ? `Won. ${giver} opens this one.` : 'Won.') : null;
    case 'kept':
      return 'Sealed.';
    case 'hidden':
    case 'taken':
      return null;
    case 'ready':
      return 'Won. Hold to open.';
    case 'opened': {
      const day = openedDay(envelope.prize?.opened_at);
      return day ? `Opened ${formatDay(day)}.` : 'Opened.';
    }
  }
}

/**
 * Said over a sentence still being written, once there is another one in the envelope.
 * `by` is the person who has just sealed it, when it cannot have been anybody else.
 */
export function takenLine(by: string | null): string {
  return by ? `${by} just sealed this one.` : 'This one was sealed somewhere else.';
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
 *
 * An envelope that was won before anybody wrote it lies behind them, so it is never "next".
 * Whoever may write it is asked for its words. The other one reads nothing of it here:
 * a blank is never held against anybody.
 */
export function nextEnvelopeLine(list: readonly Envelope[], preparing: boolean, persona: Persona | null = null): string | null {
  if (preparing && !list.some((e) => e.prize?.text?.trim())) return null;
  if (list.some((e) => e.state === 'won')) return 'An envelope is ready to open.';
  if (list.some((e) => e.state === 'won-empty' && mayWrite(e, persona))) return 'An envelope is won. Write what’s inside.';
  const next = list.find((e) => e.state === 'sealed' || e.state === 'empty');
  return next ? `Next envelope: ${next.name.toLowerCase()}.` : null;
}
