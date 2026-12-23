// Saving while someone types. Changes to a square are gathered for half a second
// after the last keystroke, then saved as one patch; anything still waiting goes when
// the field is left, when the sheet closes, and when the app is put away.
//
// A new idea is different: until the form is left, nobody can know whether it is going
// to be a surprise. So while a blank square is being written its words are kept on this
// phone (they survive the app being closed) and go to the card when the writer is done.
import { useEffect, useMemo, useRef } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { SquarePatch } from '@/types';

const WAIT_MS = 500;

export interface SquareSaver {
  /** Queue a change. `now` saves it (and anything waiting) at once. */
  save: (patch: SquarePatch, now?: boolean) => void;
  /** Save whatever is still waiting. */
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

  const saver = useMemo<SquareSaver>(() => {
    const flush = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const patch = waiting.current;
      if (!patch) return;
      waiting.current = null;
      useCard
        .getState()
        .patchSquare(squareId, patch, { hold: keeping.current })
        .catch((error: unknown) => notify.error(error));
    };
    const finish = () => {
      flush();
      keeping.current = false;
      void useCard.getState().release(squareId);
    };
    return {
      save(patch, now = false) {
        waiting.current = { ...(waiting.current ?? {}), ...patch };
        if (timer.current !== null) clearTimeout(timer.current);
        if (now) flush();
        else timer.current = setTimeout(flush, WAIT_MS);
      },
      flush,
      keepHere(on) {
        if (on === keeping.current) return;
        if (on) keeping.current = true;
        else finish();
      },
      finish,
    };
  }, [squareId]);

  useEffect(() => {
    // Put away, not left: a new idea stays on this phone, written down, until it is.
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') saver.flush();
    };
    document.addEventListener('visibilitychange', whenHidden);
    window.addEventListener('pagehide', saver.flush);
    return () => {
      document.removeEventListener('visibilitychange', whenHidden);
      window.removeEventListener('pagehide', saver.flush);
      saver.finish();
    };
  }, [saver]);

  return saver;
}
