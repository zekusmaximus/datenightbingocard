// "Give it", on a line that may be bad. It cannot be taken back, so the person is never
// left guessing: what is still unsent is said before, and afterwards the card itself is
// asked whether it was given, for as long as it takes to find out. Pressing again is
// always safe: a card that was given already stays given.
import { useEffect, useRef, useState } from 'react';
import { toDataError } from '@/data/errors';
import { isBeingPrepared } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Board } from '@/types';
import { sendDrafts } from './drafts';
import { lookAgain } from './lookAgain';

/** How long the changes still waiting may hold up the giving, once "Give it" was pressed. */
const SEND_FIRST_MS = 10_000;
/** How long the card is asked whether it was given before the sheet can be used again. */
const LOOK_MS = 8000;
/** How often it is asked after that. */
const ASK_AGAIN_MS = 5000;

const UNSENT = "Some changes haven't been sent yet. Press again to give it anyway.";
const UNKNOWN = "No answer came back, so it isn't known yet if the card was given.";
const STILL_ASKING = 'This phone keeps checking. Pressing again is safe.';
const NOT_GIVEN = "It didn't go through. Press again to give it.";

/** The answer, or false when it has not come in time. */
function within(ms: number, answer: Promise<boolean>): Promise<boolean> {
  return Promise.race([answer, new Promise<boolean>((resolve) => setTimeout(resolve, ms, false))]);
}

/** Resolves once nothing this phone has saved is still on its way. */
function savesDone(): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      if (useCard.getState().saving > 0) return;
      stop();
      resolve();
    };
    const stop = useCard.subscribe(look);
    look();
  });
}

/** Sends whatever this phone still holds of the card. False when some of it has to wait. */
async function sendFirst(boardId: string): Promise<boolean> {
  // A seal that is only slow counts too: until it lands, the surprise lies open on the card.
  await savesDone();
  const { flushOutbox } = useCard.getState();
  const [drafts] = await Promise.all([sendDrafts(boardId), flushOutbox()]);
  return drafts && useCard.getState().unsent === 0;
}

interface Trouble {
  /** Something is unsent, the giving failed, or nobody knows yet whether it did. */
  kind: 'unsent' | 'failed' | 'unknown';
  text: string;
}

/** The same, for a person who has left the page: there is nothing there to press again. */
const AWAY: Record<Trouble['kind'], string> = {
  unsent: "The card wasn't given. Some changes haven't been sent yet.",
  failed: "The card wasn't given. It didn't go through.",
  unknown: UNKNOWN,
};

export interface HandOver {
  /** Gives the card. False when it was not given, or may not have been: the note says why. */
  handOver: () => Promise<boolean>;
  note: string | null;
  /** The card was sent on its way from this page. */
  tried: boolean;
  /** The question was closed without an answer. */
  leave: () => void;
}

export function useHandOver(board: Board): HandOver {
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [tried, setTried] = useState(false);
  /** Told that something is unsent: the next press goes through. */
  const warned = useRef(false);
  const unknown = trouble?.kind === 'unknown';

  /** The sheet holds on while the card is being given, but the phone's own "back" leaves the page. */
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  const say = (kind: Trouble['kind'], text: string) => {
    if (left.current) notify.error(AWAY[kind]);
    else setTrouble({ kind, text });
  };

  const handOver = async (): Promise<boolean> => {
    setTrouble(null);
    if (!warned.current && !unknown && !(await within(SEND_FIRST_MS, sendFirst(board.id)))) {
      warned.current = true;
      say('unsent', UNSENT);
      return false;
    }
    setTried(true);
    // Without a signal nothing leaves the phone, so there is nothing to wonder about.
    const sent = navigator.onLine || unknown;
    try {
      await useCard.getState().giveCard(board.id);
      return true;
    } catch (error) {
      // No answer, or a bad one, is not a no: the card knows.
      const looked = await within(LOOK_MS, lookAgain());
      const now = useCard.getState().boards.find((b) => b.id === board.id);
      if (now && !isBeingPrepared(now)) return true;
      if (looked || !sent) say('failed', toDataError(error, NOT_GIVEN).message);
      else say('unknown', UNKNOWN);
      return false;
    }
  };

  // Not known: ask again and again, until the cards have been fetched once more.
  const syncedAt = useCard((s) => s.syncedAt);
  const unknownSince = useRef(0);
  useEffect(() => {
    if (!unknown) return;
    unknownSince.current = Date.now();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void useCard.getState().refresh({ quiet: true });
    }, ASK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [unknown]);
  useEffect(() => {
    // (Had it been given, this page would show the ticket by now.)
    if (unknown && syncedAt !== null && syncedAt >= unknownSince.current) setTrouble({ kind: 'failed', text: NOT_GIVEN });
  }, [unknown, syncedAt]);

  const leave = () => {
    warned.current = false;
    if (!unknown) setTrouble(null);
  };

  const note = trouble && (unknown ? `${trouble.text} ${STILL_ASKING}` : trouble.text);
  return { handOver, note, tried, leave };
}
