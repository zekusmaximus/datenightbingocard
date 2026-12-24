// Words that could not go where they were written. They are kept on this phone, through
// restarts, until they have found a place or the person has let go of them:
//
//   homeless    a new idea, while the card has no blank square left. It goes on the
//               first square that comes free.
//   gave-way    an edit to an idea the other phone had changed in the meantime. Theirs is
//               on the card; the person can put their own words back.
//   refused     an edit to an idea on a card that had been kept in the meantime.
import { cut } from './cut';
import { hasWords, isBlank, wordsOf } from './outbox';
import type { SquarePatch } from '@/types';

export interface Aside {
  id: string;
  kind: 'homeless' | 'gave-way' | 'refused';
  boardId: string;
  /** The square the words were written in. */
  squareId: string;
  patch: SquarePatch;
  /** For an edit: the idea it was about. By the time of the answer another may be in the square. */
  about?: SquarePatch;
}

function isAside(value: unknown): value is Aside {
  if (!value || typeof value !== 'object') return false;
  const aside = value as Partial<Aside>;
  return (
    typeof aside.id === 'string' &&
    typeof aside.boardId === 'string' &&
    typeof aside.squareId === 'string' &&
    (aside.kind === 'homeless' || aside.kind === 'gave-way' || aside.kind === 'refused') &&
    Boolean(aside.patch && typeof aside.patch === 'object')
  );
}

/** Reads the stored list, dropping anything that is not in the current shape. */
export function parseAsides(raw: string | null): Aside[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter(isAside) : [];
  } catch {
    return [];
  }
}

/** Adds to the list. Words about the same idea and for the same reason are kept together. */
export function putAside(list: readonly Aside[], aside: Omit<Aside, 'id'>, id: string): Aside[] {
  // A new idea is a thing of its own; the rest are fields of one that was on the card.
  const earlier =
    aside.kind === 'homeless'
      ? undefined
      : list.find((a) => a.kind === aside.kind && a.squareId === aside.squareId && (a.about?.title ?? null) === (aside.about?.title ?? null));
  if (!earlier) return [...list, { ...aside, id }];
  return list.map((a) => (a === earlier ? { ...a, ...aside, id: a.id, patch: { ...a.patch, ...aside.patch } } : a));
}

export function takeAside(list: readonly Aside[], id: string): Aside[] {
  return list.filter((a) => a.id !== id);
}

const QUOTE_MAX = 90;

function onOneLine(patch: SquarePatch): string {
  const memory = [patch.date_notes, patch.line_a, patch.line_b].filter((text) => !isBlank(text)).join('\n');
  return (hasWords(patch) ? wordsOf(patch) : memory).replace(/\s*\n\s*/g, '. ').replace(/([.!?])\. /g, '$1 ').trim();
}

/**
 * The words themselves, for a notice: what matters most first, on one line, cut to length.
 * Of a long text that was changed from `before`, the part where it changed: its beginning
 * would read the same as the other person's.
 */
export function quoteOf(patch: SquarePatch, before?: SquarePatch): string {
  const text = onOneLine(patch);
  if (text.length <= QUOTE_MAX) return text;
  const old = before ? onOneLine(Object.fromEntries(Object.keys(patch).map((key) => [key, before[key as keyof SquarePatch]]))) : '';
  let same = 0;
  while (same < text.length && text[same] === old[same]) same += 1;
  const from = same < text.length ? text.lastIndexOf(' ', same) + 1 : 0;
  const rest = from > 0 ? `…${text.slice(from)}` : text;
  return rest.length > QUOTE_MAX ? `${cut(rest, QUOTE_MAX - 1).trimEnd()}…` : rest;
}

export interface AsideNotice {
  message: string;
  description?: string;
  /** The button that does something about it, if there is something to do. */
  act?: string;
  /** The button that ends it. */
  end: string;
  /** There is nothing to decide yet, so the notice need not stand in the way for it. */
  passing?: boolean;
}

export interface AsideFacts {
  /** The other person, when this phone has said whose it is. */
  otherName: string;
  /** The card's year. */
  year: number;
  /** The other person's words are under foil for this phone. */
  sealed: boolean;
}

/** What to say about words that were put aside, and what can be done about them. */
export function asideNotice(aside: Pick<Aside, 'kind' | 'patch' | 'about'>, facts: AsideFacts): AsideNotice {
  const quote = `“${quoteOf(aside.patch, aside.about)}”`;
  const who = facts.otherName || 'The other phone';
  if (aside.kind === 'homeless') {
    return { message: `The card is full, so ${quote} has no square yet.`, description: 'It goes on the first square that comes free.', end: 'Let it go', passing: true };
  }
  if (aside.kind === 'refused') {
    return { message: `The ${facts.year} card is kept now and takes no new ideas. You wrote: ${quote}`, act: 'Copy it', end: 'Let it go' };
  }
  if (facts.sealed) return { message: `${who} has since sealed that square.`, description: `Yours was: ${quote}`, end: 'Let it go' };
  const theirs = facts.otherName ? `${facts.otherName}’s` : "The other phone’s";
  // By the name it had for both of them. The squares have no numbers a person could look for.
  const idea = quoteOf({ title: aside.about?.title });
  const message = `You both changed ${idea ? `“${idea}”` : 'the same square'}. ${theirs} words are on the card.`;
  // Words that were taken away again on this phone are nothing to put back.
  if (quoteOf(aside.patch) === '') return { message, end: 'Fine' };
  return {
    message,
    description: `Yours: ${quote}`,
    act: 'Use mine',
    end: 'Keep theirs',
  };
}
