// The caller, under the foot of the card: what is up next, or "Call a date". It is the
// card's one way out into real life (a called date can be pencilled in and put in a
// calendar) and it never brings anything up by itself: no "called on", no "how long ago".
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Ball } from '@/components/ink/Ball';
import { MiniBlot } from '@/components/ink/Blot';
import { callNumber } from '@/lib/callNumbers';
import { isBeingPrepared, isSealedFor } from '@/lib/cards';
import { now } from '@/lib/clock';
import { formatShortDay, isValidDay, today, weekdayName } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { useCard, useMyPersona } from '@/stores/card';
import { personaName, type Board, type Persona, type Square } from '@/types';
import { CallerSheet } from './CallerSheet';
import { calendarFile, calendarFileName } from './ics';
import './caller.css';

export interface CallerRackProps {
  board: Board;
  squares: Square[];
  /** Open a square's sheet. */
  onOpenSquare: (squareId: string) => void;
}

function saveFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // The download reads the blob after the click returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A bare verb that is really the phone's own date picker. */
function DayButton({ label, value, min, onPick }: { label: string; value: string; min: string; onPick: (day: string) => void }) {
  const openPicker = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    try {
      e.currentTarget.showPicker();
    } catch {
      // Older browsers: the field still takes typed dates.
    }
  };
  return (
    <span className="btn btn-plain caller-day">
      <span aria-hidden="true">{label}</span>
      <input type="date" aria-label={label} value={value} min={min} onChange={(e) => onPick(e.target.value)} onKeyDown={openPicker} />
    </span>
  );
}

function UpNext({
  board,
  square,
  persona,
  onOpen,
  onCallAnother,
}: {
  board: Board;
  square: Square;
  persona: Persona | null;
  onOpen: () => void;
  onCallAnother: () => void;
}) {
  const sealed = isSealedFor(square, persona);
  const author = personaName(board, square.author);
  const title = (square.title ?? '').trim();
  const shown = sealed ? (author ? `a sealed one from ${author}` : 'a sealed one') : title;
  const letter = callNumber(board.id, square.position).letter;

  // A day that has gone by is treated as never pencilled in: it is not shown anywhere.
  const first = today();
  const planned = (square.planned_for ?? '').slice(0, 10);
  const day = isValidDay(planned) && planned >= first ? planned : null;

  const setDay = (value: string) => {
    // A cleared picker rubs the pencil out. Half-typed and past days are ignored.
    if (value !== '' && (!isValidDay(value) || value < first)) return;
    useCard
      .getState()
      .patchSquare(square.id, { planned_for: value === '' ? null : value })
      .catch((error: unknown) => notify.error(error));
  };

  const addToCalendar = () => {
    if (!day) return;
    const file = calendarFile({ uid: square.id, day, title: sealed ? 'A sealed date' : title, description: square.teaser, stamp: now() });
    if (!file) return;
    try {
      saveFile(calendarFileName(day), file);
    } catch {
      notify.error("Couldn't make the calendar file. Try again.");
    }
  };

  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-4">
      {/* The ball is a second way to the same place for a finger; the title is the one in the tab order. */}
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onOpen} className="self-start rounded-full duration-press ease-press active:scale-[0.97]">
        <Ball size={64}>{letter}</Ball>
      </button>
      <div className="min-w-0">
        <h2>
          <button type="button" onClick={onOpen} className="t-heading flex min-h-[44px] w-full items-center break-words text-left [overflow-wrap:anywhere]">
            Up next: {shown}
          </button>
        </h2>
        {day && (
          <p className="t-body italic">
            Pencilled in for {weekdayName(day)}, {formatShortDay(day)}.
          </p>
        )}
        <div className="-ml-1 mt-1 flex flex-wrap gap-x-5">
          <DayButton label={day ? 'Change the day' : 'Pencil it in'} value={day ?? ''} min={first} onPick={setDay} />
          {day && (
            <button type="button" className="btn btn-plain" onClick={addToCalendar}>
              Add to calendar
            </button>
          )}
          <button type="button" className="btn btn-plain" onClick={onCallAnother}>
            Call another
          </button>
        </div>
      </div>
    </div>
  );
}

export function CallerRack({ board, squares, onOpenSquare }: CallerRackProps) {
  const persona = useMyPersona(board.id);
  const [calling, setCalling] = useState(false);

  const upNext = useMemo(() => {
    const square = board.up_next_square_id ? squares.find((s) => s.id === board.up_next_square_id) : undefined;
    return square && square.status === 'filled' ? square : null;
  }, [board.up_next_square_id, squares]);

  // Dates are called once the card belongs to both of them, and not on a kept card.
  if (isBeingPrepared(board) || board.archived_at) return null;

  return (
    <section aria-label="The caller" className="mx-3 mt-6 px-1 pb-3 text-white">
      {upNext ? (
        <UpNext board={board} square={upNext} persona={persona} onOpen={() => onOpenSquare(upNext.id)} onCallAnother={() => setCalling(true)} />
      ) : (
        <button
          type="button"
          onClick={() => setCalling(true)}
          className="grid w-full grid-cols-[64px_minmax(0,1fr)] items-center gap-x-4 text-left duration-press ease-press active:scale-[0.97]"
        >
          <Ball size={64}>
            <MiniBlot seed={`caller-${board.id}`} className="h-[26px] w-[26px]" />
          </Ball>
          <span className="block min-w-0">
            <span className="t-heading block">Call a date</span>
            <span className="t-body mt-1 block italic">Let the caller pick one.</span>
          </span>
        </button>
      )}
      <CallerSheet board={board} squares={squares} open={calling} onOpenChange={setCalling} onOpenSquare={onOpenSquare} />
    </section>
  );
}
