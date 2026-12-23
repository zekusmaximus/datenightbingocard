// A text field that saves itself: a moment after typing stops, and when the field is
// left. An empty field is never saved; it goes back to what was there.
import { useCallback, useEffect, useRef, useState } from 'react';

const DEBOUNCE_MS = 500;

export function useSavedText(saved: string, save: (value: string) => void) {
  const [draft, setDraft] = useState(saved);
  const latest = useRef({ draft: saved, saved, save, dirty: false, focused: false });
  const timer = useRef<number | null>(null);

  useEffect(() => {
    latest.current.saved = saved;
    latest.current.save = save;
  });

  // What the other phone typed shows up here, but never under a thumb that is typing.
  useEffect(() => {
    if (!latest.current.dirty && !latest.current.focused) {
      latest.current.draft = saved;
      setDraft(saved);
    }
  }, [saved]);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const state = latest.current;
    if (!state.dirty) return;
    state.dirty = false;
    const value = state.draft.trim();
    if (value !== '' && value !== state.saved) state.save(value);
  }, []);

  // Leaving the page counts as leaving the field.
  useEffect(() => flush, [flush]);

  const onChange = useCallback(
    (value: string) => {
      latest.current.draft = value;
      latest.current.dirty = true;
      setDraft(value);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, DEBOUNCE_MS);
    },
    [flush],
  );

  const onFocus = useCallback(() => {
    latest.current.focused = true;
  }, []);

  const onBlur = useCallback(() => {
    latest.current.focused = false;
    const typed = latest.current.draft.trim();
    flush();
    // Tidy the field: trimmed if it was saved, back to the saved words if it was emptied.
    const shown = typed === '' ? latest.current.saved : typed;
    latest.current.draft = shown;
    setDraft(shown);
  }, [flush]);

  return { value: draft, onChange, onFocus, onBlur };
}
