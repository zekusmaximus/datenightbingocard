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
import type { Square, SquarePatch } from '@/types';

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
}

export type Outbox = Record<string, OutboxEntry>;

/** Enough for a long struggle with a bad connection; each value is one field's text. */
const MAX_TRIED = 8;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const fieldsOf = (patch: SquarePatch): Field[] => Object.keys(patch) as Field[];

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
  let statusFollowsTitle = existing?.statusFollowsTitle ?? false;
  if ('status' in explicit) {
    statusFollowsTitle = false;
  } else if ('status' in patch) {
    const setOnPurposeEarlier = Boolean(existing && 'status' in existing.patch && !existing.statusFollowsTitle);
    statusFollowsTitle = !setOnPurposeEarlier;
  }

  return {
    ...outbox,
    [squareId]: { patch: { ...(existing?.patch ?? {}), ...patch }, base, tried: existing?.tried ?? {}, statusFollowsTitle },
  };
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
 * server now holds.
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
  return withEntry(outbox, squareId, { patch, base, tried, statusFollowsTitle: entry.statusFollowsTitle });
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
  return withEntry(outbox, squareId, { patch, base, tried, statusFollowsTitle: entry.statusFollowsTitle });
}

export interface Resolution {
  /** What to send now. Empty when nothing is left to send. */
  send: SquarePatch;
  /** Fields the other phone changed in the meantime: theirs stay. */
  overtaken: Field[];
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

  // A status that only follows the title is worked out afresh, and never takes a daub away.
  if (entry.statusFollowsTitle && server.status !== 'completed') {
    const title = ('title' in send ? (send.title ?? '') : (server.title ?? '')).trim();
    const status = server.is_free || title !== '' ? 'filled' : 'empty';
    if (status !== server.status) send.status = status;
  }
  return { send, overtaken };
}

/** Fields that hold somebody's words: losing one of these to the other phone is worth saying. */
export const WORDS: readonly Field[] = ['title', 'teaser', 'description', 'tags', 'date_notes', 'line_a', 'line_b'];
