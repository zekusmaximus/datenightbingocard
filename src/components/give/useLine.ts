// The giver's line as a field: typed here, saved to the card a moment after they stop,
// and when they leave the field or the page.
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Board } from '@/types';
import { LINE_MAX, storedLine } from './line';

const SAVE_AFTER_MS = 500;

export interface LineField {
  text: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  /** Saves what is typed now. Resolves when every save so far has landed or failed. */
  save: () => Promise<void>;
}

export function useLine(board: Pick<Board, 'id' | 'dedication'>): LineField {
  const [text, setText] = useState(board.dedication ?? '');
  /** What is in the field right now. */
  const typed = useRef(text);
  /** The last value handed to the card. */
  const sent = useRef<string | null>(board.dedication ?? null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const saving = useRef(0);
  const failed = useRef(false);
  const editing = useRef(false);

  const save = useCallback((): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const value = storedLine(typed.current);
    if (value === sent.current && !failed.current) return queue.current;
    sent.current = value;
    failed.current = false;
    saving.current += 1;
    // One at a time and in order: unlike squares, the card's own fields are not queued
    // by the store, and two saves in flight could land the wrong way round.
    queue.current = queue.current.then(async () => {
      try {
        // A newer save is already waiting behind this one: let that one do the work.
        if (sent.current !== value) return;
        await useCard.getState().patchBoard(board.id, { dedication: value });
      } catch (error) {
        failed.current = true;
        notify.error(error);
      } finally {
        saving.current -= 1;
      }
    });
    return queue.current;
  }, [board.id]);

  // The card's copy changes when a save lands, fails (the store puts the old line
  // back) or is edited from another screen. Take it only when nothing typed here is
  // still on its way: a failed save must not wipe the words out of the field.
  useEffect(() => {
    if (editing.current || timer.current || saving.current > 0 || failed.current) return;
    const stored = board.dedication ?? null;
    if (stored === storedLine(typed.current)) return;
    typed.current = stored ?? '';
    sent.current = stored;
    setText(stored ?? '');
  }, [board.dedication]);

  // Leaving the page (to rehearse, to touch up last year's dates) saves what is typed.
  useEffect(
    () => () => {
      if (timer.current || failed.current) void save();
    },
    [save],
  );

  const onChange = useCallback(
    (value: string) => {
      const next = value.slice(0, LINE_MAX);
      typed.current = next;
      setText(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void save();
      }, SAVE_AFTER_MS);
    },
    [save],
  );

  const onFocus = useCallback(() => {
    editing.current = true;
  }, []);

  const onBlur = useCallback(() => {
    editing.current = false;
    void save();
  }, [save]);

  return { text, onChange, onFocus, onBlur, save };
}
