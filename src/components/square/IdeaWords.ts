// The words of an idea as they are stored: how long each may be, how a label is
// tidied, and what filling a square from the deck or from last year's card writes.
import type { CalledIdea } from '@/components/caller/IdeaCaller';
import { isSealedFor, openIdeas, squaresOf } from '@/lib/cards';
import { cut } from '@/lib/cut';
import { NOTHING_IN_IT, isBlank } from '@/lib/outbox';
import type { Persona, Square, SquarePatch } from '@/types';

export const TITLE_MAX = 60;
export const TEASER_MAX = 80;
export const PLAN_MAX = 600;
export const LINE_MAX = 160;
export const LABEL_MAX = 20;
export const LABELS_MAX = 6;

/** Text as it is saved: trimmed and cut to length, or null when nothing is left. */
export function cleanText(text: string | null | undefined, max: number): string | null {
  const clean = cut((text ?? '').trim(), max).trim();
  return clean === '' ? null : clean;
}

/** One line of text: line breaks (from a paste) become spaces. */
export function singleLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ');
}

/** A label as it is stored: lower case, single spaces, at most twenty characters. */
export function cleanLabel(text: string): string {
  return cut(text.toLowerCase().replace(/\s+/g, ' ').trim(), LABEL_MAX).trim();
}

/**
 * The labels after adding what was typed: one label, or several separated by commas.
 * Repeats are dropped and a square holds six at most.
 */
export function addLabels(existing: readonly string[], typed: string): string[] {
  const next = [...existing];
  for (const part of typed.split(/[,\n]/)) {
    const label = cleanLabel(part);
    if (label === '' || next.includes(label)) continue;
    if (next.length >= LABELS_MAX) break;
    next.push(label);
  }
  return next;
}

/** Labels from elsewhere (the deck, last year's card) brought within this card's limits. */
export function tidyLabels(labels: readonly string[]): string[] {
  return addLabels([], labels.join(','));
}

/** "8 characters left", once a field is nearly full; nothing before that. */
export function nearlyFull(length: number, max: number): string | null {
  if (length < max - Math.max(10, Math.round(max * 0.15))) return null;
  const left = Math.max(0, max - length);
  return left === 1 ? '1 character left' : `${left} characters left`;
}

/**
 * Last year's ideas that can still be brought over: written, not daubed, readable on
 * this phone, and not already carried onto this card.
 */
export function ideasToBringBack(
  squares: readonly Square[],
  previousBoardId: string | null | undefined,
  boardId: string,
  persona: Persona | null,
): Square[] {
  if (!previousBoardId) return [];
  const carried = new Set<string>();
  for (const s of squares) if (s.board_id === boardId && s.carried_from) carried.add(s.carried_from);
  return openIdeas(squaresOf(squares, previousBoardId)).filter((s) => !carried.has(s.id) && !isSealedFor(s, persona));
}

type IdeaFields = Required<Pick<SquarePatch, 'title' | 'teaser' | 'description' | 'tags' | 'carried_from'>>;

/** What an idea from the built-in deck fills in. The plan stays whatever it was. */
export function fromCalledIdea(idea: CalledIdea): Omit<IdeaFields, 'description'> {
  return {
    title: cleanText(singleLine(idea.title), TITLE_MAX),
    teaser: cleanText(singleLine(idea.teaser), TEASER_MAX),
    tags: tidyLabels(idea.tags),
    carried_from: null,
  };
}

/** What bringing an idea back from last year's card fills in: all of it, however long it is (see useRoom.ts). */
export function fromLastYear(idea: Square): IdeaFields {
  return {
    title: cleanText(singleLine(idea.title ?? ''), Infinity),
    teaser: cleanText(singleLine(idea.teaser ?? ''), Infinity),
    description: cleanText(idea.description, Infinity),
    tags: tidyLabels(idea.tags),
    carried_from: idea.id,
  };
}

/**
 * "Clear this square": the idea goes and the square is blank again. So does what is left of
 * a date whose daub was lifted, or the next date there would come with its lines. (That the
 * square counts as empty then follows from the title, as always.)
 */
export const CLEARED: SquarePatch = (({ status: _status, ...everything }) => everything)({ ...NOTHING_IN_IT });

/** Whether an idea that is about to be cleared still has something of a date on it: its lines, its notes, how it was. */
export function hasMemories(square: Square): boolean {
  return [square.line_a, square.line_b, square.date_notes, square.vibe_rating].some((value) => !isBlank(value));
}
