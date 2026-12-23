// A text field that saves itself. What is typed shows at once, is sent after a short
// pause, and once more (trimmed) when the field is left or the sheet closes. An edit
// from the other phone arrives unless this phone is in the middle of typing.
import { useCallback, useEffect, useRef, useState } from 'react';
import { textToSave } from './kept';

const PAUSE_MS = 500;

export interface SavedText {
  text: string;
  onChange: (value: string) => void;
  /** Leaving the field: send what is there. */
  onBlur: () => void;
}

export function useSavedText(stored: string | null, save: (value: string | null) => void): SavedText {
  const [text, setText] = useState(stored ?? '');
  const typed = useRef(text);
  /** Something was typed here since the field appeared. A field that was only looked at never writes. */
  const touched = useRef(false);
  /** Typed since the last send: the other phone's edits wait. */
  const dirty = useRef(false);
  /** What the store is known to hold, so this phone's own save coming back is not mistaken for news. */
  const sent = useRef(stored ?? '');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const incoming = stored ?? '';
    if (dirty.current || incoming === sent.current) return;
    sent.current = incoming;
    typed.current = incoming;
    setText(incoming);
  }, [stored]);

  const send = useCallback((leaving: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    if (!touched.current) return;
    dirty.current = false;
    const raw = typed.current;
    const value = textToSave(raw, leaving);
    if (leaving && value !== raw) {
      typed.current = value;
      setText(value);
    }
    if (value === sent.current) return;
    sent.current = value;
    saveRef.current(value === '' ? null : value);
  }, []);

  const onChange = useCallback(
    (value: string) => {
      typed.current = value;
      touched.current = true;
      dirty.current = true;
      setText(value);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => send(false), PAUSE_MS);
    },
    [send],
  );

  const onBlur = useCallback(() => send(true), [send]);

  // Closing the sheet counts as leaving the field.
  useEffect(() => () => send(true), [send]);

  return { text, onChange, onBlur };
}
