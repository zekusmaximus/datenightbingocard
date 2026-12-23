// A daubed square: the day it happened, how it was, the photos, a line from each of
// them. Everything here can still be added to or changed later.
import { useId, useState } from 'react';
import { formatDay } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Board, Square, SquarePatch } from '@/types';
import { Dabs } from './Dabs';
import { DateStamp } from './DateStamp';
import { LinesEditor } from './LinesEditor';
import { PhotoStrip } from './PhotoStrip';
import type { SquareSaver } from './SheetSaver';

interface SheetMemoryProps {
  board: Board;
  square: Square;
  saver: SquareSaver;
  /** The line under the title: the idea's hint, or what the free space stands for. */
  line: string;
}

export function SheetMemory({ board, square, saver, line }: SheetMemoryProps) {
  const notesId = useId();
  // Notes are last year's field: shown where there are some, and kept on screen while they
  // are edited. They follow the card, except while somebody is typing here.
  const [typed, setTyped] = useState<string | null>(null);
  const notes = typed ?? square.date_notes ?? '';
  const [hasNotes, setHasNotes] = useState(false);
  if (!hasNotes && notes.trim() !== '') setHasNotes(true);

  const patch = (change: SquarePatch) => {
    useCard
      .getState()
      .patchSquare(square.id, change)
      .catch((error: unknown) => notify.error(error));
  };

  return (
    <div className="animate-fade-in">
      {line && <p className="t-teaser mt-1">{line}</p>}
      <hr className="rule mt-4" />

      <div className="mt-4 flex items-center gap-3">
        <DateStamp day={square.completed_at} onChange={(day) => patch({ completed_at: day })} />
        <div className="min-w-0">
          <p className="t-label">{square.completed_at ? `Daubed on ${formatDay(square.completed_at)}` : 'Daubed'}</p>
          <p className="t-caption mt-1 italic text-ink-soft">Tap the stamp to change the day.</p>
        </div>
      </div>

      <div className="mt-4">
        <p className="field-label" aria-hidden="true">
          How was it?
        </p>
        <Dabs value={square.vibe_rating} onChange={(rating) => patch({ vibe_rating: rating })} label="How was it?" />
      </div>

      <div className="mt-4">
        <PhotoStrip squareId={square.id} canAdd canRemove={board.archived_at === null} />
      </div>

      <div className="mt-5">
        <LinesEditor board={board} square={square} editable />
      </div>

      {hasNotes && (
        <div className="mt-5">
          <label className="field-label" htmlFor={notesId}>
            Notes
          </label>
          <textarea
            id={notesId}
            className="field scroll-mb-6 scroll-mt-28"
            rows={3}
            value={notes}
            autoCapitalize="sentences"
            onChange={(e) => {
              setTyped(e.target.value);
              saver.save({ date_notes: e.target.value.trim() === '' ? null : e.target.value.trim() });
            }}
            onBlur={() => {
              saver.flush();
              setTyped(null);
            }}
          />
        </div>
      )}
    </div>
  );
}
