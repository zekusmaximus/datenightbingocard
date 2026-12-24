// The card store: everything the screens know about the couple's cards, and every
// way of changing them.
//
// Saves are optimistic: the screen changes at once and the server follows. Edits to
// squares are also written down on the phone until the server has confirmed them
// (src/lib/outbox.ts), and photos wait there too (src/lib/photoQueue.ts), so no signal, a
// stalled request or a closed app costs nobody their words or pictures. The server's rows
// are the truth; live updates only tell the store to fetch them again (src/data/live.ts).
import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import * as api from '@/data/api';
import { DataError, isKeptRefusal, isRefusal, toDataError } from '@/data/errors';
import { preparePhoto } from '@/data/photoPrep';
import { clearStash, stashPhoto, stashedPhotos, unstashPhoto } from '@/data/photoStash';
import { parseAsides, putAside, quoteOf, takeAside, type Aside } from '@/lib/aside';
import { completedLines, completedPositions, isBlackout, newlyCompletedLines } from '@/lib/bingo';
import { emit } from '@/lib/bus';
import { callNumber } from '@/lib/callNumbers';
import {
  MAX_PHOTOS_PER_SQUARE,
  STORAGE_LIMIT_BYTES,
  WRITING_MS,
  blankSquares,
  isSealedFor,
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
import {
  NOTHING_IN_IT,
  TYPED,
  WORDS,
  addEdit,
  comeBack,
  contentOf,
  dropEntry,
  dropFields,
  forKeptCard,
  hasWords,
  ideaOf,
  isBlank,
  isClear,
  isWiped,
  markArrived,
  markHeld,
  moveEntry,
  noteSending,
  onTheOld,
  parseOutbox,
  putIdea,
  replaceEdit,
  resolveEdit,
  same,
  sameIdea,
  settleFields,
  standing,
  takesAll,
  type Move,
  type Outbox,
  type OutboxEntry,
} from '@/lib/outbox';
import { PhotoQueue, type WaitingPhoto } from '@/lib/photoQueue';
import { quietStorage } from '@/lib/quietStorage';
import { skinFor } from '@/lib/skin';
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

export interface Sentence {
  text: string;
  /** It says that something went wrong. */
  bad: boolean;
}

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
  /**
   * When the rows on this phone were asked for. Not when they came: whatever was changed
   * in between may be missing from them.
   */
  syncedAt: number | null;
  /** Photos chosen on this phone that the server does not have yet, in the order they go. */
  waitingPhotos: WaitingPhoto[];
  /** Pictures still on this phone for photos stored from it, by photo id: no need to load those again. */
  photoCopies: Record<string, string>;
  /** Words that could not go where they were written, kept until that is settled. */
  asides: Aside[];
  /** Sentences about changes that had been waiting, until this phone's owner has had them (see AsideNotices). */
  news: Sentence[];
  /** Saves in progress. */
  saving: number;
  /** Changes that did not get through and are waiting to be sent: squares with edits, and photos. */
  unsent: number;
  /** The other person, while they are the one holding this phone. */
  guest: Persona | null;
  /**
   * Set when only the invitation link says whose phone this is. The link names the
   * person it was made for, and whoever made it may be trying it out themselves.
   */
  personaFromLink: Persona | null;
  /** The app is still getting its cards: an answer to whose phone this is may come with them. */
  settling: boolean;

  start: () => Promise<void>;
  refresh: (options?: { quiet?: boolean }) => Promise<void>;
  createCard: (input: { personA: string; personB: string; year: number; persona: Persona | null }) => Promise<void>;
  joinCard: (code: string, persona?: Persona | null) => Promise<void>;
  startNextYear: (fromBoardId: string, carry: CarryItem[], asGift: boolean) => Promise<string>;
  /** Bring over a gift this person started on another phone or in another browser. */
  claimPrepared: (fromBoardId: string) => Promise<string>;
  giveCard: (boardId: string) => Promise<void>;
  markOpened: (boardId: string) => Promise<void>;
  /** Whose phone this is. Null takes the answer back: the phone asks when it next matters. */
  setPersona: (boardId: string, persona: Persona | null) => Promise<void>;
  /** The phone is handed to the other person: show and write everything as them. */
  lendPhone: (persona: Persona) => void;
  takePhoneBack: () => void;
  patchBoard: (boardId: string, patch: BoardPatch) => Promise<void>;
  /**
   * Changes a square. With `hold`, the change shows and is kept on this phone but is
   * not sent: a square still being written is nobody else's business yet. The next
   * change without `hold`, or release(), sends everything held. `seen` is what was in the
   * square when the person began, for words that took a while to type: what has come from
   * the other phone in the meantime is not written over.
   */
  patchSquare: (squareId: string, patch: SquarePatch, options?: { hold?: boolean; seen?: SquarePatch }) => Promise<void>;
  /** The writer is done: sends what was held back, unless the other phone got there first. */
  release: (squareId: string) => Promise<void>;
  /** Tells the other phone that someone is writing in this blank square, or no longer is. */
  claimSquare: (squareId: string, writing: boolean) => void;
  /** Mark a date as done. `day` is a local calendar day, today by default. */
  daub: (squareId: string, day?: string) => Promise<void>;
  /**
   * Undo a daub. Notes, lines and photos stay. With `reseal`, foil goes back over it too,
   * and with `upNext` it is up next again, unless something else is by now. `since` is when
   * the daub was made (a performance.now()), for an Undo that comes later: the date may have
   * had to go to another square in between.
   */
  liftDaub: (squareId: string, options?: { reseal?: boolean; upNext?: boolean; since?: number }) => Promise<void>;
  /** Open a sealed square. */
  unseal: (squareId: string) => Promise<void>;
  setUpNext: (boardId: string, squareId: string | null) => Promise<void>;
  /** Write, seal, open or tick off an envelope. */
  savePrize: (boardId: string, rung: PrizeRung, patch: PrizePatch) => Promise<void>;
  /** A sentence for an envelope that says `over` now. False, and nothing changed, if it says something else by then. */
  sealPrize: (boardId: string, rung: PrizeRung, patch: PrizePatch, over: string | null) => Promise<boolean>;
  /**
   * Puts a photo on a square. Resolves once it is safe on this phone; it goes to the card
   * from there by itself (see waitingPhotos). `id` is the photo's id from now on, `since`
   * when it was chosen (a performance.now()), if that was a moment ago.
   */
  addPhoto: (squareId: string, file: Blob, id?: string, since?: number) => Promise<void>;
  removePhoto: (photo: Photo) => Promise<void>;
  regenerateCode: (boardId: string) => Promise<string>;
  resetCard: (boardId: string) => Promise<void>;
  /**
   * Sends what did not get through when it was made. Safe to call any time. Resolves when
   * the edits have had their try; `unsent` then says whether anything still waits.
   */
  flushOutbox: () => Promise<void>;
  /** The person's answer about words that were put aside: `act` puts theirs back, otherwise they are let go. */
  answerAside: (id: string, act: boolean) => void;
  /** What there is to say, taken off the list. */
  takeNews: () => Sentence[];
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

/** Goes up when the phone is taken off the card: whatever was on its way then is dropped. */
let epoch = 0;
/** Thrown where work finds that the phone was taken off the card while it was waiting. */
class OffTheCard extends Error {}
/** Thrown when a square was not as this phone last saw it anymore: nothing has been saved. */
class ChangedSince extends Error {}

/** How often a change is worked out anew while the other phone is busy in the same square. */
const MAX_ROUNDS = 3;

const OUTBOX_KEY = 'datebingo.outbox';
const ASIDE_KEY = 'datebingo.aside';

/** Edits to squares the server has not confirmed yet, written down before they are sent. */
let outbox: Outbox = parseOutbox(quietStorage.getItem(OUTBOX_KEY));

/**
 * Squares whose edits did not get through when they were made, or were left over from
 * the last time the app ran. These are what "changes waiting to be sent" counts; an
 * edit that is simply on its way is not one of them.
 */
const stuck = new Set<string>(Object.keys(outbox).filter((id) => !outbox[id].held));
/** Squares whose writer has just finished: checked against the server, then sent. */
const finished = new Set<string>();
/** Something was added to send while a round was under way: go round once more. */
let flushAgain = false;
/** "Someone is writing here" messages, sent one after the other so that the last one stands. */
let claims: Promise<void> = Promise.resolve();
/**
 * Every move of a new idea that could not stay where it was written, oldest first. What was
 * begun on its old square (a daub that is taken back, a photo still being made smaller, photos
 * left from the last time) follows it by this list: the old square is somebody else's by now.
 */
const moves: Array<{ from: string; to: string; at: number }> = [];

/**
 * Where a thing is now that was on this square at `since` (a performance.now()). Moves made
 * before that were not its own. The answer is a square, or besideAside() while there is none.
 */
function whereNow(squareId: string, since: number): string {
  return moves.reduce((here, move) => (move.from === here && move.at >= since ? move.to : here), squareId);
}

/** The square of an idea that was put up next on this phone while it was still on its way to the card. */
let putUpHere: string | null = null;

/**
 * True while a new idea is being written in this square: its form is open (or was, when
 * the app went away). The words are shown and kept on this phone, and go to the card when
 * their writer is done.
 */
export function isBeingWritten(squareId: string): boolean {
  return outbox[squareId]?.held === true;
}

function setOutbox(next: Outbox): void {
  if (next === outbox) return;
  outbox = next;
  if (Object.keys(next).length === 0) quietStorage.removeItem(OUTBOX_KEY);
  else quietStorage.setItem(OUTBOX_KEY, JSON.stringify(next));
  for (const id of [...stuck]) if (!next[id] || next[id].held) stuck.delete(id);
  sayUnsent();
}

function sayUnsent(): void {
  const { unsent, waitingPhotos } = useCard.getState();
  const now = stuck.size + waitingPhotos.filter((p) => p.state === 'waiting').length;
  if (unsent !== now) useCard.setState({ unsent: now });
}

function setAsides(next: Aside[]): void {
  if (next.length === 0) quietStorage.removeItem(ASIDE_KEY);
  else quietStorage.setItem(ASIDE_KEY, JSON.stringify(next));
  useCard.setState({ asides: next });
}

/** Photos of an idea that has no square yet wait under this name instead of a square's id. */
const besideAside = (asideId: string): string => `aside:${asideId}`;

/** Photos chosen here that the server does not have yet. */
const photoQueue = new PhotoQueue<Photo>({
  upload: (photo) => api.uploadPhoto(photo),
  onStored: (photo, { url }) => void showStored(photo, url),
  onRefused: (error) => notify.error(error, "That photo couldn’t be stored. Try another one."),
  onChange: (waitingPhotos) => {
    useCard.setState({ waitingPhotos });
    sayUnsent();
  },
  isRefusal: (error) => isOnTheCard() && error instanceof DataError && (error.kind === 'photo-refused' || error.kind === 'forbidden'),
  // A photo goes after everything else that waits for its square: the date may still have to
  // go to another one. And only for a phone that is on the card: from any other its photos
  // are turned down for good.
  mayGo: (photo) => !outbox[photo.squareId] && isOnTheCard() && useCard.getState().squares.some((s) => s.id === photo.squareId),
  stash: stashPhoto,
  unstash: unstashPhoto,
  makeUrl: (blob) => URL.createObjectURL(blob),
});
/** Photos left waiting when the app last went away are read back once. */
let stashRead: Promise<void> | null = null;

/** An idea goes to another square, or beside the card until there is one. Its photos go along. */
function noteMove(from: string, to: string): void {
  moves.push({ from, to, at: performance.now() });
  photoQueue.move(from, to);
}

/** A photo is on the card. The phone's own copy goes on showing it. */
async function showStored(photo: Photo, url: string): Promise<void> {
  confirmed += 1;
  useCard.setState((s) => ({
    // A refresh may have brought it already.
    photos: s.photos.some((p) => p.id === photo.id) ? s.photos : [...s.photos, photo],
    photoCopies: { ...s.photoCopies, [photo.id]: url },
  }));
  try {
    const urls = await api.signPhotoUrls(photo.thumb_path ? [photo.storage_path, photo.thumb_path] : [photo.storage_path]);
    useCard.setState((s) => ({ photoUrls: { ...s.photoUrls, ...urls } }));
  } catch {
    // The next refresh signs it.
  }
}

/**
 * Whether the card knows the sign-in this phone has. A new one is a stranger to the server
 * until it has joined: lists come back empty and changes are turned down, and none of that
 * says anything about the changes themselves.
 */
function isOnTheCard(): boolean {
  const id = api.signedInAs();
  return id !== null && useCard.getState().members.some((m) => m.user_id === id);
}

/** Whether a failure is the server's last word on a change, so that it may be let go. */
const isFinal = (error: unknown): boolean => isRefusal(error) && isOnTheCard();

/**
 * Counts changes the server has confirmed. Rows that were asked for before one of them
 * may come back without it; load() compares the count and asks again rather than lay
 * old rows over a fresh save.
 */
let confirmed = 0;

/** Whose phone this is, while the answer is still on its way to the server. */
let saying: { persona: Persona | null } | null = null;
/** Counts the answers to "Whose phone is this?": only the last one matters. */
let answers = 0;
/** How long a lost answer waits before it is given a second time. */
const SAY_AGAIN_MS = 600;

/** Tells the server whose phone this is. Until it knows, its rows may not say otherwise (see load). */
async function sayWhose(boardId: string, persona: Persona | null): Promise<void> {
  const said = { persona };
  saying = said;
  try {
    try {
      await api.setMyPersona(boardId, persona);
    } catch (error) {
      // One lost request must not leave a phone without a person. But not after another
      // answer: the older one would be the last to arrive.
      if (toDataError(error, '').kind !== 'offline') throw error;
      await new Promise((resolve) => setTimeout(resolve, SAY_AGAIN_MS));
      if (saying !== said) throw error;
      await api.setMyPersona(boardId, persona);
    }
    confirmed += 1;
  } finally {
    if (saying === said) saying = null;
  }
}

/**
 * What this phone still holds of a card that has to get there before the card counts as
 * opened, because nothing is taken after that: the giver's line. False when it could not.
 */
let sendFirst: (boardId: string) => Promise<boolean> = async () => true;

/** Says how that is sent. (The line is kept by the drafts, which know the store, and not the other way round.) */
export function beforeOpened(send: (boardId: string) => Promise<boolean>): void {
  sendFirst = send;
}

/**
 * Which state of a square (its updated_at) the changes on their way to it were made to.
 * The server takes them only if the square is still in that state, so nothing the other
 * phone did a moment ago is ever written over unseen.
 */
const madeTo = new Map<string, string>();

const squareWrites = new WriteQueue<SquarePatch, Square>(async (id, patch) => {
  setOutbox(onTheOld(outbox, id, (box) => noteSending(box, id, patch)));
  const row = await api.updateSquare(id, patch, madeTo.get(id) ?? '');
  if (!row) throw new ChangedSince();
  // Only this phone's own change came in between: what waits behind it can follow.
  madeTo.set(id, row.updated_at);
  setOutbox(onTheOld(outbox, id, (box) => settleFields(box, id, patch)));
  confirmed += 1;
  return row;
});

/** Sends a change to a square that this phone knows as it was at `seen`. Rejects with ChangedSince if it is not anymore. */
function pushSquare(id: string, patch: SquarePatch, seen: string): Promise<Square> {
  // While others are on their way their state counts, which is never the later one.
  if (squareWrites.pending(id) === null) madeTo.set(id, seen);
  return squareWrites.push(id, patch);
}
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

/** Which of the two people on a card goes by this name. */
function samePerson(name: string, board: Board): Persona | null {
  const plain = (text: string) => text.trim().toLowerCase();
  const found = (['a', 'b'] as const).filter((p) => plain(personaName(board, p)) === plain(name));
  return found.length === 1 ? found[0] : null;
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
    const waiting = stuck.has(s.id) && squareWrites.pending(s.id) === null;
    const me = personaNow(useCard.getState(), s.board_id);
    if (entry.fresh) {
      const now = standing(entry, s, me);
      if (now === 'blank') return { ...s, ...entry.patch };
      // Never the two ideas mixed: this phone's own until it has a square of its own.
      if (now === 'old' || (now === 'taken' && !waiting)) return { ...s, ...NOTHING_IN_IT, ...entry.patch };
      if (now === 'taken') return s;
    }
    const { send, gone } = resolveEdit(entry, s, me);
    if (waiting) return { ...s, ...send };
    // Never half a date: what this edit is about is on its way back with it.
    return { ...s, ...(gone ? entry.about : {}), ...entry.patch };
  });
}

/** Keeps status in step with the title: an idea with words is "filled", without is "empty". */
function normalizePatch(square: Square, patch: SquarePatch): SquarePatch {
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
/** How long the card waits for its photos' links. After that it is shown, and the photos follow. */
const LINKS_LIMIT_MS = 4000;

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

  const at = epoch;
  const signing = api.signPhotoUrls(wanted).then(
    (fresh) => {
      if (stale) urlsSignedAt = Date.now();
      return fresh;
    },
    // Offline or a storage hiccup: whatever links are already known have to do.
    () => ({}),
  );
  const inTime = await Promise.race([signing, new Promise<null>((resolve) => setTimeout(() => resolve(null), LINKS_LIMIT_MS))]);
  if (!inTime) {
    void signing.then((fresh) => {
      if (at === epoch) useCard.setState((s) => ({ photoUrls: { ...s.photoUrls, ...fresh } }));
    });
  }
  return { ...kept, ...inTime };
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

/** What a round of sending has to tell the person, said once it is over. */
interface News {
  /** Ideas that are on another square than the one they were written in. */
  moved: Array<{ on: Square; why: Move }>;
  /** Ideas and dates that had been cleared meanwhile, and are back where they were. */
  back: Square[];
  /** Squares that were not cleared, because the idea had been changed or daubed since. */
  stays: Array<{ on: Square; daubed: boolean }>;
  /** Dates on a kept card whose words went into the notes. */
  noted: Square[];
  refused: DataError | null;
}

/** A clear that did not go through: what the square holds instead, and whether it was daubed since (and not all along). */
function notCleared(on: Square, clear: OutboxEntry): News['stays'][number] {
  return { on, daubed: on.status === 'completed' && clear.base.status !== 'completed' };
}

/** The words among some fields of an edit, or null when there are none. */
function wordsAmong(patch: SquarePatch, fields: ReadonlyArray<keyof SquarePatch>): SquarePatch | null {
  const words = fields.filter((key) => WORDS.includes(key) && !isBlank(patch[key]));
  return words.length > 0 ? (Object.fromEntries(words.map((key) => [key, patch[key]])) as SquarePatch) : null;
}

// ------------------------------------------------------------------ the store

export const useCard = create<CardState>()(
  persist(
    (set, get) => {
      /** Fetches everything and swaps it in. Returns what was there before. */
      async function load(options: { freshLinks?: boolean } = {}): Promise<{ before: Square[] }> {
        const at = epoch;
        let data: api.CardData;
        let photoUrls: Record<string, string>;
        let asked: number;
        let askedAt: number;
        let round = 0;
        do {
          asked = confirmed;
          askedAt = Date.now();
          data = await api.fetchCards();
          photoUrls = await signPhotos(data.photos, get().photoUrls, options.freshLinks === true && round === 0);
          // Taken off the card while these rows were on their way: they are not shown again.
          if (at !== epoch) throw new OffTheCard();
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
        // A phone that has just said whose it is keeps its answer, even if these rows were
        // read before the server had it.
        const members = data.members.map((m) => {
          if (m.user_id !== current.userId) return m;
          const persona = saying ? saying.persona : (m.persona ?? personaOn(current.members, m.user_id, m.board_id));
          return persona === m.persona ? m : { ...m, persona };
        });
        // Photos of this phone's that did arrive, though it never heard so.
        const stored = new Set(data.photos.map((p) => p.id));
        const arrived = photoQueue.drop((photo) => stored.has(photo.id));
        // And photos for a card this phone is no longer on.
        if (data.boards.length > 0) photoQueue.drop((photo) => !data.boards.some((b) => b.id === photo.boardId));

        const before = current.squares;
        set({
          boards: keepIfSame(current.boards, boards),
          squares: keepIfSame(current.squares, squares),
          photos: keepIfSame(current.photos, data.photos),
          members: keepIfSame(current.members, members),
          prizes: keepIfSame(current.prizes, prizes),
          photoUrls: keepRecordIfSame(current.photoUrls, photoUrls),
          ...(arrived.length > 0
            ? { photoCopies: { ...current.photoCopies, ...Object.fromEntries(arrived.map((photo) => [photo.id, photo.url])) } }
            : {}),
          schemaReady: data.schemaReady,
          offline: false,
          syncedAt: askedAt,
        });
        return { before };
      }

      /**
       * Lays rows the server just sent back over the squares on screen. This phone's own
       * edits are already showing, so anything that still changes was done on the other
       * phone, and is announced as theirs (unless `by` says otherwise).
       */
      function applySquares(rows: Square[], by: 'me' | 'them' = 'them'): void {
        const byId = new Map(rows.map((row) => [row.id, row]));
        const before = get().squares;
        const after = withPendingEdits(
          before.map((s) => {
            const row = byId.get(s.id);
            return row && !savedAfter(s.updated_at, row.updated_at) ? row : s;
          }),
        );
        set({ squares: keepIfSame(before, after) });
        announceChanges(before, get().squares, get().boards, by);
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
          await sayWhose(board.id, persona);
          set((s) => ({
            members: s.members.map((m) => (m.user_id === s.userId ? { ...m, persona } : m)),
          }));
        } catch {
          // Not fatal: the phone asks again when it matters.
        }
      }

      /**
       * Makes sure there is a live sign-in, and one that the card knows, before anything is
       * asked of the server. If the old one is gone for good, the phone signs in afresh and
       * gets back on its card with the code. Returns true when it had to.
       */
      async function ensureSignedIn(): Promise<boolean> {
        const existing = await api.currentUserId();
        if (existing && (get().boards.length === 0 || isOnTheCard())) {
          if (existing !== get().userId) set({ userId: existing });
          return false;
        }
        // No sign-in because the phone was just taken off the card: it stays off.
        if (leftCodes()) throw new OffTheCard();
        const code = newestCode(get().boards, get().squares);
        // An earlier try may have got as far as the new sign-in, and no further.
        const userId = existing ?? (await api.signInThisPhone());
        try {
          if (code) await api.joinCard(code);
        } catch (error) {
          // A code that leads nowhere anymore: the next load says that this phone is off the card.
          if (toDataError(error, '').kind !== 'invalid-code') throw error;
        }
        set({ userId });
        return true;
      }

      /**
       * Changes a square: on screen at once, then written down, then sent. `hold` and `seen`
       * are those of patchSquare; `about` is the idea the change is meant for, when it was
       * made a while ago (words that had been put aside).
       */
      async function changeSquare(
        before: Square,
        rawPatch: SquarePatch,
        { hold = false, seen, about }: { hold?: boolean; seen?: SquarePatch; about?: SquarePatch } = {},
      ): Promise<void> {
        const { id } = before;
        const me = personaNow(get(), before.board_id);

        // Something else may have come into the square while this was being written. Then the
        // change is made to the idea it was begun on, and that is what this phone shows,
        // until there is an answer to where it belongs.
        const meant = about ?? seen;
        const from = meant && !sameIdea(meant, before, me, [rawPatch.title]) ? { ...before, ...meant } : before;
        // Or it is only that the other phone has written in the very same field.
        const typed = Object.fromEntries(TYPED.filter((key) => seen && key in rawPatch).map((key) => [key, seen?.[key] ?? null])) as SquarePatch;
        const behind = TYPED.some((key) => key in typed && !same(typed[key] || null, before[key as keyof Square] || null));

        const patch = normalizePatch(from, rawPatch);
        // A new idea is always somebody's, whichever screen it was written on.
        if (from.status === 'empty' && !from.is_free && !isBlank(patch.title) && !('author' in patch)) patch.author = me;

        // Written down before anything else, so nothing typed is ever only in the air.
        const wasHeld = isBeingWritten(id);
        // Something about this square is still to be sent, by a round that is at it right now or
        // is to come: this must not get there first. Nor may it follow close behind one that goes
        // to a later state of the square than the one on screen: what the other phone has written
        // there would be written over unseen.
        const waiting =
          finished.has(id) || (Boolean(outbox[id]) && (squareWrites.pending(id) === null || savedAfter(madeTo.get(id), before.updated_at)));
        setOutbox(markHeld(addEdit(outbox, id, patch, { ...from, ...typed }, rawPatch, about), id, hold));
        const squaresBefore = get().squares;
        set((s) => ({ squares: replaceById(s.squares, { ...from, ...patch }) }));
        announceChanges(squaresBefore, get().squares, get().boards, 'me');
        rememberSeen(get().squares, get().boards);
        if (hold) return;

        // Photos of what was in the square go with it, also if it never got to the card.
        if (takesAll(rawPatch)) photoQueue.drop((photo) => photo.squareId === id);

        const entry = outbox[id];
        if (from === before && !about && !behind && !wasHeld && !waiting && !stuck.has(id) && !(entry && (entry.fresh || isClear(entry)))) {
          await sendSquare(id, patch, before.updated_at);
          return;
        }
        // A new idea, the end of one, or a change that something has come in the way of:
        // these go by what the square holds on the server at that moment, not by what this
        // phone last saw of it.
        const clearing = Boolean(entry && isClear(entry));
        finished.add(id);
        await flush();
        if (clearing) houseTheHomeless();
      }

      /**
       * Sends a change that is already on screen and written down in the outbox. It was made
       * to the square as it was at `seen` (its updated_at), and goes straight to that.
       */
      async function sendSquare(squareId: string, patch: SquarePatch, seen: string): Promise<void> {
        set((s) => ({ saving: s.saving + 1 }));
        try {
          const saved = await pushSquare(squareId, patch, seen);
          // More was done to the square while this was on its way, and the round that was to
          // send that came to nothing. It can go now.
          if (isForgotten(squareId)) stuck.add(squareId);
          applySquares([saved]);
          // The line works again: anything left from before can follow.
          if (get().offline) void get().refresh({ quiet: true });
          else if (stuck.size > 0) void flush();
          // So can photos that waited for their date.
          else void photoQueue.send();
        } catch (error) {
          if (error instanceof ChangedSince) {
            // The other phone has been at this square a moment ago. What the change may
            // still do is worked out from what is there now.
            finished.add(squareId);
            await flush();
            return;
          }
          const failure = toDataError(error, "Couldn’t save that. Check your connection and try again.");
          if (!isFinal(failure)) {
            // Not now is not no: the edit stays on screen and in the outbox, and goes out
            // as soon as the server can be reached.
            if (outbox[squareId]) stuck.add(squareId);
            sayUnsent();
            if (failure.kind === 'offline') set({ offline: true });
            if (failure.kind === 'signed-out') void get().refresh({ quiet: true });
            return;
          }
          if (isKeptRefusal(failure) && outbox[squareId]) {
            // The card was kept a moment ago. What it still takes of this goes on all the same.
            finished.add(squareId);
            await flush();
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

      /**
       * Where a new idea can go: the next blank square of `rows` (one card's) after the
       * given one that nobody is writing in. A square somebody left a hint or a plan in
       * comes last.
       */
      function nextBlank(after: Square, rows: Square[]): Square | null {
        const me = personaNow(get(), after.board_id);
        const free = blankSquares(rows).filter((s) => !outbox[s.id] && !isSealedFor(s, me) && writingHere(s, me, Date.now()) === null);
        const clean = free.filter((s) => !hasWords(s));
        const pool = clean.length > 0 ? clean : free;
        return pool.find((s) => s.position > after.position) ?? pool[0] ?? null;
      }

      /**
       * Puts a new idea on the card, or one that has to come back on it. It only ever goes
       * into a square that is blank at that moment. If somebody else's idea is there by now,
       * this one moves on, whole, to the next blank square: neither is written over, and the
       * two are never mixed.
       */
      async function placeIdea(start: Square, news: News): Promise<void> {
        let row = start;
        /** The square a try just missed, though it looked blank. */
        let missed: string | null = null;
        for (;;) {
          const { id } = row;
          const entry = outbox[id];
          if (!entry || isBeingWritten(id)) return;
          const me = personaNow(get(), row.board_id);
          const now = standing(entry, row, me);

          if (now === 'mine') {
            // An earlier try arrived, and only the answer was lost. Whatever has been
            // changed here since goes after it, like any other edit.
            if (entry.moved) news.moved.push({ on: row, why: entry.moved });
            else if (entry.about) news.back.push(row);
            setOutbox(markArrived(outbox, id, contentOf(row)));
            await sendEdit(row, news);
            return;
          }

          if (now === 'taken') {
            // This phone had cleared what was in the square, and that has been changed or
            // daubed since: it stays.
            if (entry.after) news.stays.push(notCleared(row, entry.after));
            if (!hasWords(entry.patch)) {
              // A seal over nothing: nobody loses a word if it goes.
              setOutbox(dropEntry(outbox, id));
              applySquares([row]);
              return;
            }
            const home = nextBlank(row, await api.fetchCardSquares(row.board_id));
            const latest = outbox[id];
            if (!latest || isBeingWritten(id)) return;
            if (!home) {
              // The card is full. The words wait here for the first square that comes free.
              const asideId = crypto.randomUUID();
              const patch = { ...latest.patch };
              if (latest.statusFollowsTitle) delete patch.status;
              setAsides(putAside(get().asides, { kind: 'homeless', boardId: row.board_id, squareId: id, patch }, asideId));
              noteMove(id, besideAside(asideId));
              moveUpNext(row, null);
              setOutbox(dropEntry(outbox, id));
              applySquares([row], 'me');
              return;
            }
            setOutbox(moveEntry(outbox, id, home));
            noteMove(id, home.id);
            moveUpNext(row, home.id);
            applySquares([row, home], 'me');
            emit('ideaMoved', { boardId: row.board_id, from: id, to: home.id });
            row = home;
            continue;
          }

          const idea = ideaOf(entry, row);
          if (Object.keys(idea).length === 0) {
            setOutbox(dropEntry(outbox, id));
            applySquares([row]);
            return;
          }
          setOutbox(noteSending(outbox, id, idea));
          let saved: Square | null;
          try {
            saved = await (now === 'old' ? api.updateSquare(id, idea, row.updated_at) : api.fillBlankSquare(id, idea, me));
          } catch (error) {
            if (!isFinal(error)) throw error;
            await turnedDown(row, idea, error, news);
            return;
          }
          if (saved) {
            confirmed += 1;
            if (entry.moved) news.moved.push({ on: saved, why: entry.moved });
            else if (entry.about) news.back.push(saved);
            setOutbox(settleFields(outbox, id, idea));
            applySquares([saved]);
            if (now === 'old') clearPhotos(id);
            return;
          }
          // Somebody was quicker by a moment: look at what is there now. (If it still
          // looks blank the second time, something else is wrong, and it is tried later.)
          if (missed === id) return;
          missed = id;
          const [again] = await api.fetchSquares([id]);
          if (!again) return;
          row = again;
        }
      }

      /** An idea put up next here goes to another square (null: to none yet), and stays up next there. */
      function moveUpNext(from: Square, to: string | null): void {
        if (putUpHere !== from.id) return;
        putUpHere = to;
        const board = get().boards.find((b) => b.id === from.board_id);
        if (board?.up_next_square_id !== from.id) return;
        void get()
          .patchBoard(board.id, to ? { up_next_square_id: to } : { up_next_square_id: null, up_next_at: null })
          .catch(() => undefined);
      }

      /**
       * Sends what a waiting edit may still change in a square, going by what the server
       * holds now (`start`), and by what it holds then if that changes on the way.
       */
      async function sendEdit(start: Square, news: News): Promise<void> {
        const { id } = start;
        let row = start;
        for (let round = 1; ; round += 1) {
          const entry = outbox[id];
          if (!entry || isBeingWritten(id)) return;
          if (entry.fresh) {
            // The square was cleared here meanwhile, and another idea has been written in it.
            await placeIdea(row, news);
            return;
          }
          const me = personaNow(get(), row.board_id);
          const { send, overtaken, stays, gone } = resolveEdit(entry, row, me);
          if (gone) {
            // The idea was cleared meanwhile, and there may be another in its square.
            setOutbox(comeBack(outbox, id, row));
            if (outbox[id]) await placeIdea(row, news);
            else applySquares([row]);
            return;
          }
          if (stays) {
            news.stays.push(notCleared(row, entry));
            setOutbox(dropEntry(outbox, id));
            applySquares([row]);
            return;
          }
          const words = wordsAmong(entry.patch, overtaken);
          if (words) {
            const aside: Omit<Aside, 'id'> = { kind: 'gave-way', boardId: row.board_id, squareId: id, patch: words, about: entry.about };
            setAsides(putAside(get().asides, aside, crypto.randomUUID()));
          }
          const sending = Object.keys(send) as Array<keyof SquarePatch>;
          const rest = (Object.keys(entry.patch) as Array<keyof SquarePatch>).filter((key) => !sending.includes(key));
          setOutbox(dropFields(outbox, id, rest));
          if (sending.length === 0) {
            applySquares([row]);
            // A clear that had arrived, and only the answer was lost.
            if (isWiped(entry) && row.status === 'empty') clearPhotos(id);
            return;
          }
          // Ink on a sealed square opens it, also when the foil went on after the date.
          if (send.status === 'completed' && row.is_surprise && !row.revealed_at) send.revealed_at ??= new Date().toISOString();
          const wiped = isWiped(entry);
          try {
            applySquares([await pushSquare(id, send, row.updated_at)]);
            if (wiped) clearPhotos(id);
            return;
          } catch (error) {
            if (error instanceof ChangedSince) {
              // Changed again between looking and writing. After a few times it waits its turn.
              if (round === MAX_ROUNDS) return;
              const [again] = await api.fetchSquares([id]);
              if (!again) return;
              row = again;
              continue;
            }
            if (!isFinal(error)) throw error;
            await turnedDown(row, send, error, news);
            return;
          }
        }
      }

      /**
       * A square that has been cleared keeps no photos of a date that was on it: the next
       * date there would have them. (Those still waiting were let go of with the clear.)
       */
      function clearPhotos(squareId: string): void {
        for (const photo of photosOf(get().photos, squareId)) void get().removePhoto(photo).catch(() => undefined);
      }

      /**
       * The server will never take this change. If that is because its card has been kept
       * since, the date itself still counts: the daub, the day and the lines go on, and
       * words the square no longer takes go into its notes. Anything else is let go, and
       * the square shows what the server has. So does one that was cleared, or was to give way
       * to a new idea: it stays as it is, with its foil and all.
       */
      async function turnedDown(row: Square, change: SquarePatch, error: unknown, news: News): Promise<void> {
        const { id } = row;
        const fields = Object.keys(change) as Array<keyof SquarePatch>;
        const replaces = !isBlank(row.title) && (takesAll(change) || outbox[id]?.fresh === true);
        const rest = isKeptRefusal(error) && !replaces ? forKeptCard(change, row, outbox[id]?.statusFollowsTitle ?? false) : null;
        if (rest) {
          setOutbox(replaceEdit(outbox, id, rest, row));
          try {
            applySquares([await pushSquare(id, rest, row.updated_at)]);
            if (rest.date_notes !== change.date_notes) news.noted.push(row);
            return;
          } catch (again) {
            // Still to be done, going by what is in the square by then.
            if (again instanceof ChangedSince) return;
            if (!isFinal(again)) throw again;
            news.refused = toDataError(again, "A change you made earlier couldn’t be saved.");
          }
        } else if (isKeptRefusal(error)) {
          const words = wordsAmong(change, fields);
          if (words) setAsides(putAside(get().asides, { kind: 'refused', boardId: row.board_id, squareId: id, patch: words }, crypto.randomUUID()));
        } else {
          news.refused = toDataError(error, "A change you made earlier couldn’t be saved.");
        }
        setOutbox(rest ? dropEntry(outbox, id) : dropFields(outbox, id, fields));
        applySquares([row]);
      }

      /** Ideas that found the card full go on the first square that has come free since. */
      function houseTheHomeless(): void {
        for (const aside of get().asides) {
          if (aside.kind !== 'homeless') continue;
          const squares = squaresOf(get().squares, aside.boardId);
          const from = squares.find((s) => s.id === aside.squareId);
          const home = from ? nextBlank(from, squares) : null;
          if (!home) continue;
          setAsides(takeAside(get().asides, aside.id));
          setOutbox(putIdea(outbox, home, aside.patch, aside.patch.status !== 'completed', 'waited'));
          noteMove(besideAside(aside.id), home.id);
          applySquares([home], 'me');
          finished.add(home.id);
        }
        if (finished.size > 0) void flush();
      }

      /**
       * One round of sending what is waiting: edits that did not get through, and new
       * ideas whose writer has just finished. What the server holds now decides what each
       * of them may still change.
       */
      async function flushOnce(): Promise<void> {
        const ids = [...new Set([...finished, ...stuck])].filter(
          (id) => !isBeingWritten(id) && (finished.has(id) || squareWrites.pending(id) === null),
        );
        // Taken off the list now, so that a square saved again while this round is under
        // way is seen to be on it again.
        for (const id of ids) finished.delete(id);
        if (ids.length === 0) return;

        const news: News = { moved: [], back: [], stays: [], noted: [], refused: null };
        set((s) => ({ saving: s.saving + 1 }));
        try {
          const known = new Map(ids.map((id) => [id, madeTo.get(id)]));
          const rows = new Map((await api.fetchSquares(ids)).map((row) => [row.id, row]));
          for (const id of ids) {
            let row = rows.get(id);
            // Read before the last change from this very phone had arrived: look again, or that
            // change would pass for one of somebody else's. And once more if another one has
            // gone out while this was looking. After a few times it waits its turn.
            // (If none has, this is how things stand, whatever time the square carries: that is
            // when the server began to save it, and two phones may save at the same moment.)
            const isOld = () => Boolean(outbox[id] && row && known.get(id) !== madeTo.get(id) && savedAfter(madeTo.get(id), row.updated_at));
            for (let look = 1; look < MAX_ROUNDS && isOld(); look += 1) {
              known.set(id, madeTo.get(id));
              row = (await api.fetchSquares([id]))[0];
            }
            // Settled by another save in the meantime, or being written on again.
            if (!outbox[id] || isBeingWritten(id) || isOld()) continue;
            if (row) {
              await (outbox[id].fresh ? placeIdea(row, news) : sendEdit(row, news));
            } else if (get().boards.length > 0 && !get().squares.some((s) => s.id === id)) {
              // The square is on none of this phone's cards any more. (An edit to one that
              // is still on screen is kept: the phone may only have lost its sign-in.)
              setOutbox(dropEntry(outbox, id));
            }
          }
        } catch (error) {
          // No way through just now. Whatever has not been crossed off waits for the next try.
          const { kind } = toDataError(error, '');
          if (kind === 'offline') set({ offline: true });
          if (kind === 'signed-out' && !refreshPromise && !startPromise) void get().refresh({ quiet: true });
        } finally {
          listForgotten();
          set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          sayUnsent();
        }
        tell(news);
      }

      /** Every edit is being written, on its way, just finished, or waiting. This one is none of these. */
      function isForgotten(id: string): boolean {
        return Boolean(outbox[id]) && !isBeingWritten(id) && !finished.has(id) && squareWrites.pending(id) === null;
      }

      function listForgotten(): void {
        for (const id of Object.keys(outbox)) if (isForgotten(id)) stuck.add(id);
      }

      /** Rounds of flushOnce until nothing has been added meanwhile, then the photos. */
      function flush(): Promise<void> {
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
          // Photos of an idea that has its square now.
          void photoQueue.send();
        })();
        return flushPromise;
      }

      /**
       * For when the cards have just been fetched. What failed while they were on their way need
       * not wait for the next time, which may be two minutes off.
       */
      function sendStuck(): void {
        if (stuck.size > 0) void flush();
      }

      /** What a round of sending changed for the person, in words. AsideNotices passes them on when it suits. */
      function tell(news: News): void {
        const sentences: Sentence[] = [];
        const say = (text: string) => sentences.push({ text, bad: false });
        const boardOf = (s: Square) => get().boards.find((b) => b.id === s.board_id);
        const otherOn = (s: Square) => {
          const board = boardOf(s);
          const me = personaNow(get(), s.board_id);
          return board && me ? personaName(board, otherPersona(me)) : 'The other phone';
        };
        const name = (s: Square) => `“${quoteOf({ title: s.title ?? s.teaser ?? s.description })}”`;
        if (news.refused) sentences.push({ text: news.refused.message, bad: true });
        for (const { on: s, why } of news.moved) {
          const reason = why === 'shared' ? 'You both wrote in the same square. ' : why === 'replaced' ? 'Something else is in that square now. ' : '';
          say(`${reason}${name(s)} is in the ${callNumber(s.board_id, s.position).letter} column${why === 'replaced' ? '.' : ' now.'}`);
        }
        for (const s of news.back) say(`${otherOn(s)} had cleared ${name(s)}. It is back on the card.`);
        for (const { on: s, daubed } of news.stays) {
          const sealed = isSealedFor(s, personaNow(get(), s.board_id));
          const what = daubed ? 'daubed it' : sealed ? 'sealed something there' : 'changed it';
          say(`${sealed || isBlank(s.title) ? 'That square' : name(s)} was not cleared. ${otherOn(s)} has ${what} since.`);
        }
        for (const s of news.noted) {
          say(`The ${boardOf(s)?.year ?? 'old'} card is kept now, so what you wrote went into that date’s notes.`);
        }
        if (sentences.length > 0) set((s) => ({ news: [...s.news, ...sentences] }));
      }

      /**
       * An unfinished idea opens again with its form when the card comes up. A second one, or
       * one on another card than the one on screen, has no form to come back to: it goes out.
       */
      function finishStrays(): void {
        const board = activeBoard();
        const opens = board && board.archived_at === null && skinFor(board) === 'hall' ? unfinishedIdea(board.id) : null;
        for (const id of Object.keys(outbox)) {
          if (!isBeingWritten(id) || id === opens) continue;
          setOutbox(markHeld(outbox, id, false));
          finished.add(id);
        }
        if (finished.size > 0) void flush();
      }

      /** Photos that were still waiting when the app last went away. */
      function readStash(): void {
        stashRead ??= stashedPhotos().then((left) => {
          const stored = new Set(get().photos.map((p) => p.id));
          for (const photo of left) if (stored.has(photo.id)) void unstashPhoto(photo.id);
          // Safari's store can take its time. By then their ideas may have been sent already,
          // and have had to move.
          photoQueue.restore(
            left.filter((photo) => !stored.has(photo.id)),
            (squareId) => whereNow(squareId, 0),
          );
          if (get().phase === 'ready') void photoQueue.send();
        });
      }

      /** Tells the server about cards first opened on this phone, if it does not know yet. */
      async function sendOpened(): Promise<void> {
        for (const boardId of Object.keys(usePrefs.getState().openedUnsent)) {
          if (!(await sendFirst(boardId))) return;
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
        waitingPhotos: [],
        photoCopies: {},
        asides: parseAsides(quietStorage.getItem(ASIDE_KEY)),
        news: [],
        saving: 0,
        unsent: stuck.size,
        guest: readGuest(),
        personaFromLink: null,
        settling: false,

        start: () => {
          if (startPromise) return startPromise;
          set({ settling: true });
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

          readStash();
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
                  const e = toDataError(error, "Couldn’t join the card.");
                  if (e.kind === 'offline' || e.kind === 'signed-out' || e.kind === 'unknown') throw e;
                  if (invited && code === invitation?.code) notice = e.message;
                  return false;
                }
              };

              // One that leads nowhere has had its answer. One that worked is kept until the card
              // is here (below), and so is one that got no answer, which has thrown by now: the
              // next try still has to know whose phone the link said this is.
              if (invited && invitation && !(await join(invitation.code))) clearPendingInvitation();

              // The ways back onto a card this phone was on before: the last copy saved on
              // it, the start address of the Home Screen app, and the cookie.
              const tried = new Set<string>(invited && invitation ? [invitation.code] : []);
              const findWayBack = async (): Promise<boolean> => {
                const known = [savedCode, invitation?.from === 'start' ? invitation.code : null];
                for (const code of known) {
                  if (!code || tried.has(code) || left?.includes(code)) continue;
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

              if (userId && !joinedId && savedCode && !isOnTheCard()) {
                // Signed in, but the way back onto the card was cut off halfway last time.
                await findWayBack();
              } else if (!userId && !(await findWayBack()) && !userId) {
                clearPendingInvitation();
                set({ phase: 'welcome', notice: null, userId: null, boards: [], squares: [], photos: [], members: [], prizes: [], photoUrls: {} });
                return;
              }
              set({ userId });

              // Edits left over from last time go out first, so the card appears settled.
              if (stuck.size > 0) await flush();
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
              finishStrays();
              sendStuck();
              houseTheHomeless();
              void photoQueue.send(true);
            } catch (error) {
              if (error instanceof OffTheCard) return;
              const e = toDataError(error, "Couldn’t load your card.");
              // Show the last saved copy if there is one; it is better than an empty screen.
              if (get().boards.length > 0) {
                set({ phase: 'ready', offline: true, notice: null, errorMessage: null });
              } else {
                set({ phase: 'error', errorMessage: e.message });
              }
            } finally {
              for (const timer of timers) clearTimeout(timer);
              startPromise = null;
              set({ settling: false });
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
                throw new DataError('offline', "Couldn’t reach the card. Check your signal and try again.");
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
                if (stuck.size > 0) await flush();
                const codeBefore = newestCode(get().boards, get().squares);
                const wasOffline = get().offline;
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
                houseTheHomeless();
                // The line is back: photos need not sit out the rest of their pause.
                void photoQueue.send(wasOffline || rejoined);
              } while (refreshAgain);
              sendStuck();
            } catch (error) {
              if (error instanceof OffTheCard) return;
              const e = toDataError(error, "Couldn’t refresh the card.");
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
          confirmed += 1;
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
          // Whoever has said whose phone this is on a blank card of its own has said it: it is
          // the person of the same name on the card they are really looking for.
          const stray = activeBoard();
          const hint = usePrefs.getState().personaHint;
          const userId = await api.signInThisPhone();
          set({ userId });
          const joinedId = await api.joinCard(code);
          // Rows asked for before this phone was on the card do not hold it.
          confirmed += 1;
          clearLeft();
          clearPendingInvitation();
          await load();
          const { boards } = get();
          const chain = lineageOf(boards, joinedId);
          const newest = chain[chain.length - 1];
          if (newest) usePrefs.getState().setActiveBoard(newest.id);
          const said = hint && stray && newest ? samePerson(personaName(stray, hint), newest) : hint;
          usePrefs.getState().setPersonaHint(said);
          await applyPersona(persona ?? said);
          set({ phase: 'ready', notice: null, errorMessage: null });
          persistCookie();
          rememberSeen(get().squares, get().boards);
        },

        startNextYear: async (fromBoardId, carry, asGift) => {
          const newId = await api.startNextYear(fromBoardId, carry, asGift);
          confirmed += 1;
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
          confirmed += 1;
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
          // Remembered until the server knows: a card opened without a connection must not
          // open again, as if for the first time, on the same person's other phone. And noted
          // before the card says so: the giver's line may still go to one that is only open here.
          usePrefs.getState().rememberOpened(boardId, at);
          set((s) => ({ boards: s.boards.map((b) => (b.id === boardId ? { ...b, opened_at: at } : b)) }));
          await sendOpened();
        },

        setPersona: async (boardId, persona) => {
          get().takePhoneBack();
          const answer = (answers += 1);
          const { members: previous, personaFromLink } = get();
          set({ personaFromLink: null });
          usePrefs.getState().setPersonaHint(persona);
          set((s) => ({ members: s.members.map((m) => (m.user_id === s.userId ? { ...m, persona } : m)) }));
          try {
            await sayWhose(boardId, persona);
            persistCookie();
          } catch (error) {
            // Answered again in the meantime: what became of this one is of no interest.
            if (answer !== answers) return;
            // Only this phone's own rows: the rest may have been fetched afresh since.
            set((s) => ({
              personaFromLink,
              members: s.members.map((m) => (m.user_id === s.userId ? { ...m, persona: personaOn(previous, m.user_id, m.board_id) } : m)),
            }));
            throw toDataError(error, "Couldn’t save whose phone this is.");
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
            throw toDataError(error, "Couldn’t save that. Check your connection and try again.");
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        patchSquare: async (squareId, patch, options) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (square) await changeSquare(square, patch, options);
        },

        release: async (squareId) => {
          if (!isBeingWritten(squareId)) return;
          setOutbox(markHeld(outbox, squareId, false));
          finished.add(squareId);
          await flush();
        },

        claimSquare: (squareId, writing) => {
          const square = get().squares.find((s) => s.id === squareId);
          const me = square ? personaNow(get(), square.board_id) : null;
          if (!me) return;
          // Best effort, one after the other, and never a word of what is being written.
          claims = claims
            .then(() => api.claimBlankSquare(squareId, me, writing, new Date(Date.now() - WRITING_MS)))
            .then((row) => {
              if (!row) return;
              confirmed += 1;
              applySquares([row]);
            })
            .catch(() => undefined);
        },

        flushOutbox: () => {
          void photoQueue.send(true);
          listForgotten();
          return flush();
        },

        answerAside: (id, act) => {
          const aside = get().asides.find((a) => a.id === id);
          if (!aside) return;
          setAsides(takeAside(get().asides, id));
          if (aside.kind === 'homeless') photoQueue.drop((photo) => photo.squareId === besideAside(id));
          else if (act && aside.kind === 'gave-way') {
            const square = get().squares.find((s) => s.id === aside.squareId);
            if (square) void changeSquare(square, aside.patch, { about: aside.about }).catch((error) => notify.error(error));
          }
        },

        takeNews: () => {
          const { news } = get();
          if (news.length > 0) set({ news: [] });
          return news;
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
          const since = options?.since ?? performance.now();
          const here = whereNow(squareId, since);
          const waiting = get().asides.find((a) => besideAside(a.id) === here);
          if (waiting) {
            // The card was full, so the date is on no square yet. It waits on as an idea.
            const { status: _status, completed_at: _day, revealed_at: opened, ...idea } = waiting.patch;
            const patch = options?.reseal || opened === undefined ? idea : { ...idea, revealed_at: opened };
            setAsides(get().asides.map((a) => (a === waiting ? { ...a, patch } : a)));
            return;
          }
          const square = get().squares.find((s) => s.id === here);
          if (!square) return;
          const patch: SquarePatch = { status: square.is_free || !isBlank(square.title) ? 'filled' : 'empty', completed_at: null };
          // In one save, so there is no moment when the words lie open on the other phone.
          if (options?.reseal) patch.revealed_at = null;
          await get().patchSquare(square.id, patch);
          if (!options?.upNext) return;
          const now = whereNow(squareId, since);
          const board = get().boards.find((b) => b.id === square.board_id);
          if (board?.up_next_square_id === null && get().squares.some((s) => s.id === now)) await get().setUpNext(board.id, now);
        },

        unseal: async (squareId) => {
          const square = get().squares.find((s) => s.id === squareId);
          if (!square || !square.is_surprise || square.revealed_at) return;
          await get().patchSquare(squareId, { revealed_at: new Date().toISOString() });
        },

        setUpNext: async (boardId, squareId) => {
          putUpHere = squareId && outbox[squareId]?.fresh ? squareId : null;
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
            throw toDataError(error, "Couldn’t save the envelope. Check your connection and try again.");
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        sealPrize: async (boardId, rung, patch, over) => {
          set((s) => ({ saving: s.saving + 1 }));
          try {
            const saved = await api.sealPrize(boardId, rung, patch, over);
            if (!saved) return false;
            confirmed += 1;
            set((s) => ({ prizes: putPrize(s.prizes, saved) }));
            return true;
          } finally {
            set((s) => ({ saving: Math.max(0, s.saving - 1) }));
          }
        },

        addPhoto: async (squareId, file, id = crypto.randomUUID(), since = performance.now()) => {
          const { full, thumb, width, height } = await preparePhoto(file);
          // Its date may have moved to another square while the picture was being made smaller.
          const here = whereNow(squareId, since);
          const { photos, waitingPhotos, squares, asides } = get();
          const boardId = squares.find((s) => s.id === here)?.board_id ?? asides.find((a) => besideAside(a.id) === here)?.boardId;
          if (!boardId) throw new DataError('unknown', "That square isn’t on this card anymore.");
          if (photosOf(photos, here).length + waitingPhotos.filter((p) => p.squareId === here).length >= MAX_PHOTOS_PER_SQUARE) {
            throw new DataError('photo-refused', `A date keeps up to ${MAX_PHOTOS_PER_SQUARE} photos. Remove one to add another.`);
          }
          const onTheWay = waitingPhotos.filter((p) => p.boardId === boardId).reduce((sum, p) => sum + p.bytes, 0);
          if (storageUsed(photos, boardId) + onTheWay + full.size + thumb.size > STORAGE_LIMIT_BYTES) {
            throw new DataError('photo-refused', "This card’s photo storage is full (250 MB). Remove a few photos to add more.");
          }
          await photoQueue.add({ id, boardId, squareId: here, full, thumb, width, height, addedAt: Date.now() });
        },

        removePhoto: async (photo) => {
          const without = (photos: Photo[]) => photos.filter((p) => p.id !== photo.id);
          set((s) => ({ photos: without(s.photos) }));
          try {
            await api.deletePhoto(photo);
            confirmed += 1;
            const copy = get().photoCopies[photo.id];
            if (copy) URL.revokeObjectURL(copy);
            // A refresh that was under way may have put it back.
            set((s) => ({ photos: without(s.photos) }));
          } catch (error) {
            set((s) => ({ photos: s.photos.some((p) => p.id === photo.id) ? s.photos : [...s.photos, photo] }));
            throw toDataError(error, "Couldn’t remove the photo. Try again.");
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
            throw new DataError('forbidden', "This card can’t be started over anymore.");
          }
          await api.resetCard(boardId);
          confirmed += 1;
          // What was still on its way belonged to the card as it was.
          for (const s of squaresOf(get().squares, boardId)) {
            finished.delete(s.id);
            setOutbox(dropEntry(outbox, s.id));
          }
          photoQueue.drop((photo) => photo.boardId === boardId);
          setAsides(get().asides.filter((a) => a.boardId !== boardId));
          await load();
          rememberSeen(get().squares, get().boards);
        },

        signOut: async () => {
          // Noted first: whatever fails after this, the phone stays off the card.
          markLeft(get().boards.map((b) => b.couple_code));
          epoch += 1;
          clearPendingInvitation();
          await api.signOutThisPhone();
          finished.clear();
          stuck.clear();
          moves.length = 0;
          putUpHere = null;
          setOutbox({});
          setAsides([]);
          set({ news: [] });
          const pictures = [...photoQueue.drop(() => true).map((p) => p.url), ...Object.values(get().photoCopies)];
          for (const url of pictures) URL.revokeObjectURL(url);
          void clearStash();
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
            photoCopies: {},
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
      storage: createJSONStorage(() => quietStorage),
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

/** Photos chosen on this phone for a square that the server does not have yet. */
export function useWaitingPhotos(squareId: string | null | undefined): WaitingPhoto[] {
  const waiting = useCard((s) => s.waitingPhotos);
  return useMemo(() => waiting.filter((p) => p.squareId === squareId), [waiting, squareId]);
}

/** The square of an idea on this card whose form was still open when the app went away. */
export function unfinishedIdea(boardId: string): string | null {
  return useCard.getState().squares.find((s) => s.board_id === boardId && isBeingWritten(s.id))?.id ?? null;
}
