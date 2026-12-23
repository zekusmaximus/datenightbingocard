// The day a date happened, stamped in dauber ink like a postmark: the day number over
// the short month. With `onChange` the stamp opens the phone's own date picker; a day
// that has not happened yet can never be picked.
import { DayPicker } from '@/components/DayPicker';
import { Blot } from '@/components/ink/Blot';
import { formatDay, monthName, parseDay, today } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { pickableDay, stampParts, stampTilt } from './SheetParts';

export interface DateStampProps {
  /** YYYY-MM-DD, local calendar day. */
  day: string | null;
  /** Omit for a read-only stamp. */
  onChange?: (day: string) => void;
  /** Latest day that can be picked (defaults to today). */
  max?: string;
  /**
   * Stamp the month alone. The 2026 app stored the day a box was ticked by the clock in
   * Greenwich, which for an evening is the wrong day: it is not shown as if it were known.
   */
  monthOnly?: boolean;
}

const SIZE = 72;

function Face({ day, monthOnly }: { day: string | null; monthOnly: boolean }) {
  const parts = stampParts(day);
  if (!parts) {
    // No day yet: a ring waiting for its ink, like an unfilled dab.
    return (
      <span
        aria-hidden="true"
        className="flex items-center justify-center rounded-full border-[2.5px] border-dashed border-heart text-center"
        style={{ width: SIZE, height: SIZE }}
      >
        <span className="t-small-label text-foreground">
          Set the
          <br />
          day
        </span>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="relative flex items-center justify-center"
      style={{ width: SIZE, height: SIZE, transform: `rotate(${stampTilt(day)}deg)` }}
    >
      {/* The skin's own ink: dauber pink on a hall sheet, last year's red on a kept card. */}
      <span className="absolute inset-0 text-heart">
        <Blot seed={`stamp:${day}`} radius={45} color="currentColor" />
      </span>
      <span className="relative flex flex-col items-center text-foreground">
        {monthOnly ? (
          <span className="t-numeral text-[25px]">{parts.month}</span>
        ) : (
          <>
            <span className="t-numeral text-[27px]">{parts.day}</span>
            <span className="mt-[3px] font-hall text-[15px] font-bold leading-none">{parts.month}</span>
          </>
        )}
      </span>
    </span>
  );
}

export function DateStamp({ day, onChange, max, monthOnly = false }: DateStampProps) {
  const date = parseDay(day);
  const spoken = date && monthOnly ? `${monthName(day)} ${date.getFullYear()}` : formatDay(day);

  if (!onChange) {
    if (!stampParts(day)) return null;
    return (
      <span role="img" aria-label={spoken} className="inline-flex flex-none">
        <Face day={day} monthOnly={monthOnly} />
      </span>
    );
  }

  const latest = max ?? today();
  const onPicked = (value: string) => {
    // A cleared picker changes nothing: a date that happened has a day.
    if (value === '' || value === day) return;
    const picked = pickableDay(value, latest);
    if (picked) onChange(picked);
    else notify.info('Pick today or an earlier day.');
  };

  return (
    <DayPicker
      label={spoken ? `${spoken}. ${monthOnly ? 'Set' : 'Change'} the day.` : 'Set the day'}
      day={day}
      max={latest}
      onPick={onPicked}
      className="inline-flex flex-none rounded-full transition-transform duration-press ease-press active:scale-[0.97]"
    >
      <Face day={day} monthOnly={monthOnly} />
    </DayPicker>
  );
}
