// The caller, under the foot of the card: what is up next, or "Call a date". It is the
// card's one way out into real life (a called date can be penciled in and put in a
// calendar) and it never brings anything up by itself: no "called on", no "how long ago".
import { useMemo, useState } from 'react';
import { DayPicker } from '@/components/DayPicker';
import { Ball } from '@/components/ink/Ball';
import { MiniBlot } from '@/components/ink/Blot';
import { callNumber } from '@/lib/callNumbers';
import { isBeingPrepared, isSealedFor } from '@/lib/cards';
import { now } from '@/lib/clock';
import { formatShortDay, isValidDay, today, weekdayName } from '@/lib/dates';
import { isIos } from '@/lib/device';
import { notify } from '@/lib/notify';
import { saveFiles } from '@/lib/saveFile';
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

  // A day that has gone by is treated as never penciled in: it is not shown anywhere.
  const first = today();
  const planned = (square.planned_for ?? '').slice(0, 10);
  const day = isValidDay(planned) && planned >= first ? planned : null;

  const setDay = (value: string) => {
    // A cleared picker rubs the pencil out.
    if (value !== '' && !isValidDay(value)) return;
    if (value !== '' && value < first) {
      notify.info('Pick today or a later day.');
      return;
    }
    useCard
      .getState()
      .patchSquare(square.id, { planned_for: value === '' ? null : value })
      .catch((error: unknown) => notify.error(error));
  };

  const addToCalendar = () => {
    if (!day) return;
    const file = calendarFile({ uid: square.id, day, title: sealed ? 'A sealed date' : title, description: square.teaser, stamp: now() });
    if (!file) return;
    // Straight from the tap, with nothing in between: an iPhone insists.
    saveFiles([new File([file], calendarFileName(day), { type: 'text/calendar' })]).catch(() =>
      notify.error("Couldn’t make the calendar file. Try again."),
    );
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
            Penciled in for {weekdayName(day)}, {formatShortDay(day)}.
          </p>
        )}
        <div className="-ml-1 mt-1 flex flex-wrap gap-x-5">
          <DayPicker label={day ? 'Change the day' : 'Pencil it in'} day={day} min={first} onPick={setDay} className="btn btn-plain">
            {day ? 'Change the day' : 'Pencil it in'}
          </DayPicker>
          {day && (
            <button type="button" className="btn btn-plain" onClick={addToCalendar}>
              {isIos() ? 'Share the date' : 'Add to calendar'}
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
