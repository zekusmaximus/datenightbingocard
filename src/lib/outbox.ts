// Edits to squares that the server has not confirmed yet.
//
// Every edit is written down here before it is sent and crossed off when the server has
// it, so nothing typed is ever only in the air: no signal, a connection that accepts
// requests and answers none, or the app closed mid-save all leave the words here for
// next time.
//
// Sending an edit later is not the same as saving it at the time: by then the other
// phone may have written to the same square. So each waiting field remembers what it
// held when it was changed. When the connection returns, a field goes out only if the
// server still holds that value (or something this very phone sent and never heard back
// about). If the other phone has changed it since, theirs stays, and the person is told.
//
// Two kinds of edit are one thing rather than a set of fields:
//
//   a new idea   what someone writes in a blank square. Its words, its seal and whose it
//                is belong together, so it goes out in one piece, and only into a square
//                that is still blank when it gets there (standing, ideaOf, moveEntry).
//   a clear      the whole idea taken off a square. If the other phone has changed or
//                daubed that idea since, nothing of the clear is sent.
import { isSealedFor } from './cards';
import type { Persona, Square, SquarePatch } from '@/types';

type Field = keyof SquarePatch;
type Values = Partial<Record<Field, unknown>>;

export interface OutboxEntry {
  /** What this phone wants the fields to be. */
  patch: SquarePatch;
  /** What each of those fields held on the server when this phone changed it. */
  base: Values;
  /** Values already sent for a field without learning whether they arrived. */
  tried: Partial<Record<Field, unknown[]>>;
  /**
   * True when `status` is in the patch only because the title changed (an idea with
   * words is "filled"), not because the date was daubed or lifted on purpose.
   */
  statusFollowsTitle: boolean;
  /** Still being written, in an open form: kept on this phone until its writer is done. */
  held?: true;
  /** A new idea: it was begun in a square that was blank, and is not on the card yet. */
  fresh?: true;
  /**
   * Set when a new idea had to go to another square than the one it was written in, until
   * its writer has been told. "shared": somebody else wrote there too. "waited": the card
   * was full, and a square has come free since.
   */
  moved?: 'shared' | 'waited';
}

export type Outbox = Record<string, OutboxEntry>;

/** Enough for a long struggle with a bad connection; each value is one field's text. */
const MAX_TRIED = 8;

/** The words that make an idea. A kept card takes no changes to these. */
const IDEA_WORDS = ['title', 'teaser', 'description', 'tags'] as const satisfies readonly Field[];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const fieldsOf = (patch: SquarePatch): Field[] => Object.keys(patch) as Field[];

/** Nothing written: no value, only spaces, or no labels. */
export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  return typeof value === 'string' ? value.trim() === '' : Array.isArray(value) && value.length === 0;
}

function isEntry(value: unknown): value is OutboxEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<OutboxEntry>;
  return Boolean(entry.patch && typeof entry.patch === 'object' && entry.base && typeof entry.base === 'object');
}

/** Reads a stored outbox, dropping anything that is not in the current shape. */
export function parseOutbox(raw: string | null): Outbox {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const outbox: Outbox = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!isEntry(value) || fieldsOf(value.patch).length === 0) continue;
      outbox[id] = {
        patch: value.patch,
        base: value.base,
        tried: value.tried && typeof value.tried === 'object' ? value.tried : {},
        statusFollowsTitle: value.statusFollowsTitle === true,
        ...(value.held === true ? { held: true } : {}),
        ...(value.fresh === true ? { fresh: true } : {}),
        ...(value.moved === 'shared' || value.moved === 'waited' ? { moved: value.moved } : {}),
      };
    }
    return outbox;
  } catch {
    return {};
  }
}

/** Puts an entry back, or takes the square out when nothing is left waiting on it. */
function withEntry(outbox: Outbox, squareId: string, entry: OutboxEntry): Outbox {
  const next = { ...outbox };
  if (fieldsOf(entry.patch).length === 0) delete next[squareId];
  else next[squareId] = { ...entry, statusFollowsTitle: entry.statusFollowsTitle && 'status' in entry.patch };
  return next;
}

/**
 * Writes an edit down. `before` is the square as this phone knew it just before the
 * edit; `explicit` is what the person changed (before the store added anything of its own).
 */
export function addEdit(outbox: Outbox, squareId: string, patch: SquarePatch, before: Square, explicit: SquarePatch): Outbox {
  const existing = outbox[squareId];
  const base: Values = { ...(existing?.base ?? {}) };
  for (const key of fieldsOf(patch)) {
    // The first unconfirmed change to a field is the one whose starting point matters.
    if (!(key in base)) base[key] = (before as unknown as Record<string, unknown>)[key] ?? null;
  }

  // A status the person set on purpose (a daub, a lift) stays theirs; one that only
  // follows the title is worked out again when the edit is finally sent.
  // Whatever is written in a blank square is a new idea, whichever field came first, and
  // stays one until it is on the card.
  const titleAtFirst = existing && 'title' in existing.base ? existing.base.title : before.title;
  const fresh =
    existing?.fresh === true ||
    (before.status === 'empty' &&
      !before.is_free &&
      isBlank(titleAtFirst) &&
      (patch.is_surprise === true || IDEA_WORDS.some((key) => key in patch)));

  let statusFollowsTitle = existing?.statusFollowsTitle ?? false;
  if ('status' in explicit) {
    statusFollowsTitle = false;
  } else if ('status' in patch) {
    const setOnPurposeEarlier = Boolean(existing && 'status' in existing.patch && !existing.statusFollowsTitle);
    statusFollowsTitle = !setOnPurposeEarlier;
  }

  return {
    ...outbox,
    [squareId]: {
      ...existing,
      patch: { ...(existing?.patch ?? {}), ...patch },
      base,
      tried: existing?.tried ?? {},
      statusFollowsTitle,
      ...(fresh ? { fresh: true } : {}),
    },
  };
}

/** Marks an edit as still being written in an open form, or as finished. */
export function markHeld(outbox: Outbox, squareId: string, on: boolean): Outbox {
  const entry = outbox[squareId];
  if (!entry || Boolean(entry.held) === on) return outbox;
  const { held: _held, ...rest } = entry;
  return { ...outbox, [squareId]: on ? { ...rest, held: true } : rest };
}

/** The new idea is on the card: from here on its fields are edits like any other. */
export function markArrived(outbox: Outbox, squareId: string): Outbox {
  const entry = outbox[squareId];
  if (!entry?.fresh) return outbox;
  const { fresh: _fresh, moved: _moved, ...rest } = entry;
  return { ...outbox, [squareId]: rest };
}

/** Lets go of everything that is waiting on a square. */
export function dropEntry(outbox: Outbox, squareId: string): Outbox {
  if (!outbox[squareId]) return outbox;
  const next = { ...outbox };
  delete next[squareId];
  return next;
}

/** Notes that these values are being sent. If no answer comes, they may have arrived all the same. */
export function noteSending(outbox: Outbox, squareId: string, sending: SquarePatch): Outbox {
  const entry = outbox[squareId];
  if (!entry) return outbox;
  const tried = { ...entry.tried };
  for (const key of fieldsOf(sending)) {
    if (!(key in entry.patch)) continue;
    const already = tried[key] ?? [];
    if (!already.some((v) => same(v, sending[key]))) tried[key] = [...already, sending[key] ?? null].slice(-MAX_TRIED);
  }
  return { ...outbox, [squareId]: { ...entry, tried } };
}

/**
 * The server confirmed `sent`. A field saved with the value this phone wants is crossed
 * off; a field that has been edited again since keeps waiting, starting from what the
 * server now holds. A new idea that went out with its title is on the card from then on.
 */
export function settleFields(outbox: Outbox, squareId: string, sent: SquarePatch): Outbox {
  const entry = outbox[squareId];
  if (!entry) return outbox;
  const patch: SquarePatch = {};
  const base: Values = {};
  const tried: OutboxEntry['tried'] = {};
  for (const key of fieldsOf(entry.patch)) {
    if (key in sent && same(entry.patch[key], sent[key])) continue;
    (patch as Record<string, unknown>)[key] = entry.patch[key];
    base[key] = key in sent ? (sent[key] ?? null) : entry.base[key];
    const values = key in sent ? undefined : entry.tried[key];
    if (values) tried[key] = values;
  }
  const next = withEntry(outbox, squareId, { ...entry, patch, base, tried });
  return isBlank(sent.title) ? next : markArrived(next, squareId);
}

/** Lets go of some fields of a waiting edit (the server refused them, or the other phone's words stay). */
export function dropFields(outbox: Outbox, squareId: string, fields: readonly Field[]): Outbox {
  const entry = outbox[squareId];
  if (!entry) return outbox;
  const patch: SquarePatch = {};
  const base: Values = {};
  const tried: OutboxEntry['tried'] = {};
  for (const key of fieldsOf(entry.patch)) {
    if (fields.includes(key)) continue;
    (patch as Record<string, unknown>)[key] = entry.patch[key];
    base[key] = entry.base[key];
    if (entry.tried[key]) tried[key] = entry.tried[key];
  }
  return withEntry(outbox, squareId, { ...entry, patch, base, tried });
}

export interface Resolution {
  /** What to send now. Empty when nothing is left to send. */
  send: SquarePatch;
  /** Fields the other phone changed in the meantime: theirs stay. */
  overtaken: Field[];
  /** The edit was to clear the square, and the idea has been changed or daubed since: it stays. */
  stays?: true;
}

/** True when the edit takes the idea off the square ("Clear this square"). */
export function isClear(entry: OutboxEntry): boolean {
  return !entry.fresh && 'title' in entry.patch && isBlank(entry.patch.title) && !isBlank(entry.base.title);
}

/**
 * Decides what a waiting edit may still change, given the square as the server has it
 * now. A field is sent only if nobody else has touched it since this phone edited it.
 */
export function resolveEdit(entry: OutboxEntry, server: Square): Resolution {
  const send: SquarePatch = {};
  const overtaken: Field[] = [];
  const now = server as unknown as Record<string, unknown>;

  for (const key of fieldsOf(entry.patch)) {
    if (key === 'status' && entry.statusFollowsTitle) continue;
    const wanted = entry.patch[key];
    if (same(now[key], wanted)) continue; // already so
    const untouched = same(now[key], entry.base[key]) || (entry.tried[key] ?? []).some((v) => same(now[key], v));
    if (untouched) (send as Record<string, unknown>)[key] = wanted;
    else overtaken.push(key);
  }

  // A clear was meant for the idea as it was. One that has other words by now, or has
  // happened, is not what the person wanted gone.
  if (isClear(entry) && (overtaken.includes('title') || (entry.statusFollowsTitle && server.status === 'completed'))) {
    return { send: {}, overtaken: [], stays: true };
  }

  // A status that only follows the title is worked out afresh, and never takes a daub away.
  if (entry.statusFollowsTitle && server.status !== 'completed') {
    const title = ('title' in send ? (send.title ?? '') : (server.title ?? '')).trim();
    const status = server.is_free || title !== '' ? 'filled' : 'empty';
    if (status !== server.status) send.status = status;
  }
  return { send, overtaken };
}

/** Puts another edit in the place of one the server will not take as it is. */
export function replaceEdit(outbox: Outbox, squareId: string, patch: SquarePatch, server: Square): Outbox {
  const base: Values = {};
  for (const key of fieldsOf(patch)) base[key] = (server as unknown as Record<string, unknown>)[key] ?? null;
  return withEntry(outbox, squareId, { patch, base, tried: {}, statusFollowsTitle: false });
}

/** Fields that hold somebody's words: losing one of these to the other phone is worth saying. */
export const WORDS: readonly Field[] = ['title', 'teaser', 'description', 'tags', 'date_notes', 'line_a', 'line_b'];

// ---------------------------------------------------------------- new ideas

export type Standing =
  /** Still blank: the idea can go in. */
  | 'blank'
  /** The idea is in it already: an earlier try arrived, and only the answer was lost. */
  | 'mine'
  /** Somebody else's idea, date or surprise is in it now. */
  | 'taken';

/** How the square a new idea was written in stands now, on the server. `me` is whose phone this is. */
export function standing(entry: OutboxEntry, server: Square, me: Persona | null): Standing {
  if (server.status === 'empty' && !server.is_free) return isSealedFor(server, me) ? 'taken' : 'blank';
  const titles = [entry.patch.title, ...(entry.tried.title ?? [])];
  const known = titles.some((title) => !isBlank(title) && same(title, server.title));
  return known && same(server.author, entry.patch.author) ? 'mine' : 'taken';
}

/** Whether there are any words in it: what may not get lost when a square turns out to be taken. */
export function hasWords(patch: SquarePatch): boolean {
  return IDEA_WORDS.some((key) => !isBlank(patch[key]));
}

/**
 * A new idea as it goes out. With a title everything goes in one piece. Without one the
 * square stays blank and only keeps what was left in it: a hint, or the start of a plan.
 * Empty when there is nothing to send.
 */
export function ideaOf(entry: OutboxEntry, server: Square): SquarePatch {
  if (isBlank(entry.patch.title)) return resolveEdit(entry, server).send;
  return { ...entry.patch, status: entry.patch.status === 'completed' ? 'completed' : 'filled' };
}

/** A new idea goes to another blank square, whole, because the one it was written in is taken. */
export function moveEntry(outbox: Outbox, fromId: string, to: Square, why: 'shared' | 'waited'): Outbox {
  const entry = outbox[fromId];
  if (!entry) return outbox;
  return putIdea(dropEntry(outbox, fromId), to, entry.patch, entry.statusFollowsTitle, entry.moved ?? why);
}

/** Writes a whole new idea down for a blank square. */
export function putIdea(outbox: Outbox, to: Square, idea: SquarePatch, statusFollowsTitle: boolean, moved: 'shared' | 'waited'): Outbox {
  const base: Values = {};
  for (const key of fieldsOf(idea)) base[key] = (to as unknown as Record<string, unknown>)[key] ?? null;
  return { ...outbox, [to.id]: { patch: idea, base, tried: {}, statusFollowsTitle, fresh: true, moved } };
}

// ---------------------------------------------------------------- a card that has been kept

/** What a kept card still takes: that a date happened, and everything remembered about it. */
const MEMORY: readonly Field[] = ['completed_at', 'date_notes', 'vibe_rating', 'line_a', 'line_b'];
/** Longest text the database takes for the notes. */
const NOTES_MAX = 8000;

/** The words of an idea, one under the other. */
export function wordsOf(patch: SquarePatch): string {
  return IDEA_WORDS.map((key) => {
    const value = patch[key];
    return Array.isArray(value) ? value.join(', ') : (value ?? '').trim();
  })
    .filter((text) => text !== '')
    .join('\n');
}

/**
 * What is left of an edit when its card turns out to be kept. The idea itself is fixed
 * from then on, but the date still happened: the daub, the day and the lines go on, and
 * the words the square no longer takes go into its notes. Null when the edit was to the
 * idea alone.
 */
export function forKeptCard(patch: SquarePatch, server: Square, statusFollowsTitle: boolean): SquarePatch | null {
  const rest: SquarePatch = { ...patch };
  for (const key of IDEA_WORDS) delete rest[key];
  if (statusFollowsTitle && rest.status !== 'completed') delete rest.status;
  if (rest.status !== 'completed' && !MEMORY.some((key) => key in rest)) return null;

  const notes = (('date_notes' in rest ? rest.date_notes : server.date_notes) ?? '').trim();
  const refused = wordsOf(Object.fromEntries(IDEA_WORDS.filter((key) => key in patch && !same(patch[key], server[key])).map((key) => [key, patch[key]])));
  if (refused !== '' && !notes.includes(refused)) {
    rest.date_notes = [notes, refused].filter((text) => text !== '').join('\n').slice(0, NOTES_MAX);
  }
  return rest;
}
