// "How was it?" in dauber ink: five small dabs. The ones up to the rating are inked;
// the rest are dashed rings waiting for ink.
//
// The ink is the skin's own (the "heart" colour role: dauber pink on a hall sheet,
// last year's red inside .skin-2026), so the row also sits right on a kept card.
import { useRef, useState, type KeyboardEvent } from 'react';
import { MiniBlot } from '@/components/ink/Blot';
import { cn } from '@/lib/utils';
import { DAB_COUNT, dabValue, stepDab, tapDab } from './SheetParts';

export interface DabsProps {
  /** 1 to 5, or null when not rated. */
  value: number | null;
  /** Omit for a read-only row. Tapping the current value again clears it (null). */
  onChange?: (value: number | null) => void;
  /** Dab diameter in pixels. */
  size?: number;
  /** Accessible name, e.g. "How was it?". */
  label?: string;
}

const STEPS = Array.from({ length: DAB_COUNT }, (_, i) => i + 1);
const MIN_TARGET = 44;

function Dab({ step, inked, size, bloom }: { step: number; inked: boolean; size: number; bloom: boolean }) {
  return inked ? (
    <span aria-hidden="true" className={cn('block flex-none text-heart', bloom && 'animate-bloom')} style={{ width: size, height: size }}>
      <MiniBlot seed={`dab-${step}`} color="currentColor" className="h-full w-full" />
    </span>
  ) : (
    <span
      aria-hidden="true"
      className="block flex-none rounded-full border-[2.5px] border-dashed border-heart"
      style={{ width: size, height: size }}
    />
  );
}

export function Dabs({ value, onChange, size = 30, label }: DabsProps) {
  const current = dabValue(value);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  // The rating before the last tap on this phone: dabs above it were inked just now and bloom.
  const [inkedFrom, setInkedFrom] = useState<number | null>(null);

  if (!onChange) {
    // Nobody can fill a read-only row, so an unrated date shows no empty rings at all.
    if (current === null) return null;
    const rating = `${current} of ${DAB_COUNT}`;
    return (
      <span role="img" aria-label={label ? `${label} ${rating}` : rating} className="inline-flex align-middle" style={{ gap: Math.round(size * 0.3) }}>
        {STEPS.map((step) => (
          <Dab key={step} step={step} inked={step <= current} size={size} bloom={false} />
        ))}
      </span>
    );
  }

  const set = (next: number | null) => {
    setInkedFrom(current ?? 0);
    onChange(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = stepDab(current, e.key);
    if (next === null) return;
    e.preventDefault();
    if (next !== current) set(next);
    buttons.current[next - 1]?.focus();
  };

  const target = Math.max(MIN_TARGET, size + 14);
  const tabStop = current ?? 1;

  return (
    // Each dab's touch target is wider than its ink; pulling the row out by the
    // difference keeps the ink itself flush with whatever sits above it.
    <div role="radiogroup" aria-label={label} className="inline-flex" style={{ marginInline: -(target - size) / 2 }} onKeyDown={onKeyDown}>
      {STEPS.map((step) => (
        <button
          key={step}
          ref={(el) => {
            buttons.current[step - 1] = el;
          }}
          type="button"
          role="radio"
          aria-checked={current === step}
          aria-label={`${step} of ${DAB_COUNT}`}
          tabIndex={step === tabStop ? 0 : -1}
          onClick={() => set(tapDab(current, step))}
          className="flex flex-none items-center justify-center rounded-full transition-transform duration-press ease-press active:scale-[0.92]"
          style={{ width: target, height: target }}
        >
          <Dab
            key={current !== null && step <= current ? 'ink' : 'ring'}
            step={step}
            inked={current !== null && step <= current}
            size={size}
            bloom={inkedFrom !== null && step > inkedFrom}
          />
        </button>
      ))}
    </div>
  );
}
