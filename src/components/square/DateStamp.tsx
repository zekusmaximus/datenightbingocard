// The day a date happened, stamped in dauber ink like a postmark: the day number over
// the short month. With `onChange` the stamp is a button that opens the phone's own
// date picker; a day that has not happened yet can never be picked.
import { useRef, type ChangeEvent } from 'react';
import { Blot } from '@/components/ink/Blot';
import { formatDay, today } from '@/lib/dates';
import { notify } from '@/lib/notify';
import { pickableDay, stampParts, stampTilt } from './SheetParts';

export interface DateStampProps {
  /** YYYY-MM-DD, local calendar day. */
  day: string | null;
  /** Omit for a read-only stamp. */
  onChange?: (day: string) => void;
  /** Latest day that can be picked (defaults to today). */
  max?: string;
}

const SIZE = 72;

function Face({ day }: { day: string | null }) {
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
        <span className="t-numeral text-[27px]">{parts.day}</span>
        <span className="mt-[3px] font-hall text-[15px] font-bold leading-none">{parts.month}</span>
      </span>
    </span>
  );
}

export function DateStamp({ day, onChange, max }: DateStampProps) {
  const input = useRef<HTMLInputElement>(null);

  if (!onChange) {
    if (!stampParts(day)) return null;
    return (
      <span role="img" aria-label={formatDay(day)} className="inline-flex flex-none">
        <Face day={day} />
      </span>
    );
  }

  const latest = max ?? today();

  const openPicker = () => {
    const el = input.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
        return;
      }
    } catch {
      // Some browsers refuse showPicker here; focusing the field is the next best thing.
    }
    el.focus();
    el.click();
  };

  const onPicked = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value === '' || value === day) return;
    const picked = pickableDay(value, latest);
    if (picked) onChange(picked);
    else notify.info('Pick today or an earlier day.');
  };

  const spoken = formatDay(day);

  return (
    <span className="relative inline-flex flex-none">
      <button
        type="button"
        onClick={openPicker}
        aria-label={spoken ? `${spoken}. Change the day.` : 'Set the day'}
        className="rounded-full transition-transform duration-press ease-press active:scale-[0.97]"
      >
        <Face day={day} />
      </button>
      {/* Only ever opened by the button. It sits under the stamp so the picker appears there. */}
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={day ?? ''}
        max={latest}
        onChange={onPicked}
        className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
        // Sixteen pixels, so an iPhone that focuses the field does not zoom the page.
        style={{ fontSize: 16 }}
      />
    </span>
  );
}
