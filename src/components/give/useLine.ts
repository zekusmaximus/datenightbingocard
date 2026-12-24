// The giver's line as a field: typed here, kept on this phone with every keystroke, and
// saved to the card a moment after they stop or leave the field (see drafts.ts).
import { useState } from 'react';
import { cut } from '@/lib/cut';
import type { Board } from '@/types';
import { dropDraft, insistOnDraft, keepDraft, sendDraft, standing, useDraft } from './drafts';
import { LINE_MAX, storedLine } from './line';

export interface LineField {
  text: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  /** Whether the card has it: "written" is only said of a line that has been saved. */
  state: 'blank' | 'unsaved' | 'written';
  /** It could not be sent, and goes out by itself when there is a connection. */
  waiting: boolean;
  /**
   * What was typed here, when the card's line has been changed somewhere else since. The
   * field shows the card's then, and one of the two has to be chosen.
   */
  typedHere: string | null;
  useTyped: () => void;
  keepSaved: () => void;
}

export function useLine(board: Pick<Board, 'id' | 'dedication'>): LineField {
  const line = { boardId: board.id };
  const draft = useDraft(line);
  const saved = storedLine(board.dedication ?? '');
  // While it is being typed the field keeps every space; the card trims the ends.
  const [typing, setTyping] = useState<string | null>(null);

  const clash = draft !== null && standing(draft, saved) === 'overtaken';
  const text = clash ? (saved ?? '') : (typing ?? draft?.text ?? saved ?? '');

  return {
    text,
    onChange: (value) => {
      const next = cut(value, LINE_MAX);
      setTyping(next);
      keepDraft(line, next, storedLine(text));
    },
    onBlur: () => {
      setTyping(null);
      void sendDraft(line);
    },
    state: draft && !clash ? 'unsaved' : saved ? 'written' : 'blank',
    waiting: draft !== null && !clash && draft.waiting,
    typedHere: clash ? draft.text.trim() : null,
    useTyped: () => void insistOnDraft(line),
    keepSaved: () => dropDraft(line),
  };
}
