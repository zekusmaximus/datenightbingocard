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
//
// And every other edit is about an idea, or a date, not about the square it stands in. If
// the other phone has cleared the square meanwhile, or something else is in it by now, a
// daub or a line must not end up on whatever is there: what the edit was about goes back
// on the card, whole, with the edit in it (sameIdea, comeBack).
import { isSealedFor } from './cards';
import { cut } from './cut';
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
  /**
   * The idea or the date this edit is about, whole, as it stood on this phone when the
   * edit was begun. Missing for a new idea, and for the free space, which cannot go away.
   */
  about?: SquarePatch;
  /**
   * For a new idea: the clear of the one before it, when that was made on this phone too and
   * the server has not heard of it yet. The new one takes the old one's place only if the
   * clear would still go through.
   */
  after?: OutboxEntry;
  /** Still being written, in an open form: kept on this phone until its writer is done. */
  held?: true;
  /**
   * A new idea: it was begun in a square that was blank, and is not on the card yet. With
   * `about` it is one that was on the card before, and has to go back on it.
   */
  fresh?: true;
  /**
   * For a new idea in a square where another new one was cleared on this phone, before it was
   * known whether that one had arrived. What was sent of it is still in `tried`.
   */
  another?: true;
  /** Set when an idea had to go to another square, until its writer has been told: why. */
  moved?: Move;
}

export type Move =
  /** Somebody else wrote in the same square too. */
  | 'shared'
  /** It had been taken off the card, and something else was in its square. */
  | 'replaced'
  /** The one it was to take the place of has been changed or daubed since, and stays. */
  | 'stayed'
  /** The card was full, and a square has come free since. */
  | 'waited';

const MOVES: readonly Move[] = ['shared', 'replaced', 'stayed', 'waited'];

export type Outbox = Record<string, OutboxEntry>;

/** Enough for a long struggle with a bad connection; each value is one field's text. */
const MAX_TRIED = 8;

/** The words that make an idea. A kept card takes no changes to these. */
const IDEA_WORDS = ['title', 'teaser', 'description', 'tags'] as const satisfies readonly Field[];

/** Fields that are typed into. What they held when somebody began may not be what they hold when it is saved. */
export const TYPED: readonly Field[] = ['title', 'teaser', 'description', 'date_notes', 'line_a', 'line_b'];

/** Fields that hold somebody's words: losing one of these to the other phone is worth saying. */
export const WORDS: readonly Field[] = ['title', 'teaser', 'description', 'tags', 'date_notes', 'line_a', 'line_b'];

/** A square with nothing in it: no idea, and nothing left of a date that was on it. */
export const NOTHING_IN_IT: Readonly<Required<SquarePatch>> = {
  title: null,
  teaser: null,
  description: null,
  tags: [],
  status: 'empty',
  completed_at: null,
  date_notes: null,
  vibe_rating: null,
  is_surprise: false,
  revealed_at: null,
  author: null,
  planned_for: null,
  line_a: null,
  line_b: null,
  carried_from: null,
};

const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;
/** The database gives a moment back in other letters than it was sent in: "+00:00" for "Z", and no zeros at the end. */
const comparable = (value: unknown): unknown => {
  const at = typeof value === 'string' && MOMENT.test(value) ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? (value ?? null) : at;
};
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(comparable(a)) === JSON.stringify(comparable(b));
const fieldsOf = (patch: SquarePatch): Field[] => Object.keys(patch) as Field[];

/** What each of these fields holds in a square. */
function valuesIn(square: Square, fields: readonly Field[]): Values {
  const row = square as unknown as Values;
  return Object.fromEntries(fields.map((key) => [key, row[key] ?? null]));
}

/** Everything in a square that belongs to its idea, or to the date it became. */
export function contentOf(square: Square): SquarePatch {
  return valuesIn(square, fieldsOf(NOTHING_IN_IT)) as SquarePatch;
}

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

/** One stored entry, or null when it is not in the current shape. */
function readEntry(value: unknown): OutboxEntry | null {
  if (!isEntry(value) || fieldsOf(value.patch).length === 0) return null;
  const after = value.after ? readEntry(value.after) : null;
  return {
    patch: value.patch,
    base: value.base,
    tried: value.tried && typeof value.tried === 'object' ? value.tried : {},
    statusFollowsTitle: value.statusFollowsTitle === true,
    ...(value.about && typeof value.about === 'object' ? { about: value.about } : {}),
    ...(after ? { after } : {}),
    ...(value.held === true ? { held: true } : {}),
    ...(value.fresh === true ? { fresh: true } : {}),
    ...(value.another === true ? { another: true } : {}),
    ...(value.moved && MOVES.includes(value.moved) ? { moved: value.moved } : {}),
  };
}

/** Reads a stored outbox, dropping anything that is not in the current shape. */
export function parseOutbox(raw: string | null): Outbox {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const outbox: Outbox = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = readEntry(value);
      if (entry) outbox[id] = entry;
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
 * Writes an edit down. `before` is the square as the person had it in front of them when
 * they began; `explicit` is what they changed (before the store added anything of its own);
 * `aboutThis` is the idea it is about, when that is known better than from the square.
 */
export function addEdit(
  outbox: Outbox,
  squareId: string,
  patch: SquarePatch,
  before: Square,
  explicit: SquarePatch,
  aboutThis?: SquarePatch,
): Outbox {
  const earlier = outbox[squareId];
  const writes = patch.is_surprise === true || hasWords(patch);
  // Cleared on this phone, and written in again before the server has heard of that: this is
  // not the old idea reworded but another one, and what is known of the old one is not its.
  const after = earlier && isWiped(earlier) && writes ? earlier : undefined;
  let existing = after ? undefined : earlier;
  // The same goes for a new idea that was sent, and cleared before its answer came. There is no
  // clear of it that could be sent: all this one can do is remember that it is not that one.
  if (existing?.fresh && writes && takesAll(existing.patch) && existing.tried.title?.some((title) => !isBlank(title))) {
    const { about: _about, moved: _moved, ...rest } = existing;
    existing = { ...rest, another: true };
  }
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

  const about = existing ? existing.about : fresh || before.is_free || isBlank(before.title) ? undefined : (aboutThis ?? contentOf(before));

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
      ...(about ? { about } : {}),
      ...(after ? { after } : {}),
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

/** The new idea is on the card, as `about` has it: from here on its fields are edits like any other. */
export function markArrived(outbox: Outbox, squareId: string, about: SquarePatch): Outbox {
  const entry = outbox[squareId];
  if (!entry?.fresh) return outbox;
  const { fresh: _fresh, another: _another, moved: _moved, after: _after, ...rest } = entry;
  // It was written down as a change to a blank square. The title it has on the card is what
  // a clear takes away now, and only by that is a clear known for one (isClear).
  const base = 'title' in rest.patch ? { ...rest.base, title: about.title ?? null } : rest.base;
  return { ...outbox, [squareId]: { ...rest, base, about } };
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
 *
 * Only the clear itself crosses anything off a clear. Without one of its fields it would not
 * be known for a clear anymore, and the photos of the old date would stay in the square.
 */
export function settleFields(outbox: Outbox, squareId: string, sent: SquarePatch): Outbox {
  const entry = outbox[squareId];
  if (!entry) return outbox;
  const patch: SquarePatch = {};
  const base: Values = {};
  const tried: OutboxEntry['tried'] = {};
  const whole = isWiped(entry) && !takesAll(sent);
  for (const key of fieldsOf(entry.patch)) {
    if (!whole && key in sent && same(entry.patch[key], sent[key])) continue;
    (patch as Record<string, unknown>)[key] = entry.patch[key];
    base[key] = key in sent ? (sent[key] ?? null) : entry.base[key];
    const values = key in sent ? undefined : entry.tried[key];
    if (values) tried[key] = values;
  }
  // What the rest of the edit is about reads like this now.
  const about = entry.about ? { ...entry.about, ...sent } : undefined;
  // Whatever was in the square before is off it, by a clear or by the new idea itself.
  const { after, ...kept } = entry;
  const next = withEntry(outbox, squareId, {
    ...kept,
    patch,
    base,
    tried,
    ...(about ? { about } : {}),
    ...(after && !('title' in sent) ? { after } : {}),
  });
  return isBlank(sent.title) ? next : markArrived(next, squareId, about ?? { ...NOTHING_IN_IT, ...sent });
}

/**
 * A change to the idea that is on the card has been sent, or has arrived. If it was cleared
 * on this phone meanwhile and a new one is being written in its square, that is news about
 * the old one, and noted with its clear (`after`): the new one has not been sent at all.
 */
export function onTheOld(outbox: Outbox, squareId: string, note: (outbox: Outbox) => Outbox): Outbox {
  const entry = outbox[squareId];
  if (!entry?.fresh) return note(outbox);
  if (!entry.after) return outbox;
  const { after: old, ...own } = entry;
  const after = note({ [squareId]: old })[squareId];
  return { ...outbox, [squareId]: { ...own, ...(after ? { after } : {}) } };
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
  /** What the edit is about is not in the square anymore. Nothing of it may be sent there as it is. */
  gone?: true;
}

/** True when the edit takes the idea off the square ("Clear this square"). */
export function isClear(entry: OutboxEntry): boolean {
  return !entry.fresh && 'title' in entry.patch && isBlank(entry.patch.title) && !isBlank(entry.base.title);
}

/** Whether a change takes away every word of the idea, as "Clear this square" does. */
export function takesAll(patch: SquarePatch): boolean {
  return IDEA_WORDS.every((key) => key in patch && isBlank(patch[key]));
}

/** True for "Clear this square" itself, and not for a title that is only being typed anew. */
export function isWiped(entry: OutboxEntry): boolean {
  return isClear(entry) && takesAll(entry.patch);
}

/** True when the ink was taken off on this phone, on purpose. */
function liftsDaub(entry: OutboxEntry): boolean {
  return 'status' in entry.patch && !entry.statusFollowsTitle && entry.patch.status !== 'completed';
}

/** Words that are in every other title and say nothing about which idea it is. */
const SMALL_WORDS = new Set(['the', 'and', 'for', 'with', 'our', 'your', 'out', 'new', 'one', 'two', 'all', 'day', 'night', 'date', 'from', 'into']);
const tellingWords = (title: unknown): string[] =>
  (typeof title === 'string' ? (title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []) : []).filter((word) => !SMALL_WORDS.has(word));

/**
 * Whether a square still holds the idea it held before (`was`), or still nothing. An idea
 * can have been reworded since, "Sushi" to "Sushi at the harbor". One that was cleared and
 * replaced by another is gone, and a daub or a line from before does not belong to the new
 * one. `me` is whose phone this is; `alsoCalled` are other titles it went by here.
 */
export function sameIdea(was: SquarePatch, square: Square, me: Persona | null, alsoCalled: readonly unknown[] = []): boolean {
  if (isBlank(was.title) || isBlank(square.title)) return isBlank(was.title) && isBlank(square.title);
  if ([was.title, ...alsoCalled].some((title) => same(title, square.title))) return true;
  // What is under foil is not to be found out by guessing.
  if (isSealedFor(square, me)) return false;
  if (was.author && square.author) {
    if (was.author !== square.author) return false;
    // Nobody but this person puts new ideas on the card in their name.
    if (was.author === me) return true;
  }
  const words = tellingWords(was.title);
  return (
    (['teaser', 'description', 'carried_from'] as const).some((key) => !isBlank(was[key]) && same(was[key], square[key])) ||
    tellingWords(square.title).some((word) => words.includes(word))
  );
}

/**
 * Decides what a waiting edit may still change, given the square as the server has it
 * now. A field is sent only if nobody else has touched it since this phone edited it.
 * `me` is whose phone this is.
 */
export function resolveEdit(entry: OutboxEntry, server: Square, me: Persona | null = null): Resolution {
  const send: SquarePatch = {};
  const overtaken: Field[] = [];
  const now = server as unknown as Record<string, unknown>;

  const clearing = isClear(entry);
  if (clearing) {
    // The other person has cleared it already.
    if (server.status === 'empty' && isBlank(server.title)) return { send, overtaken };
  } else if (entry.about && !sameIdea(entry.about, server, me, [entry.patch.title, ...(entry.tried.title ?? [])])) {
    return { send, overtaken, gone: true };
  }

  for (const key of fieldsOf(entry.patch)) {
    if (key === 'status' && entry.statusFollowsTitle) continue;
    const wanted = entry.patch[key];
    if (same(now[key], wanted)) continue; // already so
    const untouched = same(now[key], entry.base[key]) || (entry.tried[key] ?? []).some((v) => same(now[key], v));
    if (untouched) (send as Record<string, unknown>)[key] = wanted;
    else overtaken.push(key);
  }

  // A clear was meant for the idea as it was. One that anything has been changed about, or
  // that has happened, is not what the person wanted gone.
  if (clearing && (overtaken.length > 0 || (server.status === 'completed' && !liftsDaub(entry)))) {
    return { send: {}, overtaken: [], stays: true };
  }
  // It goes out whole every time, or the second try would not be known for a clear anymore.
  if (isWiped(entry)) return { send: { ...entry.patch }, overtaken };

  // Foil over a date that has happened since would cover nothing anymore.
  if (send.is_surprise && server.status === 'completed' && !liftsDaub(entry)) {
    delete send.is_surprise;
    delete send.revealed_at;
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
  return withEntry(outbox, squareId, { patch, base: valuesIn(server, fieldsOf(patch)), tried: {}, statusFollowsTitle: false });
}

// ---------------------------------------------------------------- new ideas

export type Standing =
  /** Still blank: the idea can go in. */
  | 'blank'
  /** The one it was written in place of is still in it, as it was: the idea can go in. */
  | 'old'
  /** The idea is in it already: an earlier try arrived, and only the answer was lost. */
  | 'mine'
  /** Somebody else's idea, date or surprise is in it now. */
  | 'taken';

/** How the square a new idea was written in stands now, on the server. `me` is whose phone this is. */
export function standing(entry: OutboxEntry, server: Square, me: Persona | null): Standing {
  if (server.status === 'empty' && !server.is_free) return isSealedFor(server, me) ? 'taken' : 'blank';
  if (entry.after && !resolveEdit(entry.after, server, me).stays) return 'old';
  // It may have been cleared again on this phone before the answer came. Then only what was
  // sent still says what the idea was called, and whose it is.
  const titles = [entry.patch.title, ...(entry.tried.title ?? [])];
  const authors = [entry.patch.author, ...(entry.tried.author ?? [])];
  const known = titles.some((title) => !isBlank(title) && same(title, server.title));
  if (!known || !authors.some((author) => same(author, server.author))) return 'taken';
  // The new idea before this one has arrived, and was cleared here. This one may take the place
  // of what this phone sent, but not of what the other person has made of it since.
  const before = entry.another && hasWords(entry.patch) && !same(entry.patch.title, server.title);
  return before && !isAsSent(entry, server) ? 'taken' : 'mine';
}

/** Whether nothing is in the square but what this phone has sent. */
function isAsSent({ tried }: OutboxEntry, server: Square): boolean {
  const now = contentOf(server);
  const sent = (key: Field) => tried[key]?.some((value) => same(value, now[key]));
  return fieldsOf(now).every((key) => sent(key) || (key === 'status' ? now.status !== 'completed' : same(now[key], NOTHING_IN_IT[key])));
}

/** Whether there are any words in it: what may not get lost when a square turns out to be taken. */
export function hasWords(patch: SquarePatch): boolean {
  return IDEA_WORDS.some((key) => !isBlank(patch[key]));
}

/**
 * A new idea as it goes out. With a title everything goes in one piece. Without one the
 * square stays blank and only keeps what was left in it: a hint, or the start of a plan.
 * Of an idea that it takes the place of nothing stays. Empty when there is nothing to send.
 */
export function ideaOf(entry: OutboxEntry, server: Square): SquarePatch {
  const untitled = isBlank(entry.patch.title);
  const status = untitled ? 'empty' : entry.patch.status === 'completed' ? 'completed' : 'filled';
  if (server.status !== 'empty') return { ...NOTHING_IN_IT, ...entry.patch, status };
  return untitled ? resolveEdit(entry, server).send : { ...entry.patch, status };
}

/** An idea goes to another blank square, whole, because the one it belongs in is taken. */
export function moveEntry(outbox: Outbox, fromId: string, to: Square): Outbox {
  const entry = outbox[fromId];
  if (!entry) return outbox;
  const why = entry.moved ?? (entry.about ? 'replaced' : entry.after ? 'stayed' : 'shared');
  return putIdea(dropEntry(outbox, fromId), to, entry.patch, entry.statusFollowsTitle, why);
}

/** Writes a whole new idea down for a blank square. */
export function putIdea(outbox: Outbox, to: Square, idea: SquarePatch, statusFollowsTitle: boolean, moved: Move): Outbox {
  return { ...outbox, [to.id]: { patch: idea, base: valuesIn(to, fieldsOf(idea)), tried: {}, statusFollowsTitle, fresh: true, moved } };
}

/**
 * What an edit is about was taken off its square while somebody was still working on it, or
 * after it had happened. It goes back on the card like a new idea: whole, with the edit in
 * it, and only where there is room. When the edit holds nothing that would be missed (a
 * seal, a lifted daub), it is let go with the idea.
 */
export function comeBack(outbox: Outbox, squareId: string, server: Square): Outbox {
  const entry = outbox[squareId];
  if (!entry?.about) return outbox;
  const whole: SquarePatch = { ...entry.about, ...entry.patch };
  const happened = whole.status === 'completed';
  if (!happened && WORDS.every((key) => isBlank(entry.patch[key]))) return dropEntry(outbox, squareId);
  const patch: SquarePatch = { ...whole, status: happened ? 'completed' : 'filled' };
  const base = valuesIn(server, fieldsOf(patch));
  return { ...outbox, [squareId]: { patch, base, tried: {}, statusFollowsTitle: !happened, about: entry.about, fresh: true } };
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
    rest.date_notes = cut([notes, refused].filter((text) => text !== '').join('\n'), NOTES_MAX);
  }
  return rest;
}
