// The phone's own date picker behind something that looks like ours.
//
// It is a real date input laid invisibly over its face, because that is the only way
// that works everywhere: an iPhone opens its picker when the input itself is touched,
// and quietly ignores a script that asks for it.
import { useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface DayPickerProps {
  /** Spoken name: what picking a day here does. */
  label: string;
  /** YYYY-MM-DD, or null. */
  day: string | null;
  min?: string;
  max?: string;
  /**
   * Called with whatever the picker holds, "" when it was cleared. Check it before use: an
   * iPhone's calendar offers every day, whatever `min` and `max` say.
   */
  onPick: (value: string) => void;
  /** What is seen. Hidden from screen readers: the input speaks for itself. */
  children: ReactNode;
  className?: string;
}

export function DayPicker({ label, day, min, max, onPick, children, className }: DayPickerProps) {
  // On a computer a year is typed digit by digit, and every digit is reported as a whole
  // day: in the year 2, then 20, then 202. Such a day stays in the field until it is one.
  const [halfTyped, setHalfTyped] = useState<string | null>(null);
  const onChange = ({ target: { value } }: ChangeEvent<HTMLInputElement>) => {
    const half = value !== '' && value < '1000';
    setHalfTyped(half ? value : null);
    if (!half) onPick(value);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    try {
      event.currentTarget.showPicker();
    } catch {
      // Older browsers: the field still takes a typed date.
    }
  };
  return (
    <span className={cn('day-picker', className)}>
      <span aria-hidden="true" className="contents">
        {children}
      </span>
      <input
        type="date"
        aria-label={label}
        value={halfTyped ?? day ?? ''}
        min={min}
        max={max}
        onChange={onChange}
        onBlur={() => setHalfTyped(null)}
        onKeyDown={onKeyDown}
      />
    </span>
  );
}
