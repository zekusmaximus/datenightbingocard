// The card store: everything the screens know about the couple's cards, and every
// way of changing them.
//
// Saves are optimistic: the screen changes at once and the server follows. Edits to
// squares are also written down on the phone until the server has confirmed them
// (src/lib/outbox.ts), so no signal, a stalled request or a closed app costs nobody
// their words. The server's rows are the truth; live updates only tell the store to
// fetch them again (see src/data/live.ts).
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as api from '@/data/api';
import { DataError, isRefusal, toDataError } from '@/data/errors';
import { preparePhoto } from '@/data/photoPrep';
import { completedLines, completedPositions, isBlackout, newlyCompletedLines } from '@/lib/bingo';
import { emit } from '@/lib/bus';
import { callNumber } from '@/lib/callNumbers';
import { numberWord } from '@/lib/cardCopy';
import {
  MAX_PHOTOS_PER_SQUARE,
  STORAGE_LIMIT_BYTES,
  blankSquares,
  lineageOf,
  mainLineage,
  personaOn,
  photosOf,
  pickActiveBoard,
  squaresOf,
  storageUsed,
  writingHere,
} from '@/lib/cards';
import { today } from '@/lib/dates';
import { clearLeft, clearPendingInvitation, leftCodes, markLeft, pendingInvitation } from '@/lib/links';
import { notify } from '@/lib/notify';
import { WORDS, addEdit, dropFields, noteSending, parseOutbox, resolveEdit, settleFields, type Outbox } from '@/lib/outbox';
import { WriteQueue } from '@/lib/writeQueue';
import {
  otherPersona,
  personaName,
  type Board,
  type BoardPatch,
  type CarryItem,
  type Member,
  type Persona,
  type Photo,
  type Prize,
  type PrizePatch,
  type PrizeRung,
  type Square,
  type SquarePatch,
} from '@/types';
import { usePrefs } from './prefs';

export type Phase =
  /** Working out who this phone is. */
  | 'starting'
  /** No card on this phone: show the way in. */
  | 'welcome'
  | 'ready'
  /** Could not load and there is no saved copy to show. */
  | 'error';

interface CardState {
  phase: Phase;
  /** A message for the welcome screen, e.g. why an invitation did not work. */
  notice: string | null;
  errorMessage: string | null;
  /** True while showing the last saved copy because the server could not be reached. */
  offline: boolean;
  /** False if the database is missing the 2027 migration. */
  schemaReady: boolean;
  userId: string | null;
  boards: Board[];
  squares: Square[];
  photos: Photo[];
  members: Member[];
  prizes: Prize[];
  /** Signed links by storage path. */
  photoUrls: Record<string, string>;
  syncedAt: number | null;
  /** Saves in progress. */
  saving: number;
  /** Squares with edits that did not get through and are waiting to be sent. */
  unsent: number;
  /** The other person, while they are the one holding this phone. */
  guest: Persona | null;
  /**
   * Set when only the invitation link says whose phone this is. The link names the
   * person it was made for, and whoever made it may be trying it out themselves.
   */
  personaFromLink: Persona | null;

  start: () => Promise<void>;
  refresh: (options?: { quiet?: boolean }) => Promise<void>;
  createCard: (input: { personA: string; personB: string; year: number; persona: Persona | null }) => Promise<void>;
  joinCard: (code: string, persona?: Persona | null) => Promise<void>;
  startNextYear: (fromBoardId: string, carry: CarryItem[], asGift: boolean) => Promise<string>;
  /** Bring over a gift this person started on another phone or in another browser. */
  claimPrepared: (fromBoardId: string) => Promise<string>;
  giveCard: (boardId: string) => Promise<void>;
  markOpened: (boardId: string) => Promise<void>;
  setPersona: (boardId: string, persona: Persona) => Promise<void>;
  /** The phone is handed to the other person: show and write everything as them. */
  lendPhone: (persona: Persona) => void;
  takePhoneBack: () => void;
  patchBoard: (boardId: string, patch: BoardPatch) => Promise<void>;
  /**
   * Changes a square. With `hold`, the change shows and is kept on this phone but is
   * not sent: a square still being written is nobody else's business yet. The next
   * change without `hold`, or release(), sends everything held.
   */
  patchSquare: (squareId: string, patch: SquarePatch, options?: { hold?: boolean }) => Promise<void>;
  /** The writer is done: sends what was held back, unless the other phone got there first. */
  release: (squareId: string) => Promise<void>;
  /** Tells the other phone that someone is writing in this blank square (or no longer is). */
  claimSquare: (squareId: string, persona: Persona | null) => void;
  /** Mark a date as done. `day` is a local calendar day, today by default. */
  daub: (squareId: string, day?: string) => Promise<void>;
  /** Undo a daub. Notes, lines and photos stay. With `reseal`, foil goes back over it too. */
  liftDaub: (squareId: string, options?: { reseal?: boolean }) => Promise<void>;
  /** Open a sealed square. */
  unseal: (squareId: string) => Promise<void>;
  setUpNext: (boardId: string, squareId: string | null) => Promise<void>;
  /** Write, seal, open or tick off an envelope. */
  savePrize: (boardId: string, rung: PrizeRung, patch: PrizePatch) => Promise<void>;
  addPhoto: (squareId: string, file: Blob) => Promise<Photo>;
  removePhoto: (photo: Photo) => Promise<void>;
  regenerateCode: (boardId: string) => Promise<string>;
  resetCard: (boardId: string) => Promise<void>;
  /** Sends edits that did not get through when they were made. Safe to call any time. */
  flushOutbox: () => Promise<void>;
  signOut: () => Promise<void>;
}

// ------------------------------------------------------------------ helpers

/** How long a slow connection may keep a card the phone already has off the screen. */
const SAVED_COPY_AFTER_MS = 1500;
/** Longer when an invitation was opened: what is coming is the point, not last year's card. */
const SAVED_COPY_AFTER_INVITED_MS = 8000;
/** How long after that before the app says there is no connection. */
const SAY_OFFLINE_AFTER_MS = 5000;

let startPromise: Promise<void> | null = null;
let refreshPromise: Promise<void> | null = null;
/** A refresh was asked for while one was under way: go round once more. */
let refreshAgain = false;
let flushPromise: Promise<void> | null = null;

const OUTBOX_KEY = 'datebingo.outbox';

/** Edits to squares the server has not confirmed yet, written down before they are sent. */
let outbox: Outbox = typeof localStorage === 'undefined' ? {} : parseOutbox(localStorage.getItem(OUTBOX_KEY));

/**
 * Squares whose edits did not get through when they were made, or were left over from
 * the last time the app ran. These are what "changes waiting to be sent" counts; an
 * edit that is simply on its way is not one of them.
 */
const stuck = new Set<string>(Object.keys(outbox));
/** Squares being written right now: shown and kept here, not sent until the writer is done. */
const held = new Set<string>();
/** Squares whose writer has just finished: checked against the server, then sent. */
const finished = new Set<string>();
/** Something was added to send while a round was under way: go round once more. */
let flushAgain = false;

function setOutbox(next: Outbox): void {
  if (next === outbox) return;
  outbox = next;
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(OUTBOX_KEY);
    else localStorage.setItem(OUTBOX_KEY, JSON.stringify(next));
  } catch {
    // Storage full or unavailable: the edit still shows until the app is closed.
  }
  for (const id of [...stuck]) if (!next[id]) stuck.delete(id);
  sayUnsent();
}

function sayUnsent(): void {
  if (useCard.getState().unsent !== stuck.size) useCard.setState({ unsent: stuck.size });
}

/**
 * Counts changes the server has confirmed. Rows that were asked for before one of them
 * may come back without it; load() compares the count and asks again rather than lay
 * old rows over a fresh save.
 */
let confirmed = 0;

const squareWrites = new WriteQueue<SquarePatch, Square>(async (id, patch) => {
  setOutbox(noteSending(outbox, id, patch));
  const row = await api.updateSquare(id, patch);
  setOutbox(settleFields(outbox, id, patch));
  confirmed += 1;
  return row;
});
const boardWrites = new WriteQueue<BoardPatch, Board>(async (id, patch) => {
  const row = await api.updateBoard(id, patch);
  confirmed += 1;
  return row;
});
const prizeKey = (boardId: string, rung: PrizeRung): string => `${boardId}|${rung}`;
const prizeWrites = new WriteQueue<PrizePatch, Prize>(async (key, patch) => {
  const [boardId, rung] = key.split('|') as [string, PrizeRung];
  const row = await api.savePrize(boardId, rung, patch);
  confirmed += 1;
  return row;
});

/** True when `a` was saved after `b`, by the server's own clock. */
function savedAfter(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = Date.parse(a);
  const y = Date.parse(b);
  // Within the same millisecond the text still tells them apart (same format, finer digits).
  return x === y ? a > b : x > y;
}

function replaceById<T extends { id: string }>(items: T[], next: T): T[] {
  return items.map((item) => (item.id === next.id ? next : item));
}

const samePrize = (p: Prize, boardId: string, rung: PrizeRung): boolean => p.board_id === boardId && p.rung === rung;

function putPrize(prizes: Prize[], next: Prize): Prize[] {
  return prizes.some((p) => samePrize(p, next.board_id, next.rung))
    ? prizes.map((p) => (samePrize(p, next.board_id, next.rung) ? next : p))
    : [...prizes, next];
}

/** Server rows with this phone's unconfirmed edits laid back on top. */
function withPendingEdits(squares: Square[]): Square[] {
  return squares.map((s) => {
    const entry = outbox[s.id];
    if (!entry) return s;
    // An edit that is waiting gives way to whatever the other phone has written since;
    // one that is being typed or is on its way is this phone's newest word.
    const waiting = stuck.has(s.id) && !held.has(s.id) && squareWrites.pending(s.id) === null;
    return { ...s, ...(waiting ? resolveEdit(entry, s).send : entry.patch) };
  });
}

/** Keeps status in step with the title: an idea with words is "filled", without is "empty". */
function normalisePatch(square: Square, patch: SquarePatch): SquarePatch {
  const next: SquarePatch = { ...patch };
  if ('title' in next) {
    const title = (next.title ?? '').trim();
    if (square.is_free && title === '') next.title = 'Free space';
    if ((next.status ?? square.status) !== 'completed') {
      const status = square.is_free || title !== '' ? 'filled' : 'empty';
      // Said only when it changes: repeating "filled" with every keystroke would lift a
      // daub the other phone made a moment ago.
      if (status !== square.status) next.status = status;
      else delete next.status;
    }
  }
  if ('vibe_rating' in next && next.vibe_rating != null) {
    next.vibe_rating = Math.min(5, Math.max(1, Math.round(next.vibe_rating)));
  }
  return next;
}

/** Announces what changed between two states of the cards. */
function announceChanges(before: Square[], after: Square[], boards: Board[], by: 'me' | 'them'): void {
  for (const board of boards) {
    const prev = before.filter((s) => s.board_id === board.id);
    if (prev.length === 0) continue; // a card that just arrived has nothing to compare with
    const next = after.filter((s) => s.board_id === board.id);
    const doneBefore = completedPositions(prev);
    const doneAfter = completedPositions(next);

    for (const s of next) {
      const was = doneBefore.has(s.position);
      const is = doneAfter.has(s.position);
      if (!was && is) emit('daub', { boardId: board.id, squareId: s.id, position: s.position, by });
      if (was && !is) emit('lift', { boardId: board.id, squareId: s.id, position: s.position, by });
      const old = prev.find((p) => p.id === s.id);
      if (old && old.is_surprise && !old.revealed_at && s.revealed_at && !(!was && is)) {
        emit('unsealed', { boardId: board.id, squareId: s.id, by });
      }
    }

    const lines = newlyCompletedLines(doneBefore, doneAfter);
    if (lines.length > 0) {
      emit('lines', { boardId: board.id, lines, total: completedLines(doneAfter).length, by });
    }
    if (!isBlackout(doneBefore) && isBlackout(doneAfter)) emit('fullHouse', { boardId: board.id, by });
  }
}

function rememberSeen(squares: Square[], boards: Board[]): void {
  const prefs = usePrefs.getState();
  for (const board of boards) {
    // A phone that can see a card before it is handed over belongs to whoever is
    // making it: the opening is not for this phone.
    if (board.released_at === null && !prefs.openingSeen[board.id]) prefs.markOpeningSeen(board.id);
    const done = [...completedPositions(squares.filter((s) => s.board_id === board.id))].sort((a, b) => a - b);
    const known = prefs.seenDone[board.id];
    if (!known || known.length !== done.length || known.some((p, i) => p !== done[i])) {
      prefs.setSeenDone(board.id, done);
    }
  }
}

/** On opening the app: what the other person did since this phone last looked. */
function announceWhileAway(squares: Square[], boards: Board[]): void {
  const prefs = usePrefs.getState();
  for (const board of boards) {
    const known = prefs.seenDone[board.id];
    if (!known) continue; // first time this phone sees the card: nothing to report
    const mine = squares.filter((s) => s.board_id === board.id);
    const before = new Set(known);
    const after = completedPositions(mine);
    const fresh = mine.filter((s) => after.has(s.position) && !before.has(s.position));
    if (fresh.length === 0) continue;
    emit('whileAway', {
      boardId: board.id,
      squareIds: fresh.map((s) => s.id),
      lines: newlyCompletedLines(before, after),
    });
  }
}

/**
 * The code this phone should remember so it can find its way back: the newest card it
 * is on. On the phone preparing a gift that is the unfinished card's own code, which is
 * the only thing that reaches it before it is given; every other phone only ever has
 * cards that were handed over.
 */
function newestCode(boards: Board[], squares: Square[]): string | null {
  const chain = mainLineage(boards, squares);
  return chain[chain.length - 1]?.couple_code ?? null;
}

/** Signed links wear out after a week; a fresh set is fetched once a day. */
const RESIGN_AFTER_MS = 24 * 60 * 60 * 1000;
let urlsSignedAt = 0;

/**
 * Signed links for every stored file. Links that are already known are kept (signing
 * is a server round trip), unless they are getting old or `force` is set.
 */
async function signPhotos(photos: Photo[], known: Record<string, string>, force = false): Promise<Record<string, string>> {
  const paths = photos.flatMap((p) => (p.thumb_path ? [p.storage_path, p.thumb_path] : [p.storage_path]));
  if (paths.length === 0) return {};
  const stale = force || Date.now() - urlsSignedAt > RESIGN_AFTER_MS;
  const wanted = stale ? paths : paths.filter((path) => !known[path]);
  const kept: Record<string, string> = {};
  for (const path of paths) if (known[path]) kept[path] = known[path];
  if (wanted.length === 0) return kept;
  try {
    const fresh = await api.signPhotoUrls(wanted);
    if (stale) urlsSignedAt = Date.now();
    return { ...kept, ...fresh };
  } catch {
    // Offline or a storage hiccup: keep whatever links are already known.
    return kept;
  }
}

/** Keeps the old array when nothing in it changed, so screens do not re-render for nothing. */
function keepIfSame<T>(previous: T[], next: T[]): T[] {
  if (previous.length !== next.length) return next;
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}

function keepRecordIfSame(previous: Record<string, string>, next: Record<string, string>): Record<string, string> {
  const a = Object.keys(previous);
  const b = Object.keys(next);
  if (a.length !== b.length) return next;
  for (const key of b) if (previous[key] !== next[key]) return next;
  return previous;
}

// ------------------------------------------------------------------ who is holding the phone

// "Play it on this phone" hands the giver's phone to the other person. Until it is taken
// back the app treats it as theirs, so the giver's sealed squares stay sealed. It lasts
// as long as the app stays open (a reload included), never longer.
const GUEST_KEY = 'datebingo.guest';

function readGuest(): Persona | null {
  try {
    const value = sessionStorage.getItem(GUEST_KEY);
    return value === 'a' || value === 'b' ? value : null;
  } catch {
    return null;
  }
}

function writeGuest(persona: Persona | null): void {
  try {
    if (persona) sessionStorage.setItem(GUEST_KEY, persona);
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {
    // It still holds for as long as this page lives.
  }
}

// ------------------------------------------------------------------ the store

export const useCard = create<CardState>()(
  persist(
    (set, get) => {
      /** Fetches everything and swaps it in. Returns what was there before. */
      async function load(options: { freshLinks?: boolean } = {}): Promise<{ before: Square[] }> {
        let data: api.CardData;
        let photoUrls: Record<string, string>;
        let asked: number;
        let round = 0;
        do {
          asked = confirmed;
          data = await api.fetchCards();
          photoUrls = await signPhotos(data.photos, get().photoUrls, options.freshLinks === true && round === 0);
          round += 1;
          // A save confirmed while these rows were on their way may not be in them.
        } while (asked !== confirmed && round < 3);

        const current = get();
        const openedHere = usePrefs.getState().openedUnsent;
        /** The row to show: the fetched one, unless this phone already has a later save of it. */
        const newest = <T extends { updated_at: string }>(mine: T | undefined, fetched: T): T =>
          mine && savedAfter(mine.updated_at, fetched.updated_at) ? mine : fetched;

        const boards = data.boards.map((b) => {
          const row = newest(
            current.boards.find((mine) => mine.id === b.id),
            b,
          );
          const openedAt = row.opened_at ?? openedHere[b.id] ?? null;
          return { ...row, ...(boardWrites.pending(b.id) ?? {}), opened_at: openedAt };
        });
        const mySquares = new Map(current.squares.map((s) => [s.id, s]));
        const squares = withPendingEdits(data.squares.map((s) => newest(mySquares.get(s.id), s)));
        const prizes = data.prizes.map((p) => ({
          ...newest(
            current.prizes.find((mine) => samePrize(mine, p.board_id, p.rung)),
            p,
          ),
          ...(prizeWrites.pending(prizeKey(p.board_id, p.rung)) ?? {}),
        }));
        // An envelope written for the first time a moment ago is not in the fetched rows yet.
        for (const mine of current.prizes) {
          if (prizeWrites.pending(prizeKey(mine.board_id, mine.rung)) && !prizes.some((p) => samePrize(p, mine.board_id, mine.rung))) {
            prizes.push(mine);
          }
        }

        const before = current.squares;
        set({
          boards: keepIfSame(current.boards, boards),
          squares: keepIfSame(current.squares, squares),
          photos: keepIfSame(current.photos, data.photos),
          members: keepIfSame(current.members, data.members),
          prizes: keepIfSame(current.prizes, prizes),
          photoUrls: keepRecordIfSame(current.photoUrls, photoUrls),
          schemaReady: data.schemaReady,
          offline: false,
          syncedAt: Date.now(),
        });
        return { before };
      }

      /**
       * Lays rows the server just sent back over the squares on screen. This phone's own
       * edits are already showing, so anything that still changes was done on the other
       * phone, and is announced as theirs.
       */
      function applySquares(rows: Square[]): void {
        const byId = new Map(rows.map((row) => [row.id, row]));
        const before = get().squares;
        const after = withPendingEdits(
          before.map((s) => {
            const row = byId.get(s.id);
            return row && !savedAfter(s.updated_at, row.updated_at) ? row : s;
          }),
        );
        set({ squares: keepIfSame(before, after) });
        announceChanges(before, get().squares, get().boards, 'them');
        rememberSeen(get().squares, get().boards);
      }

      function activeBoard(): Board | null {
        const { boards, squares } = get();
        return pickActiveBoard(boards, squares, usePrefs.getState().activeBoardId);
      }

      function persistCookie(): void {
        const { boards, squares, members, userId } = get();
        const code = newestCode(boards, squares);
        if (!code) return;
        const board = activeBoard();
        const persona = personaOn(members, userId, board?.id) ?? usePrefs.getState().personaHint;
        void api.rememberCard(code, persona);
      }

      /**
       * Tells the card whose phone this is, from an invitation link or what the phone
       * remembered. It only fills a blank: a phone that has already said whose it is
       * keeps its answer (so opening your own invitation link to test it does not turn
       * your phone into your partner's). Changing it on purpose is setPersona().
       */
      async function applyPersona(persona: Persona | null | undefined): Promise<void> {
        const board = activeBoard();
        if (!board) return;
        const current = personaOn(get().members, get().userId, board.id);
        if (current) {
          usePrefs.getState().setPersonaHint(current);
          return;
        }
        if (!persona) return;
        usePrefs.getState().setPersonaHint(persona);
        try {
          await api.setMyPersona(board.id, persona);
          set((s) => ({
            members: s.members.map((m) => (m.user_id === s.userId ? { ...m, persona } : m)),
          }));
        } catch {
          // Not fatal: the phone asks again when it matters.
        }
      }

      /**
       * Makes sure there is a live sign-in before anything is asked of the server. If the
       * old one is gone for good, the phone signs in afresh and gets back on its card with
       * the code. Returns true when it had to.
       */
      async function ensureSignedIn(): Promise<boolean> {
        const existing = await api.currentUserId();
        if (existing) {
          if (existing !== get().userId) set({ userId: existing });
          return false;
        }
        const code = newestCode(get().boards, get().squares);
        const userId = await api.signInThisPhone();
        set({ userId });
        if (code) await api.joinCard(code);
        return true;
      }

      /** Sends a change that is already on screen and written down in the outbox. */
      async function sendSquare(squareId: string, patch: SquarePatch): Promise<void> {
        set((s) => ({ saving: s.saving + 1 }));
        try {
          const saved = await squareWrites.push(squareId, patch);
          applySquares([saved]);
          // The line works again: anything left from before can follow.
          if (get().offline) void get().refresh({ quiet: true });
          else if (stuck.size > 0) void get().flushOutbox();
        } catch (error) {
          const failure = toDataError(error, "Couldn't save that. Check your connection and try again.");
          if (!isRefusal(failure)) {
            // Not now is not no: the edit stays on screen and in the outbox, and goes out
            // as soon as the server can be reached.
            if (outbox[squareId]) stuck.add(squareId);
            sayUnsent();
            if (failure.kind === 'offline') set({ offline: true });
            if (failure.kind === 'signed-out') void get().refresh({ quiet: true });
            return;
          }
          // Refused for good. Go back to what the server had, unless a newer edit has
          // replaced the field since.
          const pending = squareWrites.pending(squareId) ?? {};
          const base = outbox[squareId]?.base ?? {};
          const fields = (Object.keys(patch) as Array<keyof SquarePatch>).filter((key) => !(key in pending));
          setOutbox(dropFields(outbox, squareId, fields));
          const stateBefore = get().squares;
          set((s) => {
            const current = s.squares.find((sq) => sq.id === squareId);
            if (!current) return {};
            const reverted = { ...current };
            for (const key of fields) if (key in base) (reverted as Record<string, unknown>)[key] = base[key];
            return { squares: replaceById(s.squares, reverted) };
          });
          announceChanges(stateBefore, get().squares, get().boards, 'me');
          rememberSeen(get().squares, get().boards);
          void get().refresh({ quiet: true });
          throw failure;
        } finally {
          set((s) => ({ saving: Math.max(0, s.saving - 1) }));
        }
      }

      /** The next blank square on a card nobody is writing in, after the given one. */
      function nextBlank(after: Square): Square | null {
        const { squares } = get();
        const me = personaNow(get(), after.board_id);
        const free = blankSquares(squaresOf(squares, after.board_id)).filter(
          (s) => s.id !== after.id && !outbox[s.id] && writingHere(s, me, Date.now()) === null,
        );
        return free.find((s) => s.position > after.position) ?? free[0] ?? null;
      }

      /**
       * One round of sending what is waiting: edits that did not get through, and new
       * ideas whose writer has just finished. What the server holds now decides what each
       * of them may still change.
       */
      async function flushOnce(): Promise<void> {
        const ids = [...new Set([...finished, ...stuck])].filter(
          (id) => !held.has(id) && (finished.has(id) || squareWrites.pending(id) === null),
        );
        if (ids.length === 0) return;
        /** Words this phone wrote that gave way to the other phone's, by square. */
        const gaveWay = new Map<string, SquarePatch>();
        const moved: Square[] = [];
        let refused: DataError | null = null;
        try {
          const rows = new Map((await api.fetchSquares(ids)).map((row) => [row.id, row]));
          for (const id of ids) {
            const entry = outbox[id];
            const row = rows.get(id);
            const allFields = Object.keys(entry?.patch ?? {}) as Array<keyof SquarePatch>;
            // Settled by another save in the meantime, or being written on again.
            if (!entry || held.has(id)) {
              finished.delete(id);
              continue;
            }
            if (!row) {
              // The square is on none of this phone's cards any more.
              if (!get().squares.some((s) => s.id === id)) setOutbox(dropFields(outbox, id, allFields));
              finished.delete(id);
              continue;
            }

            const { send, overtaken } = resolveEdit(entry, row);
            const wasBlank = String(entry.base.title ?? '').trim() === '';
            const home = wasBlank && overtaken.includes('title') && (entry.patch.title ?? '').trim() !== '' ? nextBlank(row) : null;
            if (home) {
              // Both wrote a new idea in the same blank square. Neither is lost: the one
              // that came second takes the next blank square.
              const idea: SquarePatch = { ...entry.patch };
              if (entry.statusFollowsTitle) delete idea.status;
              setOutbox(dropFields(outbox, id, allFields));
              finished.delete(id);
              applySquares([row]);
              moved.push(home);
              await get().patchSquare(home.id, idea);
              continue;
            }

            const words = overtaken.filter((key) => WORDS.includes(key));
            if (words.length > 0) gaveWay.set(id, Object.fromEntries(words.map((key) => [key, entry.patch[key]])) as SquarePatch);
            const sending = Object.keys(send) as Array<keyof SquarePatch>;
            setOutbox(dropFields(outbox, id, allFields.filter((key) => !sending.includes(key))));
            if (sending.length === 0) {
              finished.delete(id);
              applySquares([row]);
              continue;
            }
            try {
              const saved = await squareWrites.push(id, send);
              finished.delete(id);
              applySquares([saved]);
            } catch (error) {
              if (!isRefusal(error)) throw error;
              refused = toDataError(error, "A change you made earlier couldn't be saved.");
              setOutbox(dropFields(outbox, id, sending));
              finished.delete(id);
              applySquares([row]);
            }
          }
        } catch (error) {
          // No way through just now. Everything not crossed off is kept for the next try.
          for (const id of finished) if (outbox[id]) stuck.add(id);
          finished.clear();
          if (toDataError(error, '').kind === 'offline') set({ offline: true });
        } finally {
          sayUnsent();
        }

        if (refused) notify.error(refused);
        for (const home of moved) {
          notify.info(`You both wrote in the same square. Yours is on ${callNumber(home.board_id, home.position).label} now.`);
        }
        if (gaveWay.size > 0) {
          const [firstId] = gaveWay.keys();
          const board = get().boards.find((b) => b.id === get().squares.find((s) => s.id === firstId)?.board_id);
          const me = board ? personaNow(get(), board.id) : null;
          const whose = board && me ? `${personaName(board, otherPersona(me))}'s` : "The other phone's";
          const what = gaveWay.size === 1 ? 'the same square' : `the same ${numberWord(gaveWay.size)} squares`;
          notify.offer(`You both changed ${what}. ${whose} words are on the card.`, 'Use mine', () => {
            for (const [id, words] of gaveWay) void get().patchSquare(id, words).catch((error) => notify.error(error));
          });
        }
      }

      /** Tells the server about cards first opened on this phone, if it does not know yet. */
      async function sendOpened(): Promise<void> {
        for (const boardId of Object.keys(usePrefs.getState().openedUnsent)) {
          try {
            await api.markCardOpened(boardId);
            confirmed += 1;
          } catch (error) {
            // No connection, a server having a bad minute: next time.
            if (toDataError(error, '').kind !== 'forbidden') return;
          }
          usePrefs.getState().forgetOpened(boardId);
        }
      }

      return {
        phase: 'starting',
        notice: null,
        errorMessage: null,
        offline: false,
        schemaReady: true,
        userId: null,
        boards: [],
        squares: [],
        photos: [],
        members: [],
        prizes: [],
        photoUrls: {},
        syncedAt: null,
        saving: 0,
        unsent: stuck.size,
        guest: readGuest(),
        personaFromLink: null,

        start: () => {
          if (startPromise) return startPromise;
          const invitation = pendingInvitation();
          const invited = invitation?.from === 'link';

          // A weak signal must not keep a card the phone already has off the screen: after
          // a moment the last saved copy is shown, and this carries on behind it.
          const patience = invited ? SAVED_COPY_AFTER_INVITED_MS : SAVED_COPY_AFTER_MS;
          const timers = [
            setTimeout(() => {
              if (get().phase === 'starting' && get().boards.length > 0) set({ phase: 'ready' });
            }, patience),
            setTimeout(() => {
              if (get().phase === 'ready') set({ offline: true });
            }, patience + SAY_OFFLINE_AFTER_MS),
          ];

          startPromise = (async () => {
            let notice: string | null = null;
            try {
              // An invitation link is a new decision. Without one, a phone that was taken
              // off the card stays off it.
              if (invited) clearLeft();
              const left = leftCodes();
              if (left) void api.forgetCard();

              let userId = await api.currentUserId();
              let persona = invitation?.persona ?? null;
              let joinedId: string | null = null;
              // Read now: loading replaces the saved copy.
              const savedCode = newestCode(get().boards, get().squares);

              /** False when the code matches no card. Anything else that goes wrong is thrown. */
              const join = async (code: string): Promise<boolean> => {
                if (!userId) userId = await api.signInThisPhone();
                set({ userId });
                try {
                  joinedId = await api.joinCard(code);
                  return true;
                } catch (error) {
                  const e = toDataError(error, "Couldn't join the card.");
                  if (e.kind === 'offline' || e.kind === 'signed-out' || e.kind === 'unknown') throw e;
                  if (invited && code === invitation?.code) notice = e.message;
                  return false;
                }
              };

              if (invited && invitation) {
                await join(invitation.code);
                // Used, or no use: either way it has had its answer. (No answer, for want
                // of a connection, has thrown by now, and it is kept for the next try.)
                clearPendingInvitation();
              }

              // The ways back onto a card this phone was on before: the last copy saved on
              // it, the start address of the Home Screen app, and the cookie.
              const tried = new Set<string>(invited && invitation ? [invitation.code] : []);
              const findWayBack = async (): Promise<boolean> => {
                const known = [savedCode, invitation?.from === 'start' && !left?.includes(invitation.code) ? invitation.code : null];
                for (const code of known) {
                  if (!code || tried.has(code)) continue;
                  tried.add(code);
                  if (await join(code)) return true;
                }
                if (left) return false;
                const remembered = await api.recallCard();
                if (!remembered.code || tried.has(remembered.code)) return false;
                tried.add(remembered.code);
                persona = persona ?? remembered.persona;
                return join(remembered.code);
              };

              if (!userId && !(await findWayBack()) && !userId) {
                clearPendingInvitation();
                set({ phase: 'welcome', notice: null, userId: null, boards: [], squares: [], photos: [], members: [], prizes: [], photoUrls: {} });
                return;
              }
              set({ userId });

              // Edits left over from last time go out first, so the card appears settled.
              if (stuck.size > 0) await get().flushOutbox();
              await load({ freshLinks: true });
              // Signed in, but the sign-in is on no card.
              if (get().boards.length === 0 && (await findWayBack())) await load();

              if (get().boards.length === 0) {
                clearPendingInvitation();
                set({ phase: 'welcome', notice });
                return;
              }

              if (invited && joinedId) {
                const chain = lineageOf(get().boards, joinedId);
                const newest = chain[chain.length - 1];
                if (newest) usePrefs.getState().setActiveBoard(newest.id);
              }
              const said = personaOn(get().members, get().userId, activeBoard()?.id) ?? usePrefs.getState().personaHint;
              await applyPersona(persona ?? usePrefs.getState().personaHint);
              set({ personaFromLink: invited && said === null ? persona : null });
              const board = activeBoard();
              if (board) usePrefs.getState().setActiveBoard(board.id);
              clearPendingInvitation();
              set({ phase: 'ready', notice, errorMessage: null });
              persistCookie();
              announceWhileAway(get().squares, get().boards);
              rememberSeen(get().squares, get().boards);
              void sendOpened();
            } catch (error) {
              const e = toDataError(error, "Couldn't load your card.");
              // Show the last saved copy if there is one; it is better than an empty screen.
              if (get().boards.length > 0) {
                set({ phase: 'ready', offline: true, notice: null, errorMessage: null });
              } else {
                set({ phase: 'error', errorMessage: e.message });
              }
            } finally {
              for (const timer of timers) clearTimeout(timer);
              startPromise = null;
            }
          })();
          return startPromise;
        },

        refresh: (options) => {
          // Starting ends with a fresh load; an invitation still waiting to be used starts over.
          const starting = startPromise ?? (pendingInvitation() && get().phase === 'ready' ? get().start() : null);
          if (starting) {
            return starting.then(() => {
              if (!options?.quiet && get().offline) {
                throw new DataError('offline', "Couldn't reach the card. Check your signal and try again.");
              }
            });
          }
          if (refreshPromise) {
            // Whatever asked for this may have happened after the rows were read.
            refreshAgain = true;
            return refreshPromise;
          }
          refreshPromise = (async () => {
            try {
              do {
                refreshAgain = false;
                if (get().phase !== 'ready') return;
                const rejoined = await ensureSignedIn();
                await sendOpened();
                if (stuck.size > 0) await get().flushOutbox();
                const codeBefore = newestCode(get().boards, get().squares);
                const { before } = await load();
                if (get().boards.length === 0) {
                  set({ phase: 'welcome', notice: 'This phone is no longer on a card.' });
                  return;
                }
                if (rejoined) await applyPersona(usePrefs.getState().personaHint);
                announceChanges(before, get().squares, get().boards, 'them');
                rememberSeen(get().squares, get().boards);
                // A new code, or a new card: remember the one that leads back here now.
                if (rejoined || newestCode(get().boards, get().squares) !== codeBefore) persistCookie();
              } while (refreshAgain);
            } catch (error) {
              const e = toDataError(error, "Couldn't refresh the card.");
              if (e.kind === 'offline') set({ offline: true });
              if (!options?.quiet) throw e;
            } finally {
              refreshPromise = null;
              refreshAgain = false;
            }
          })();
          return refreshPromise;
        },

        createCard: async ({ personA, personB, year, persona }) => {
          const userId = await api.signInThisPhone();
          set({ userId });
          const boardId = await api.createCard({ personA, personB, year });
          clearLeft();
          clearPendingInvitation();
          await load();
          usePrefs.getState().setActiveBoard(boardId);
          // Nobody is opening this card as a gift: go straight to it.
          usePrefs.getState().markOpeningSeen(boardId);
          await applyPersona(persona);
          set({ phase: 'ready', notice: null, errorMessage: null });
          persistCookie();
          rememberSeen(get().squares, get().boards);
        },

        joinCard: async (code, persona) => {
          const userId = await api.signInThisPhone();
          set({ userId });
          const joinedId = await api.joinCard(code);
          clearLeft();
          clearPendingInvitation();
          await load();
          const { boards } = get();
          const chain = lineageOf(boards, joinedId);
          const newest = chain[chain.length - 1];
          if (newest) usePrefs.getState().setActiveBoard(newest.id);
          await applyPersona(persona);
          set({ phase: 'ready', notice: null, errorMessage: null });
          persistCookie();
          rememberSeen(get().squares, get().boards);
        },

        startNextYear: async (fromBoardId, carry, asGift) => {
          const newId = await api.startNextYear(fromBoardId, carry, asGift);
          await load();
          usePrefs.getState().setActiveBoard(newId);
          // The person who made the card does not get it revealed to them.
          usePrefs.getState().markOpeningSeen(newId);
          rememberSeen(get().squares, get().boards);
          // From now on the code worth remembering is the new card's own: before it is
          // given, nothing else leads back to it.
          persistCookie();
          return newId;
        },

        claimPrepared: async (fromBoardId) => {
          const newId = await api.claimPreparedCard(fromBoardId);
          await load();
          usePrefs.getState().setActiveBoard(newId);
          usePrefs.getState().markOpeningSeen(newId);
          rememberSeen(get().squares, get().boards);
          persistCookie();
          return newId;
        },

        giveCard: async (boardId) => {
          const releasedAt = await api.giveCard(boardId);
          confirmed += 1;
          set((s) => ({
            boards: s.boards.map((b) => (b.id === boardId ? { ...b, released_at: b.released_at ?? releasedAt } : b)),
          }));
          persistCookie();
          void get().refresh({ quiet: true });
        },

        markOpened: async (boardId) => {
          const board = get().boards.find((b) => b.id === boardId);
          if (!board || board.opened_at) return;
          const at = new Date().toISOString();
          set((s) => ({ boards: s.boards.map((b) => (b.id === boardId ? { ...b, opened_at: at } : b)) }));
          // Remembered until the server knows: a card opened without a connection must not
          // open again, as if for the first time, on the same person's other phone.
          usePrefs.getState().rememberOpened(boardId, at);
          await sendOpened();
        },

        setPersona: async (boardId, persona) => {
          get().takePhoneBack();
          set({ personaFromLink: null });
          usePrefs.getState().setPersonaHint(persona);
          const previous = get().members;
          set((s) => ({ members: s.members.map((m) => (m.user_id === s.userId ? { ...m, persona } : m)) }));
          try {
            await api.setMyPersona(boardId, persona);
            persistCookie();
          } catch (error) {
            set({ members: previous });
            throw toDataError(error, "Couldn't save whose phone this is.");
          }
        },

        lendPhone: (persona) => {
          writeGuest(persona);
          set({ guest: persona });
        },

        takePhoneBack: () => {
          if (get().guest === null) return;
          writeGuest(null);
          set({ guest: null });
        },

        patchBoard: async (boardId, patch) => {
          const before = get().boards.find((b) => b.id === boardId);
          if (!before) return;
          set((s) => ({ boards: replaceById(s.boards, { ...before, ...patch }), saving: s.saving + 1 }));
          try {
            const saved = await boardWrites.push(boardId, patch);
            // Newer unsent edits stay on top of what the server just confirmed.
            set((s) => {
              const mine = s.boards.find((b) => b.id === boardId);
              const row = mine && savedAfter(mine.updated_at, saved.updated_at) ? mine : { ...saved, opened_at: saved.opened_at ?? mine?.opened_at ?? null };
              return { boards: replaceById(s.boards, { ...row, ...(boardWrites.pending(boardId) ?? {}) }) };
            });
          } catch (error) {
            // Put back only the fields this save touched, unless a newer edit has replaced them.
            const pending = boardWrites.pending(boardId) ?? {};
            set((s) => {
              const current = s.boards.find((b) => b.id === boardId);
              if (!current) return {};
              const reverted = { ...current };
              for (const key of Object.keys(patch) as Array<keyof BoardPatch>) {
                if (key in pending) continue;
                (reverted as Record<string, unknown>)[key] = before[key];
              }
              return { boards: replaceById(s.boards, reverted) };
            });
            throw toDataError(error, "Couldn't save that. Check your connection and try again.");
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        patchSquare: async (squareId, rawPatch, options) => {
          const before = get().squares.find((s) => s.id === squareId);
          if (!before) return;
          let patch = normalisePatch(before, rawPatch);
          const squaresBefore = get().squares;
          set((s) => ({ squares: replaceById(s.squares, { ...before, ...patch }) }));
          announceChanges(squaresBefore, get().squares, get().boards, 'me');
          rememberSeen(get().squares, get().boards);
          // Written down before it is sent, so nothing typed is ever only in the air.
          setOutbox(addEdit(outbox, squareId, patch, before, rawPatch));

          if (options?.hold) {
            held.add(squareId);
            return;
          }
          // Whatever was held back goes out together with this.
          if (held.delete(squareId)) patch = outbox[squareId]?.patch ?? patch;
          await sendSquare(squareId, patch);
        },

        release: async (squareId) => {
          if (!held.delete(squareId) || !outbox[squareId]) return;
          finished.add(squareId);
          await get().flushOutbox();
        },

        claimSquare: (squareId, persona) => {
          // Best effort, and never a word of what is being written.
          squareWrites
            .push(squareId, { author: persona })
            .then((row) => applySquares([row]))
            .catch(() => undefined);
        },

        flushOutbox: () => {
          flushAgain = true;
          flushPromise ??= (async () => {
            try {
              while (flushAgain) {
                flushAgain = false;
                await flushOnce();
              }
            } finally {
              flushPromise = null;
            }
          })();
          return flushPromise;
        },

        daub: async (squareId, day) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square) return;
          const patch: SquarePatch = { status: 'completed', completed_at: day ?? today() };
          // Ink on a sealed square opens it: you cannot have done a date you were not told about.
          if (square.is_surprise && !square.revealed_at) patch.revealed_at = new Date().toISOString();
          const board = get().boards.find((b) => b.id === square.board_id);
          await get().patchSquare(squareId, patch);
          if (!board) return;
          if (board.up_next_square_id === squareId) {
            await get().patchBoard(board.id, { up_next_square_id: null, up_next_at: null }).catch(() => undefined);
          }
          // Whoever the card was made for is using it: it has been opened, even if they
          // skipped the opening.
          if (board.previous_board_id && board.released_at && !board.opened_at) {
            const me = personaNow(get(), board.id);
            if (board.given_by === null || (me !== null && me !== board.given_by)) await get().markOpened(board.id);
          }
        },

        liftDaub: async (squareId, options) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square) return;
          const hasWords = square.is_free || (square.title ?? '').trim() !== '';
          const patch: SquarePatch = { status: hasWords ? 'filled' : 'empty', completed_at: null };
          // In one save, so there is no moment when the words lie open on the other phone.
          if (options?.reseal) patch.revealed_at = null;
          await get().patchSquare(squareId, patch);
        },

        unseal: async (squareId) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square || !square.is_surprise || square.revealed_at) return;
          await get().patchSquare(squareId, { revealed_at: new Date().toISOString() });
        },

        setUpNext: async (boardId, squareId) => {
          await get().patchBoard(boardId, {
            up_next_square_id: squareId,
            up_next_at: squareId ? new Date().toISOString() : null,
          });
          emit('upNext', { boardId, squareId, by: 'me' });
        },

        savePrize: async (boardId, rung, patch) => {
          const existing = get().prizes.find((p) => samePrize(p, boardId, rung));
          const optimistic: Prize = {
            board_id: boardId,
            rung,
            giver: null,
            text: null,
            sealed_at: null,
            opened_at: null,
            done_on: null,
            // Not a server time, so never mistaken for a later save than the server's.
            updated_at: '1970-01-01T00:00:00Z',
            ...existing,
            ...patch,
          };
          const key = prizeKey(boardId, rung);
          set((s) => ({ prizes: putPrize(s.prizes, optimistic), saving: s.saving + 1 }));
          try {
            const saved = await prizeWrites.push(key, patch);
            set((s) => ({ prizes: putPrize(s.prizes, { ...saved, ...(prizeWrites.pending(key) ?? {}) }) }));
          } catch (error) {
            set((s) => ({
              prizes: existing ? putPrize(s.prizes, existing) : s.prizes.filter((p) => !samePrize(p, boardId, rung)),
            }));
            throw toDataError(error, "Couldn't save the envelope. Check your connection and try again.");
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        addPhoto: async (squareId, file) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square) throw new DataError('unknown', "That square isn't on this card any more.");
          if (photosOf(get().photos, squareId).length >= MAX_PHOTOS_PER_SQUARE) {
            throw new DataError('photo-refused', `A date keeps up to ${MAX_PHOTOS_PER_SQUARE} photos. Remove one to add another.`);
          }
          const prepared = await preparePhoto(file);
          if (storageUsed(get().photos, square.board_id) + prepared.full.size + prepared.thumb.size > STORAGE_LIMIT_BYTES) {
            throw new DataError('photo-refused', "This card's photo storage is full (250 MB). Remove a few photos to add more.");
          }
          set((s) => ({ saving: s.saving + 1 }));
          try {
            const photo = await api.uploadPhoto({
              boardId: square.board_id,
              squareId,
              full: prepared.full,
              thumb: prepared.thumb,
              width: prepared.width,
              height: prepared.height,
            });
            confirmed += 1;
            let urls: Record<string, string> = {};
            try {
              urls = await api.signPhotoUrls(photo.thumb_path ? [photo.storage_path, photo.thumb_path] : [photo.storage_path]);
            } catch {
              // The next refresh signs it.
            }
            set((s) => ({
              // A refresh may have brought it already.
              photos: s.photos.some((p) => p.id === photo.id) ? s.photos : [...s.photos, photo],
              photoUrls: { ...s.photoUrls, ...urls },
            }));
            return photo;
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        removePhoto: async (photo) => {
          const without = (photos: Photo[]) => photos.filter((p) => p.id !== photo.id);
          set((s) => ({ photos: without(s.photos) }));
          try {
            await api.deletePhoto(photo);
            confirmed += 1;
            // A refresh that was under way may have put it back.
            set((s) => ({ photos: without(s.photos) }));
          } catch (error) {
            set((s) => ({ photos: s.photos.some((p) => p.id === photo.id) ? s.photos : [...s.photos, photo] }));
            throw toDataError(error, "Couldn't remove the photo. Try again.");
          }
        },

        regenerateCode: async (boardId) => {
          const code = await api.regenerateCode(boardId);
          confirmed += 1;
          await load();
          persistCookie();
          return code;
        },

        resetCard: async (boardId) => {
          const board = get().boards.find((b) => b.id === boardId);
          // Once next year's card has been started, this one is what its opening looks back
          // on. (The other person may not know there is a next one yet: say nothing of it.)
          if (!board || board.archived_at !== null || board.next_started_at !== null) {
            throw new DataError('forbidden', "This card can't be started over any more.");
          }
          await api.resetCard(boardId);
          confirmed += 1;
          await load();
          rememberSeen(get().squares, get().boards);
        },

        signOut: async () => {
          // Noted first: whatever fails after this, the phone stays off the card.
          markLeft(get().boards.map((b) => b.couple_code));
          clearPendingInvitation();
          await api.signOutThisPhone();
          held.clear();
          finished.clear();
          stuck.clear();
          setOutbox({});
          writeGuest(null);
          usePrefs.getState().forgetCards();
          try {
            // Photos kept for looking at without a connection.
            await caches.delete('photos');
          } catch {
            // No cache on this browser.
          }
          set({
            phase: 'welcome',
            notice: null,
            errorMessage: null,
            offline: false,
            userId: null,
            boards: [],
            squares: [],
            photos: [],
            members: [],
            prizes: [],
            photoUrls: {},
            syncedAt: null,
            unsent: 0,
            guest: null,
          });
        },
      };
    },
    {
      name: 'datebingo.card',
      version: 1,
      // The last good copy of the cards, so the app opens instantly and still shows
      // something without a connection.
      partialize: (s) => ({
        userId: s.userId,
        boards: s.boards,
        squares: s.squares,
        photos: s.photos,
        members: s.members,
        prizes: s.prizes,
        photoUrls: s.photoUrls,
        syncedAt: s.syncedAt,
        schemaReady: s.schemaReady,
      }),
    },
  ),
);

// ------------------------------------------------------------------ reading hooks

/** The card on screen. */
export function useActiveBoard(): Board | null {
  const boards = useCard((s) => s.boards);
  const squares = useCard((s) => s.squares);
  const remembered = usePrefs((s) => s.activeBoardId);
  return useMemo(() => pickActiveBoard(boards, squares, remembered), [boards, squares, remembered]);
}

/** A card's 25 squares in order. */
export function useSquares(boardId: string | null | undefined): Square[] {
  const squares = useCard((s) => s.squares);
  return useMemo(() => squaresOf(squares, boardId), [squares, boardId]);
}

export function useSquare(squareId: string | null | undefined): Square | null {
  return useCard((s) => (squareId ? (s.squares.find((sq) => sq.id === squareId) ?? null) : null));
}

export function useBoard(boardId: string | null | undefined): Board | null {
  return useCard((s) => (boardId ? (s.boards.find((b) => b.id === boardId) ?? null) : null));
}

export function useSquarePhotos(squareId: string | null | undefined): Photo[] {
  const photos = useCard((s) => s.photos);
  return useMemo(() => photosOf(photos, squareId), [photos, squareId]);
}

/** Every photo record on a card. */
export function useBoardPhotos(boardId: string | null | undefined): Photo[] {
  const photos = useCard((s) => s.photos);
  return useMemo(() => (boardId ? photos.filter((p) => p.board_id === boardId) : []), [photos, boardId]);
}

/**
 * Which of the two people is using this phone right now, on the given card: the person
 * it belongs to, or the other one while they are holding it (see lendPhone). Everything
 * the screens show or write goes by this.
 */
export function personaNow(state: Pick<CardState, 'members' | 'userId' | 'guest'>, boardId: string | null | undefined): Persona | null {
  return state.guest ?? personaOn(state.members, state.userId, boardId);
}

/** personaNow for a component, on the given card (or the active one). */
export function useMyPersona(boardId?: string | null): Persona | null {
  const active = useActiveBoard();
  const members = useCard((s) => s.members);
  const userId = useCard((s) => s.userId);
  const guest = useCard((s) => s.guest);
  return personaNow({ members, userId, guest }, boardId ?? active?.id);
}

/** A signed link for a stored file, or undefined while it is not known. */
export function usePhotoUrl(path: string | null | undefined): string | undefined {
  return useCard((s) => (path ? s.photoUrls[path] : undefined));
}

/** Members of a card, for "is the other person on it yet". */
export function useMembers(boardId: string | null | undefined): Member[] {
  const members = useCard((s) => s.members);
  return useMemo(() => (boardId ? members.filter((m) => m.board_id === boardId) : []), [members, boardId]);
}

/** A card's envelopes (only the ones someone has written). */
export function usePrizes(boardId: string | null | undefined): Prize[] {
  const prizes = useCard((s) => s.prizes);
  return useMemo(() => (boardId ? prizes.filter((p) => p.board_id === boardId) : []), [prizes, boardId]);
}

/** For non-React callers and tests. */
export function waitForSaves(): Promise<void> {
  return squareWrites.idle();
}
