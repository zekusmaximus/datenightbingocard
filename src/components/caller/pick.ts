// How the caller chooses. Pure functions over the card's squares, with the dice passed
// in, so every rule here can be tested without a browser.
import { completedPositions, linesThrough } from '@/lib/bingo';
import { isSealedFor, openIdeas } from '@/lib/cards';
import type { Persona, Square } from '@/types';

/** A source of numbers in [0, 1), like Math.random. */
export type Random = () => number;

export const MAX_LABELS = 6;

/** What a label counts as, however it was typed. The deck once wrote "cosy": a card can hold both. */
export function plainLabel(label: string): string {
  const plain = label.trim().toLowerCase();
  return plain === 'cosy' ? 'cozy' : plain;
}

function labelsOf(square: Square): string[] {
  return [...new Set(square.tags.map(plainLabel).filter((t) => t !== ''))];
}

/** The most daubed squares on any one line through a position. */
export function bestLine(position: number, done: ReadonlySet<number>): number {
  let best = 0;
  for (const line of linesThrough(position)) {
    const count = line.cells.filter((p) => done.has(p)).length;
    if (count > best) best = count;
  }
  return best;
}

/**
 * How strongly the caller leans towards a square: four times as likely for every
 * square already daubed on its best line, so a line that is under way quietly gets
 * helped along. Nobody is told.
 */
export function callWeight(position: number, done: ReadonlySet<number>): number {
  return 4 ** bestLine(position, done);
}

/**
 * Ideas a label may be read from on this phone. A square sealed for this phone keeps
 * its labels to itself: it can be called under "Anything", never by what it is about.
 */
function labelled(squares: readonly Square[], persona: Persona | null): Square[] {
  return openIdeas(squares).filter((s) => !isSealedFor(s, persona));
}

/** Labels on at least two open ideas, most common first, six at most. */
export function callLabels(squares: readonly Square[], persona: Persona | null, max = MAX_LABELS): string[] {
  const counts = new Map<string, number>();
  for (const square of labelled(squares, persona)) {
    for (const label of labelsOf(square)) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([label]) => label);
}

export type CallState =
  /** There is at least one idea to call. */
  | 'ready'
  /** No idea has been written on the card. */
  | 'nothing-written'
  /** Ideas were written, and every one of them has happened. */
  | 'all-daubed';

export function callState(squares: readonly Square[]): CallState {
  if (openIdeas(squares).length > 0) return 'ready';
  const written = squares.some((s) => !s.is_free && (s.title ?? '').trim() !== '');
  return written ? 'all-daubed' : 'nothing-written';
}

export type OffLabel =
  /** Nothing open carries the label that was asked for. */
  | 'empty'
  /** The only open idea with that label was the one just called. */
  | 'spent';

export type CallOutcome =
  | { kind: 'called'; square: Square; offLabel: OffLabel | null }
  | { kind: 'nothing-written' }
  | { kind: 'all-daubed' };

export interface CallOptions {
  /** Stick to ideas carrying this label. Null or empty: anything. */
  label?: string | null;
  /** The square called last, so it does not come straight back. */
  avoidId?: string | null;
  /** The square that is already up next: called again only when there is nothing else. */
  upNextId?: string | null;
  persona: Persona | null;
  random: Random;
}

function weighted(pool: readonly Square[], done: ReadonlySet<number>, random: Random): Square {
  const weights = pool.map((s) => callWeight(s.position, done));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let roll = Math.min(Math.max(random(), 0), 0.999999999) * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** Call one idea. */
export function callOne(
  squares: readonly Square[],
  { label = null, avoidId = null, upNextId = null, persona, random }: CallOptions,
): CallOutcome {
  const state = callState(squares);
  if (state !== 'ready') return { kind: state };

  const open = openIdeas(squares);
  const done = completedPositions(squares);
  // Leave out the square just called, and what is already up next unless that leaves nothing.
  const fresh = (pool: Square[]) => {
    const notLast = pool.filter((s) => s.id !== avoidId);
    const neither = notLast.filter((s) => s.id !== upNextId);
    return neither.length > 0 ? neither : notLast;
  };
  // With one idea left there is nothing else to call: it may come back.
  const anything = fresh(open).length > 0 ? fresh(open) : open;

  const wanted = label ? plainLabel(label) : '';
  if (wanted === '') return { kind: 'called', square: weighted(anything, done, random), offLabel: null };

  const carrying = labelled(open, persona).filter((s) => labelsOf(s).includes(wanted));
  if (carrying.length === 0) return { kind: 'called', square: weighted(anything, done, random), offLabel: 'empty' };
  if (fresh(carrying).length > 0) return { kind: 'called', square: weighted(fresh(carrying), done, random), offLabel: null };
  // The label has one open idea and it was just called.
  if (fresh(open).length === 0) return { kind: 'called', square: carrying[0], offLabel: null };
  return { kind: 'called', square: weighted(fresh(open), done, random), offLabel: 'spent' };
}
