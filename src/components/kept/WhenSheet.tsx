// "Roughly when?" A date on last year's card is marked after the fact, so a month is
// enough to place it; the exact day can be set by whoever remembers it. Nothing here
// can pick a day that has not come.
import { useEffect, useId, useMemo, useState } from 'react';
import { Sheet } from '@/components/Sheet';
import { today } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { isPastOrToday, monthChoices, monthIndexOf, startingDay } from './kept';

interface WhenSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The card's year: the twelve chips are its months. */
  year: number;
  /** The idea being daubed, so the sheet says what it is about. */
  idea: string;
  /** Extra classes for the paper (last year's skin). */
  className?: string;
  onConfirm: (day: string) => void;
}

export function WhenSheet({ open, onOpenChange, year, idea, className, onConfirm }: WhenSheetProps) {
  const fieldId = useId();
  const todayDay = today();
  const months = useMemo(() => monthChoices(year, todayDay), [year, todayDay]);
  const [day, setDay] = useState('');

  // Each time it opens it starts over: on today while the card's year is still running,
  // otherwise on nothing, because nobody can guess a month of last year.
  useEffect(() => {
    if (open) setDay(startingDay(year, today()) ?? '');
  }, [open, year]);

  const picked = monthIndexOf(day, year);
  const ready = isPastOrToday(day, todayDay);
  const ahead = day !== '' && !ready;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Roughly when?"
      description={idea ? `When ${idea} happened.` : 'When it happened.'}
      className={className}
      footer={
        <button type="button" className="btn btn-printed btn-block" disabled={!ready} onClick={() => ready && onConfirm(day)}>
          Daub it
        </button>
      }
    >
      {idea && <p className="t-body text-ink-soft">{idea}</p>}

      <div role="group" aria-label={`The months of ${year}`} className="mt-4 grid grid-cols-4 gap-2">
        {months.map((month) => (
          <button
            key={month.index}
            type="button"
            className={cn('chip min-h-[44px] w-full justify-center', month.day === null && 'cursor-not-allowed opacity-40')}
            aria-pressed={picked === month.index}
            aria-label={month.name}
            disabled={month.day === null}
            onClick={() => month.day && setDay(month.day)}
          >
            {month.label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        <label className="field-label" htmlFor={fieldId}>
          The day
        </label>
        <input
          id={fieldId}
          type="date"
          className="field min-h-[3rem]"
          value={day}
          max={todayDay}
          onChange={(e) => setDay(e.target.value)}
          aria-describedby={`${fieldId}-hint`}
        />
        {ahead ? (
          <p id={`${fieldId}-hint`} className="field-error" role="alert">
            That day hasn’t come yet. Pick today or earlier.
          </p>
        ) : (
          <p id={`${fieldId}-hint`} className="field-hint">
            A month is enough. Set the day if you remember it.
          </p>
        )}
      </div>
    </Sheet>
  );
}
