// Saving while someone types. Changes to a square are gathered for half a second
// after the last keystroke, then sent as one patch; anything still waiting goes when
// the field is left, when the sheet closes, and when the app is put away.
import { useEffect, useMemo, useRef } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { SquarePatch } from '@/types';

const WAIT_MS = 500;

export interface SquareSaver {
  /** Queue a change. `now` sends it (and anything waiting) at once. */
  save: (patch: SquarePatch, now?: boolean) => void;
  /** Send whatever is still waiting. */
  flush: () => void;
}

export function useSquareSaver(squareId: string): SquareSaver {
  const waiting = useRef<SquarePatch | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saver = useMemo<SquareSaver>(() => {
    const flush = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      const patch = waiting.current;
      if (!patch) return;
      waiting.current = null;
      useCard
        .getState()
        .patchSquare(squareId, patch)
        .catch((error: unknown) => notify.error(error));
    };
    return {
      save(patch, now = false) {
        waiting.current = { ...(waiting.current ?? {}), ...patch };
        if (timer.current !== null) clearTimeout(timer.current);
        if (now) flush();
        else timer.current = setTimeout(flush, WAIT_MS);
      },
      flush,
    };
  }, [squareId]);

  useEffect(() => {
    const whenHidden = () => {
      if (document.visibilityState === 'hidden') saver.flush();
    };
    document.addEventListener('visibilitychange', whenHidden);
    window.addEventListener('pagehide', saver.flush);
    return () => {
      document.removeEventListener('visibilitychange', whenHidden);
      window.removeEventListener('pagehide', saver.flush);
      saver.flush();
    };
  }, [saver]);

  return saver;
}
