// Words being written that the card does not hold yet: the giver's line, and the
// sentence for an envelope. (Squares have a list of their own, src/lib/outbox.ts.)
//
// They are written down on this phone with every keystroke and crossed off once the
// card has them, so no signal, a closed app or a page left in a hurry costs nobody
// their words. What could not be sent goes out by itself as soon as the cards have been
// fetched again, whichever page is open.
import { create } from 'zustand';
import { cleanSentence } from '@/components/envelopes/envelopeCopy';
import { isRefusal } from '@/data/errors';
import { now } from '@/lib/clock';
import { leftCodes } from '@/lib/links';
import { notify } from '@/lib/notify';
import { defaultGiver } from '@/lib/prizes';
import { beforeOpened, useCard } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import type { Board, Prize, PrizeRung } from '@/types';
import { storedLine } from './line';
import { lookAgain } from './lookAgain';
import { copyText } from './share';

/** What a draft is for: a card's line, or the sentence in one of its envelopes. */
export interface DraftFor {
  boardId: string;
  rung?: PrizeRung;
}

export interface Draft extends DraftFor {
  /** As typed, to the letter. */
  text: string;
  /**
   * What the card said when this was begun, and everything this phone has tried to put
   * there since. Anything else found on the card was written somewhere else meanwhile.
   */
  over: Array<string | null>;
  /** Words from somewhere else that it replaces all the same: the person was asked, and chose this. */
  instead?: string | null;
  /** To be sent as soon as it can be. A sentence is not, until "Seal it" is pressed. */
  due: boolean;
  /** It did not get through, or is left over from the last time the app ran. */
  waiting: boolean;
}

type Drafts = Record<string, Draft>;

/** How long the typing has to rest before a line is sent. */
const SEND_AFTER_MS = 500;
/** What this phone knows of the card is taken as it is for this long after it was fetched. */
const TRUSTED_FOR_MS = 10_000;
const DRAFTS_KEY = 'datebingo.drafts';

// ------------------------------------------------------------------ the rules

export function draftKey({ boardId, rung }: DraftFor): string {
  return rung ? `${boardId}|${rung}` : boardId;
}

/** What the card would hold for what was typed. Null for nothing but spaces. */
export function wordsOf({ rung, text }: Pick<Draft, 'rung' | 'text'>): string | null {
  return rung ? cleanSentence(text) || null : storedLine(text);
}

export type Standing =
  /** The card says the same. */
  | 'landed'
  /** Nobody has touched the card's words since this was begun: it may be sent. */
  | 'mine'
  /** Something else was written there meanwhile: only the person can say which one stays. */
  | 'overtaken'
  /** They have said that this one does. It may be sent. */
  | 'chosen';

/** How a draft stands against what the card says now. */
export function standing(draft: Pick<Draft, 'rung' | 'text' | 'over' | 'instead'>, onCard: string | null): Standing {
  if (wordsOf(draft) === onCard) return 'landed';
  if (draft.over.includes(onCard)) return 'mine';
  return draft.instead === onCard ? 'chosen' : 'overtaken';
}

/**
 * True for a draft that can never be sent: its card is gone from this phone, or was opened
 * without it. A card that was opened on this very phone still takes the line for as long as
 * the server has not heard of that (`openedUnsent`).
 */
export function outlived(
  { boardId, rung }: DraftFor,
  boards: readonly Board[],
  prizes: readonly Prize[],
  openedUnsent: Readonly<Record<string, string>> = {},
): boolean {
  const board = boards.find((b) => b.id === boardId);
  if (!board) return true;
  if (!rung) return board.opened_at !== null && !(boardId in openedUnsent);
  return prizes.some((p) => p.board_id === boardId && p.rung === rung && p.opened_at !== null);
}

/** The drafts as they were last saved. Whatever is still there has been waiting since. */
export function parseDrafts(raw: string | null): Drafts {
  try {
    const saved = Object.entries(JSON.parse(raw ?? '{}') as Drafts);
    const whole = saved.filter(([, d]) => typeof d?.boardId === 'string' && typeof d.text === 'string' && Array.isArray(d.over));
    return Object.fromEntries(whole.map(([key, d]) => [key, { ...d, due: d.due === true, waiting: true }]));
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------ what is written down

const useDrafts = create<{ drafts: Drafts }>()(() => ({
  drafts: typeof localStorage === 'undefined' ? {} : parseDrafts(localStorage.getItem(DRAFTS_KEY)),
}));

function setDrafts(drafts: Drafts): void {
  useDrafts.setState({ drafts });
  try {
    if (Object.keys(drafts).length === 0) localStorage.removeItem(DRAFTS_KEY);
    else localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // Storage full or unavailable: it is still kept until the app is closed.
  }
}

const find = (key: string): Draft | undefined => useDrafts.getState().drafts[key];

function change(key: string, patch: Partial<Draft>): void {
  const draft = find(key);
  if (draft) setDrafts({ ...useDrafts.getState().drafts, [key]: { ...draft, ...patch } });
}

/** No way through just now: it goes once the cards have been fetched again. */
function wait(key: string): void {
  change(key, { waiting: true });
}

function drop(key: string): void {
  forgetTimer(key);
  const { [key]: dropped, ...rest } = useDrafts.getState().drafts;
  if (dropped) setDrafts(rest);
}

/** What this phone holds for a field that the card does not have yet. */
export function useDraft(what: DraftFor): Draft | null {
  const key = draftKey(what);
  return useDrafts((s) => s.drafts[key] ?? null);
}

/** Whether this phone holds any words that are not on a card yet. */
export function useAnyDraft(): boolean {
  return useDrafts((s) => Object.keys(s.drafts).length > 0);
}

/** Writes down what is being typed. `begun` is what the card said when the typing began. */
export function keepDraft(what: DraftFor, text: string, begun: string | null): void {
  const key = draftKey(what);
  const line = what.rung === undefined;
  const old = find(key);
  // An envelope waits for "Seal it": until there is something new in it, there is nothing
  // to keep. A line is sent as it is, and no line at all may well be meant.
  if (!line && [null, onCard(what)].includes(wordsOf({ ...what, text }))) return drop(key);
  const draft: Draft = { over: [begun], ...old, ...what, text, due: line, waiting: line && (old?.waiting ?? false) };
  setDrafts({ ...useDrafts.getState().drafts, [key]: draft });
  if (!line) return;
  // Asked at the first key, so that the answer is there by the time the typing rests.
  if (!old && outOfDate()) void lookAgain();
  forgetTimer(key);
  timers.set(
    key,
    setTimeout(() => void sendDraft(what), SEND_AFTER_MS),
  );
}

export function dropDraft(what: DraftFor): void {
  drop(draftKey(what));
}

/** For a card that has been cleared. */
export function dropDrafts(boardId: string): void {
  for (const [key, draft] of Object.entries(useDrafts.getState().drafts)) if (draft.boardId === boardId) drop(key);
}

// ------------------------------------------------------------------ sending

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** The drafts being sent. One thing at a time for each, and in order, so nothing lands the wrong way round. */
const jobs = new Map<string, Promise<void>>();

function forgetTimer(key: string): void {
  clearTimeout(timers.get(key));
  timers.delete(key);
}

/** The words on the card now, as this phone knows them. */
function onCard({ boardId, rung }: DraftFor): string | null {
  const { boards, prizes } = useCard.getState();
  if (rung) return wordsOf({ rung, text: prizes.find((p) => p.board_id === boardId && p.rung === rung)?.text ?? '' });
  return storedLine(boards.find((b) => b.id === boardId)?.dedication ?? '');
}

/** False if a sentence from somewhere else got into the envelope first. */
async function put({ boardId, rung }: DraftFor, words: string | null): Promise<boolean> {
  const { boards, prizes, patchBoard, sealPrize } = useCard.getState();
  if (!rung) {
    await patchBoard(boardId, { dedication: words });
    return true;
  }
  const board = boards.find((b) => b.id === boardId);
  const prize = prizes.find((p) => p.board_id === boardId && p.rung === rung);
  const giver = prize || !board ? (prize?.giver ?? null) : defaultGiver(rung, board);
  return sealPrize(boardId, rung, { giver, text: words, sealed_at: now().toISOString() }, prize?.text ?? null);
}

/** This phone has not heard from the card for a while: it may say something else by now. */
function outOfDate(): boolean {
  return Date.now() - (useCard.getState().syncedAt ?? 0) > TRUSTED_FOR_MS;
}

async function attempt(key: string): Promise<void> {
  const asked = find(key);
  if (!asked?.due) return;
  // Not on the card at the moment: there is nowhere to send it.
  if (useCard.getState().phase !== 'ready') return wait(key);
  // Words that have been lying here, and a sentence the other phone may be sealing at this
  // very moment, are held against what the card says now, not what it said then.
  if ((asked.waiting || asked.rung || outOfDate()) && !(await lookAgain())) return wait(key);

  const draft = find(key);
  if (!draft?.due) return;
  // Opened on this phone meanwhile: the line goes ahead of that news (see startDrafts), and may
  // be on its way right now. Until it has arrived the store shows it as if the card had it.
  if (!draft.rung && draft.boardId in usePrefs.getState().openedUnsent) return wait(key);
  const words = wordsOf(draft);
  const stands = standing(draft, onCard(draft));
  // Nothing typed here to choose: what the card says stays.
  if (stands === 'landed' || (stands === 'overtaken' && words === null)) return drop(key);
  if (stands === 'overtaken') return;

  change(key, { over: [...draft.over, words] });
  try {
    if (!(await put(draft, words))) {
      // Once this phone knows of it, the form asks which one stays.
      if (!(await lookAgain())) wait(key);
      return;
    }
  } catch (error) {
    if (!isRefusal(error)) return wait(key);
    if (!draft.rung) return tooLate(key, draft);
    drop(key);
    notify.error(error);
    return;
  }
  landed(key, words);
}

/** The card has these words now. */
function landed(key: string, words: string | null): void {
  const draft = find(key);
  if (!draft) return;
  if (wordsOf(draft) === words) drop(key);
  // Typed on in the meantime: that follows by itself.
  else change(key, { over: [words], instead: undefined, waiting: false });
}

/** What the writer of a line has been told about, by draft: the words that came too late. */
const told = new Map<string, string>();

/**
 * The card was opened before the line got there, and takes none now. It stays on this phone
 * until its writer has said what is to become of it.
 */
function tooLate(key: string, line: Draft): void {
  const words = wordsOf(line);
  if (words === null || words === onCard(line)) return drop(key);
  if (told.get(key) === words) return;
  // Nothing talks over the opening, and whoever has borrowed this phone is not the writer.
  // It is said the next time the cards have been fetched.
  if (useCard.getState().guest !== null || window.location?.pathname === '/opening') return;
  told.set(key, words);
  change(key, { due: false, waiting: false });
  const letGo = () => drop(key);
  notify.ask(`late-line:${key}`, 'The card was opened before your line got there.', {
    description: `“${words}”`,
    act: 'Copy it',
    onAct: () => {
      void copyText(words).then((copied) => {
        if (!copied) return notify.error('Couldn’t copy it. Try again.');
        letGo();
        notify.settle(`late-line:${key}`);
        notify.done('Copied.');
      });
      return 'stay';
    },
    end: 'Let it go',
    onEnd: letGo,
  });
}

/** Sends a draft now if it is due. True when nothing is left to send. */
export async function sendDraft(what: DraftFor): Promise<boolean> {
  const key = draftKey(what);
  forgetTimer(key);
  const job = (jobs.get(key) ?? Promise.resolve()).then(() => attempt(key));
  jobs.set(key, job);
  try {
    await job;
  } finally {
    if (jobs.get(key) === job) jobs.delete(key);
  }
  return !find(key);
}

/** "Seal it". True when it is sealed. */
export function sealDraft(what: DraftFor): Promise<boolean> {
  change(draftKey(what), { due: true });
  return sendDraft(what);
}

/** "Use this one": the words on the card now give way to these. */
export function insistOnDraft(what: DraftFor): Promise<boolean> {
  change(draftKey(what), { instead: onCard(what), due: true });
  return sendDraft(what);
}

/** Sends everything that is due on a card. True when nothing is left to send. */
export async function sendDrafts(boardId: string): Promise<boolean> {
  const due = Object.values(useDrafts.getState().drafts).filter((d) => d.boardId === boardId && d.due);
  return (await Promise.all(due.map((d) => sendDraft(d)))).every(Boolean);
}

/**
 * Keeps the drafts moving for as long as the app is open: what waits is sent whenever
 * the cards could just be fetched (at the start, back online, back in the foreground),
 * and what can never be sent is forgotten.
 */
export function startDrafts(): () => void {
  // A card takes no line anymore once it counts as opened, so one still waiting here goes first.
  beforeOpened(async (boardId) => {
    const key = draftKey({ boardId });
    const line = find(key);
    // One that was changed somewhere else since is for the person to settle. (One that seems to
    // be on the card goes all the same: the store shows words before they are sent, and as long
    // as they are written down here, nobody has said that they got there.)
    if (!line?.due || standing(line, onCard(line)) === 'overtaken') return true;
    const words = wordsOf(line);
    try {
      // Straight to the card. sendDraft() has the cards fetched first, and that waits for this.
      await put(line, words);
    } catch (error) {
      return isRefusal(error);
    }
    landed(key, words);
    return true;
  });

  let fetchedAt = useCard.getState().syncedAt;

  const settle = () => {
    const { phase, boards, prizes, syncedAt } = useCard.getState();
    const drafts = useDrafts.getState().drafts;
    if (phase === 'welcome') {
      // Taken off the card: nothing of it stays on this phone. One that only lost its sign-in
      // keeps the words until it is back, as it does with those on the squares.
      if (leftCodes() !== null) for (const key of Object.keys(drafts)) drop(key);
      return;
    }
    // No card at all is what a phone sees whose new sign-in is not back on it yet.
    if (phase !== 'ready' || boards.length === 0) return;
    // Only cards that have just been fetched say how things stand: words on their way are shown,
    // and even kept with the card on this phone, as if they had got there. That is no reason to
    // let go of the only copy.
    if (syncedAt === null || syncedAt === fetchedAt) return;
    fetchedAt = syncedAt;
    const { openedUnsent } = usePrefs.getState();
    for (const [key, draft] of Object.entries(drafts)) {
      // (One that is being sent has just had the cards fetched itself, and will know.)
      if (jobs.has(key)) continue;
      if (!outlived(draft, boards, prizes, openedUnsent)) {
        if (draft.waiting) void sendDraft(draft);
      } else if (!draft.rung && boards.some((b) => b.id === draft.boardId)) tooLate(key, draft);
      else drop(key);
    }
  };

  /** Going out of sight may be the last this page does: do not wait for the typing to rest. */
  const leave = () => {
    for (const key of [...timers.keys()]) {
      const draft = find(key);
      if (draft) void sendDraft(draft);
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') leave();
  };

  settle();
  const unsubscribe = useCard.subscribe(settle);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', leave);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', leave);
  };
}
