// The card store: everything the screens know about the couple's cards, and every
// way of changing them.
//
// Saves are optimistic: the screen changes at once, the server follows, and a failed
// save puts things back and says so. The server's rows are the truth; live updates
// only tell the store to fetch them again (see src/data/live.ts).
import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as api from '@/data/api';
import { DataError, toDataError } from '@/data/errors';
import { preparePhoto } from '@/data/photoPrep';
import { completedLines, completedPositions, isBlackout, newlyCompletedLines } from '@/lib/bingo';
import { emit } from '@/lib/bus';
import {
  MAX_PHOTOS_PER_SQUARE,
  STORAGE_LIMIT_BYTES,
  lineageOf,
  mainLineage,
  personaOn,
  photosOf,
  pickActiveBoard,
  squaresOf,
  storageUsed,
} from '@/lib/cards';
import { today } from '@/lib/dates';
import { readInvitation, stripInvitation } from '@/lib/links';
import { WriteQueue } from '@/lib/writeQueue';
import type {
  Board,
  BoardPatch,
  CarryItem,
  Member,
  Persona,
  Photo,
  Prize,
  PrizePatch,
  PrizeRung,
  Square,
  SquarePatch,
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
  /** Squares with edits made without a connection, waiting to be sent. */
  unsent: number;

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
  patchBoard: (boardId: string, patch: BoardPatch) => Promise<void>;
  patchSquare: (squareId: string, patch: SquarePatch) => Promise<void>;
  /** Mark a date as done. `day` is a local calendar day, today by default. */
  daub: (squareId: string, day?: string) => Promise<void>;
  /** Undo a daub. Notes, lines and photos stay. */
  liftDaub: (squareId: string) => Promise<void>;
  /** Open a sealed square. */
  unseal: (squareId: string) => Promise<void>;
  setUpNext: (boardId: string, squareId: string | null) => Promise<void>;
  /** Write, seal, open or tick off an envelope. */
  savePrize: (boardId: string, rung: PrizeRung, patch: PrizePatch) => Promise<void>;
  addPhoto: (squareId: string, file: Blob) => Promise<Photo>;
  removePhoto: (photo: Photo) => Promise<void>;
  regenerateCode: (boardId: string) => Promise<string>;
  resetCard: (boardId: string) => Promise<void>;
  /** Sends edits that were made without a connection. Safe to call any time. */
  flushOutbox: () => Promise<void>;
  signOut: () => Promise<void>;
}

// ------------------------------------------------------------------ helpers

const squareWrites = new WriteQueue<SquarePatch, Square>((id, patch) => api.updateSquare(id, patch));
const boardWrites = new WriteQueue<BoardPatch, Board>((id, patch) => api.updateBoard(id, patch));

let startPromise: Promise<void> | null = null;
let refreshPromise: Promise<void> | null = null;
let flushPromise: Promise<void> | null = null;

// Edits made with no connection. They stay on the screen, are kept here across app
// restarts, and are sent as soon as the server can be reached again.
const OUTBOX_KEY = 'datebingo.outbox';
type Outbox = Record<string, SquarePatch>;

function readOutbox(): Outbox {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Outbox) : {};
  } catch {
    return {};
  }
}

function writeOutbox(outbox: Outbox): void {
  try {
    if (Object.keys(outbox).length === 0) localStorage.removeItem(OUTBOX_KEY);
    else localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
  } catch {
    // Storage full or unavailable: the edit still shows until the app is closed.
  }
}

let outbox: Outbox = typeof localStorage === 'undefined' ? {} : readOutbox();

function addToOutbox(squareId: string, patch: SquarePatch): void {
  outbox = { ...outbox, [squareId]: { ...(outbox[squareId] ?? {}), ...patch } };
  writeOutbox(outbox);
}

function dropFromOutbox(squareId: string, sent: SquarePatch): void {
  const waiting = outbox[squareId];
  if (!waiting) return;
  // Only forget fields that were not edited again while the request was on its way.
  const rest: SquarePatch = {};
  for (const key of Object.keys(waiting) as Array<keyof SquarePatch>) {
    if (!(key in sent) || JSON.stringify(waiting[key]) !== JSON.stringify(sent[key])) {
      (rest as Record<string, unknown>)[key] = waiting[key];
    }
  }
  const next = { ...outbox };
  if (Object.keys(rest).length === 0) delete next[squareId];
  else next[squareId] = rest;
  outbox = next;
  writeOutbox(outbox);
}

/** A newer edit to these fields has been saved: an older one waiting in the outbox is void. */
function supersedeInOutbox(squareId: string, saved: SquarePatch): void {
  const waiting = outbox[squareId];
  if (!waiting) return;
  const rest: SquarePatch = {};
  for (const key of Object.keys(waiting) as Array<keyof SquarePatch>) {
    if (!(key in saved)) (rest as Record<string, unknown>)[key] = waiting[key];
  }
  const next = { ...outbox };
  if (Object.keys(rest).length === 0) delete next[squareId];
  else next[squareId] = rest;
  outbox = next;
  writeOutbox(outbox);
}

function replaceById<T extends { id: string }>(items: T[], next: T): T[] {
  return items.map((item) => (item.id === next.id ? next : item));
}

/** Server rows with this phone's unsent edits laid back on top. */
function withPendingEdits(squares: Square[]): Square[] {
  return squares.map((s) => {
    const waiting = outbox[s.id];
    const pending = squareWrites.pending(s.id);
    return waiting || pending ? { ...s, ...(waiting ?? {}), ...(pending ?? {}) } : s;
  });
}

/** Keeps status in step with the title: an idea with words is "filled", without is "empty". */
function normalisePatch(square: Square, patch: SquarePatch): SquarePatch {
  const next: SquarePatch = { ...patch };
  if ('title' in next) {
    const title = (next.title ?? '').trim();
    if (square.is_free && title === '') next.title = 'Free space';
    const finalStatus = next.status ?? square.status;
    if (finalStatus !== 'completed') {
      next.status = square.is_free || title !== '' ? 'filled' : 'empty';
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

// ------------------------------------------------------------------ the store

export const useCard = create<CardState>()(
  persist(
    (set, get) => {
      /** Fetches everything and swaps it in. Returns what was there before. */
      async function load(options: { freshLinks?: boolean } = {}): Promise<{ before: Square[] }> {
        const data = await api.fetchCards();
        const before = get().squares;
        const photoUrls = await signPhotos(data.photos, get().photoUrls, options.freshLinks);
        const current = get();
        set({
          boards: keepIfSame(
            current.boards,
            data.boards.map((b) => {
              const pending = boardWrites.pending(b.id);
              return pending ? { ...b, ...pending } : b;
            }),
          ),
          squares: keepIfSame(current.squares, withPendingEdits(data.squares)),
          photos: keepIfSame(current.photos, data.photos),
          members: keepIfSame(current.members, data.members),
          prizes: keepIfSame(current.prizes, data.prizes),
          photoUrls: keepRecordIfSame(current.photoUrls, photoUrls),
          schemaReady: data.schemaReady,
          offline: false,
          syncedAt: Date.now(),
        });
        return { before };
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
        unsent: Object.keys(outbox).length,

        start: () => {
          if (startPromise) return startPromise;
          startPromise = (async () => {
            let notice: string | null = null;
            try {
              // An invitation in the address bar signs this phone in and puts it on the card.
              const invitation = typeof window !== 'undefined' ? readInvitation(window.location) : null;
              if (invitation && typeof window !== 'undefined') {
                window.history.replaceState(window.history.state, '', stripInvitation(window.location.href));
              }
              let code = invitation?.code ?? null;
              let persona = invitation?.persona ?? null;

              let userId = await api.currentUserId();

              // No session and no invitation: maybe the browser cleared its storage. The
              // server-set cookie still knows which card this browser belongs to.
              let recalled = false;
              if (!userId && !code) {
                // The sign-in is gone but the last copy of the card is still on the phone:
                // its couple code gets the phone back on.
                const cached = newestCode(get().boards, get().squares);
                if (cached) code = cached;
              }
              if (!userId && !code) {
                const remembered = await api.recallCard();
                recalled = true;
                if (remembered.code) {
                  code = remembered.code;
                  persona = persona ?? remembered.persona;
                }
              }

              if (!userId && !code) {
                set({ phase: 'welcome', notice: null, userId: null, boards: [], squares: [], photos: [], members: [], prizes: [], photoUrls: {} });
                return;
              }

              if (!userId) userId = await api.signInThisPhone();
              set({ userId });

              if (code) {
                try {
                  await api.joinCard(code);
                } catch (error) {
                  const e = toDataError(error, "Couldn't join the card.");
                  if (e.kind === 'offline') throw e;
                  // A code that no longer matches (it was regenerated) is worth saying, but
                  // the phone may still be on its card through its session.
                  notice = invitation ? e.message : null;
                }
              }

              await load({ freshLinks: true });

              // Signed in but on no card: try the remembered card once before giving up.
              if (get().boards.length === 0 && !recalled) {
                const remembered = await api.recallCard();
                if (remembered.code) {
                  try {
                    await api.joinCard(remembered.code);
                    persona = persona ?? remembered.persona;
                    await load();
                  } catch {
                    // Fall through to the welcome screen.
                  }
                }
              }

              if (get().boards.length === 0) {
                set({ phase: 'welcome', notice });
                return;
              }

              await applyPersona(persona ?? usePrefs.getState().personaHint);
              const board = activeBoard();
              if (board) usePrefs.getState().setActiveBoard(board.id);
              set({ phase: 'ready', notice, errorMessage: null });
              persistCookie();
              announceWhileAway(get().squares, get().boards);
              rememberSeen(get().squares, get().boards);
              if (Object.keys(outbox).length > 0) void get().flushOutbox();
            } catch (error) {
              const e = toDataError(error, "Couldn't load your card.");
              // Show the last saved copy if there is one; it is better than an empty screen.
              if (get().boards.length > 0) {
                set({ phase: 'ready', offline: true, notice, errorMessage: null });
              } else {
                set({ phase: 'error', errorMessage: e.message });
              }
            } finally {
              startPromise = null;
            }
          })();
          return startPromise;
        },

        refresh: (options) => {
          if (refreshPromise) return refreshPromise;
          refreshPromise = (async () => {
            try {
              if (get().phase !== 'ready') return;
              if (Object.keys(outbox).length > 0) await get().flushOutbox();
              const { before } = await load();
              announceChanges(before, get().squares, get().boards, 'them');
              rememberSeen(get().squares, get().boards);
              if (get().boards.length === 0) set({ phase: 'welcome', notice: 'This phone is no longer on a card.' });
            } catch (error) {
              const e = toDataError(error, "Couldn't refresh the card.");
              if (e.kind === 'offline') set({ offline: true });
              if (!options?.quiet) throw e;
            } finally {
              refreshPromise = null;
            }
          })();
          return refreshPromise;
        },

        createCard: async ({ personA, personB, year, persona }) => {
          const userId = await api.signInThisPhone();
          set({ userId });
          const boardId = await api.createCard({ personA, personB, year });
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
          set((s) => ({
            boards: s.boards.map((b) => (b.id === boardId ? { ...b, released_at: b.released_at ?? releasedAt } : b)),
          }));
          persistCookie();
          void get().refresh({ quiet: true });
        },

        markOpened: async (boardId) => {
          const board = get().boards.find((b) => b.id === boardId);
          if (!board || board.opened_at) return;
          set((s) => ({
            boards: s.boards.map((b) => (b.id === boardId ? { ...b, opened_at: new Date().toISOString() } : b)),
          }));
          try {
            await api.markCardOpened(boardId);
          } catch {
            // The moment is cosmetic; the card works without it.
          }
        },

        setPersona: async (boardId, persona) => {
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

        patchBoard: async (boardId, patch) => {
          const before = get().boards.find((b) => b.id === boardId);
          if (!before) return;
          set((s) => ({ boards: replaceById(s.boards, { ...before, ...patch }), saving: s.saving + 1 }));
          try {
            const saved = await boardWrites.push(boardId, patch);
            // Newer unsent edits stay on top of what the server just confirmed.
            set((s) => ({ boards: replaceById(s.boards, { ...saved, ...(boardWrites.pending(boardId) ?? {}) }) }));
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

        patchSquare: async (squareId, rawPatch) => {
          const before = get().squares.find((s) => s.id === squareId);
          if (!before) return;
          const patch = normalisePatch(before, rawPatch);
          const squaresBefore = get().squares;
          const optimistic = { ...before, ...patch };
          set((s) => ({ squares: replaceById(s.squares, optimistic), saving: s.saving + 1 }));
          announceChanges(squaresBefore, get().squares, get().boards, 'me');
          rememberSeen(get().squares, get().boards);
          try {
            const saved = await squareWrites.push(squareId, patch);
            if (outbox[squareId]) {
              supersedeInOutbox(squareId, patch);
              set({ unsent: Object.keys(outbox).length });
            }
            // Newer unsent edits stay on top of what the server just confirmed.
            const waiting = outbox[squareId];
            const pending = squareWrites.pending(squareId);
            set((s) => ({ squares: replaceById(s.squares, { ...saved, ...(waiting ?? {}), ...(pending ?? {}) }) }));
          } catch (error) {
            const failure = toDataError(error, "Couldn't save that. Check your connection and try again.");
            if (failure.kind === 'offline') {
              // No connection: keep the edit on screen and send it when there is one.
              addToOutbox(squareId, patch);
              set({ unsent: Object.keys(outbox).length, offline: true });
              return;
            }
            // Put back the fields this save touched, unless a newer edit has replaced them.
            const pending = squareWrites.pending(squareId) ?? {};
            const stateBefore = get().squares;
            set((s) => {
              const current = s.squares.find((sq) => sq.id === squareId);
              if (!current) return {};
              const reverted = { ...current };
              for (const key of Object.keys(patch) as Array<keyof SquarePatch>) {
                if (key in pending) continue;
                (reverted as Record<string, unknown>)[key] = before[key];
              }
              return { squares: replaceById(s.squares, reverted) };
            });
            announceChanges(stateBefore, get().squares, get().boards, 'me');
            rememberSeen(get().squares, get().boards);
            throw failure;
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        flushOutbox: () => {
          if (flushPromise) return flushPromise;
          flushPromise = (async () => {
            try {
              for (const squareId of Object.keys(outbox)) {
                const patch = outbox[squareId];
                if (!patch) continue;
                if (!get().squares.some((sq) => sq.id === squareId)) {
                  // The square is no longer on any of this phone's cards.
                  dropFromOutbox(squareId, patch);
                  continue;
                }
                try {
                  const saved = await squareWrites.push(squareId, patch);
                  dropFromOutbox(squareId, patch);
                  set((s) => ({ squares: replaceById(s.squares, { ...saved, ...(outbox[squareId] ?? {}), ...(squareWrites.pending(squareId) ?? {}) }) }));
                } catch (error) {
                  const failure = toDataError(error, "Couldn't save an earlier change.");
                  if (failure.kind === 'offline') break; // still no connection: try again later
                  // The server refused it for good (for example the card has since been kept):
                  // let go of the edit and show what the server has.
                  dropFromOutbox(squareId, patch);
                }
              }
            } finally {
              set({ unsent: Object.keys(outbox).length });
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
          if (board?.up_next_square_id === squareId) {
            await get().patchBoard(board.id, { up_next_square_id: null, up_next_at: null }).catch(() => undefined);
          }
        },

        liftDaub: async (squareId) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square) return;
          const hasWords = square.is_free || (square.title ?? '').trim() !== '';
          await get().patchSquare(squareId, { status: hasWords ? 'filled' : 'empty', completed_at: null });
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
          const previous = get().prizes;
          const existing = previous.find((p) => p.board_id === boardId && p.rung === rung);
          const optimistic: Prize = {
            board_id: boardId,
            rung,
            giver: null,
            text: null,
            sealed_at: null,
            opened_at: null,
            done_on: null,
            updated_at: new Date().toISOString(),
            ...existing,
            ...patch,
          };
          set((s) => ({
            prizes: existing
              ? s.prizes.map((p) => (p.board_id === boardId && p.rung === rung ? optimistic : p))
              : [...s.prizes, optimistic],
            saving: s.saving + 1,
          }));
          try {
            const saved = await api.savePrize(boardId, rung, patch);
            set((s) => ({ prizes: s.prizes.map((p) => (p.board_id === boardId && p.rung === rung ? saved : p)) }));
          } catch (error) {
            set({ prizes: previous });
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
            let urls: Record<string, string> = {};
            try {
              urls = await api.signPhotoUrls(photo.thumb_path ? [photo.storage_path, photo.thumb_path] : [photo.storage_path]);
            } catch {
              // The next refresh signs it.
            }
            set((s) => ({ photos: [...s.photos, photo], photoUrls: { ...s.photoUrls, ...urls } }));
            return photo;
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        removePhoto: async (photo) => {
          const previous = get().photos;
          set((s) => ({ photos: s.photos.filter((p) => p.id !== photo.id) }));
          try {
            await api.deletePhoto(photo);
          } catch (error) {
            set({ photos: previous });
            throw toDataError(error, "Couldn't remove the photo. Try again.");
          }
        },

        regenerateCode: async (boardId) => {
          const code = await api.regenerateCode(boardId);
          await load();
          persistCookie();
          return code;
        },

        resetCard: async (boardId) => {
          await api.resetCard(boardId);
          await load();
          rememberSeen(get().squares, get().boards);
        },

        signOut: async () => {
          await api.signOutThisPhone();
          outbox = {};
          writeOutbox(outbox);
          usePrefs.getState().setActiveBoard(null);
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

/** Which of the two people this phone is on the given card (or the active one). */
export function useMyPersona(boardId?: string | null): Persona | null {
  const active = useActiveBoard();
  const members = useCard((s) => s.members);
  const userId = useCard((s) => s.userId);
  return personaOn(members, userId, boardId ?? active?.id);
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
