// A date that happened, on last year's card: when it was, how it was, its photos, a
// line from each of them and the notes they wrote at the time. All of it can still be
// added to after the card is kept; only the idea itself is fixed.
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Dabs } from '@/components/square/Dabs';
import { DateStamp } from '@/components/square/DateStamp';
import { LinesEditor } from '@/components/square/LinesEditor';
import { PhotoStrip } from '@/components/square/PhotoStrip';
import { useSquareSaver } from '@/components/square/SheetSaver';
import { notify } from '@/lib/notify';
import { skinFor } from '@/lib/skin';
import { useCard } from '@/stores/card';
import type { Board, Square, SquarePatch } from '@/types';
import { happenedText } from './kept';

interface KeptMemoryProps {
  board: Board;
  square: Square;
  /** "Lift the daub" was tapped: the sheet asks before it does. */
  onLift: () => void;
}

export function KeptMemory({ board, square, onLift }: KeptMemoryProps) {
  const id = useId();
  const teaser = (square.teaser ?? '').trim();
  const when = happenedText(board, square.completed_at);

  const patch = (fields: SquarePatch) => {
    useCard
      .getState()
      .patchSquare(square.id, fields)
      .catch((error: unknown) => notify.error(error));
  };

  const saver = useSquareSaver(square.id);
  // The notes follow the card, except while somebody is typing here.
  const [typed, setTyped] = useState<string | null>(null);
  const notes = typed ?? square.date_notes ?? '';

  // The notes grow with what is written, so a long one reads whole instead of in a slot.
  const notesRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  }, [notes]);

  return (
    <div>
      {teaser && <p className="t-teaser text-ink-soft">{teaser}</p>}

      <div className="mt-3 flex items-center gap-3">
        <DateStamp day={square.completed_at} onChange={(day) => patch({ completed_at: day })} monthOnly={skinFor(board) === '2026'} />
        <div className="min-w-0">
          {when && <p className="t-heading">{when}</p>}
          <p className="t-caption text-ink-soft">Tap the stamp to {square.completed_at ? 'change' : 'set'} the day.</p>
        </div>
      </div>

      <div className="mt-5">
        <p className="field-label">How was it?</p>
        <Dabs value={square.vibe_rating} onChange={(value) => patch({ vibe_rating: value })} label="How was it?" />
      </div>

      <div className="mt-5">
        <PhotoStrip squareId={square.id} canAdd canRemove={!board.archived_at} />
      </div>

      <div className="mt-5">
        <LinesEditor board={board} square={square} editable />
      </div>

      <div className="mt-5">
        <label className="field-label" htmlFor={`${id}-notes`}>
          Notes
        </label>
        <textarea
          id={`${id}-notes`}
          ref={notesRef}
          className="field overflow-hidden"
          // It sizes itself; the kit's drag handle would only fight that.
          style={{ resize: 'none' }}
          rows={3}
          value={notes}
          maxLength={4000}
          onChange={(e) => {
            setTyped(e.target.value);
            const text = e.target.value.trim();
            saver.save({ date_notes: text === '' ? null : text });
          }}
          onBlur={() => {
            saver.flush();
            setTyped(null);
          }}
        />
      </div>

      <div className="mt-3 flex justify-end">
        <button type="button" className="btn btn-plain btn-small" onClick={onLift}>
          Lift the daub
        </button>
      </div>

    </div>
  );
}
