// Saving while someone types. Changes to a square are gathered for half a second
// after the last keystroke, then saved as one patch; anything still waiting goes when
// the field is left, when the sheet closes, and when the app is put away.
//
// A new idea is different: until the form is left, nobody can know whether it is going
// to be a surprise. So while a blank square is being written its words are kept on this
// phone (they survive the app being closed) and go to the card when the writer is done.
//
// Typing takes a while, and the other phone does not wait. So every save says what the
// square held when the typing began (`seen`), and the store can tell words meant for that
// from words that would land on something the writer has not read yet.
import { useEffect, useMemo, useRef } from 'react';
import { on } from '@/lib/bus';
import { notify } from '@/lib/notify';
import { TYPED, contentOf, same } from '@/lib/outbox';
import { useCard } from '@/stores/card';
import type { SquarePatch } from '@/types';

const WAIT_MS = 500;

export interface SquareSaver {
  /** Queue a change. `now` saves it (and anything waiting) at once. */
  save: (patch: SquarePatch, now?: boolean) => void;
  /** A field is left, and shows what the card holds again: save whatever is still waiting. */
  flush: () => void;
  /** Keep what is saved from here on to this phone, or (false) let everything go to the card. */
  keepHere: (on: boolean) => void;
  /** The square is being left: save what is waiting and let everything go to the card. */
  finish: () => void;
}

export function useSquareSaver(squareId: string): SquareSaver {
  const waiting = useRef<SquarePatch | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keeping = useRef(false);
  /** Where the words go. A new idea may have to move to another square while its sheet is open. */
  const target = useRef(squareId);
  /** What the square held when the words now being typed were begun. */
  const begunOn = useRef<SquarePatch | null>(null);
  /** What has been saved from here since. Finding that in the square is no news. */
  const own = useRef<SquarePatch[]>([]);

  const { saver, send } = useMemo(() => {
    const onCard = (): SquarePatch | null => {
      const square = useCard.getState().squares.find((s) => s.id === target.current);
      return square ? contentOf(square) : null;
    };
    const send = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const patch = waiting.current;
      if (!patch) return;
      waiting.current = null;

      let seen: SquarePatch | undefined;
      const now = onCard();
      if (begunOn.current && now && TYPED.some((key) => key in patch)) {
        const mine = TYPED.filter((key) => own.current.some((saved) => key in saved && same(saved[key], now[key])));
        seen = { ...begunOn.current, ...Object.fromEntries(mine.map((key) => [key, now[key]])) };
      }
      own.current.push(patch);
      useCard
        .getState()
        .patchSquare(target.current, patch, { hold: keeping.current, seen })
        .catch((error: unknown) => notify.error(error));
    };
    const flush = () => {
      send();
      begunOn.current = null;
      own.current = [];
    };
    const finish = () => {
      flush();
      keeping.current = false;
      void useCard.getState().release(target.current);
    };
    const saver: SquareSaver = {
      save(patch, now = false) {
        if (TYPED.some((key) => key in patch)) begunOn.current ??= onCard();
        waiting.current = { ...(waiting.current ?? {}), ...patch };
        if (timer.current !== null) clearTimeout(timer.current);
        if (now) send();
        else timer.current = setTimeout(send, WAIT_MS);
      },
      flush,
      keepHere(on) {
        if (on === keeping.current) return;
        if (on) keeping.current = true;
        else finish();
      },
      finish,
    };
    return { saver, send };
  }, []);

  useEffect(() => {
    if (target.current === squareId) return;
    // Another square altogether, and not the same idea in a new place (see below).
    saver.finish();
    target.current = squareId;
  }, [saver, squareId]);

  useEffect(
    () =>
      on('ideaMoved', ({ from, to }) => {
        if (from === target.current) target.current = to;
      }),
    [],
  );

  useEffect(() => {
    // Put away, not left: a new idea stays on this phone, written down, until it is. And a
    // field with the cursor in it still shows what was typed, so what it was begun on stands.
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') send();
    };
    document.addEventListener('visibilitychange', whenHidden);
    window.addEventListener('pagehide', send);
    return () => {
      document.removeEventListener('visibilitychange', whenHidden);
      window.removeEventListener('pagehide', send);
      saver.finish();
    };
  }, [saver, send]);

  return saver;
}
