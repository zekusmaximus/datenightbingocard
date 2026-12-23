// A tick box on a printed form: a square the printer made, in the printer's blue.
// Ticked, it holds a ball, because what it marks has not happened yet: an idea that
// comes along to next year, a way of making the card. Pink ink is for what has.
import { Ball } from '@/components/ink/Ball';
import { cn } from '@/lib/utils';

interface TickMarkProps {
  on: boolean;
  /** A ring instead of a box: one choice of several, rather than any of many. */
  round?: boolean;
  /** Ticked a moment ago, by hand: let the ball appear rather than snap in. */
  fresh?: boolean;
  className?: string;
}

export function TickMark({ on, round = false, fresh = false, className }: TickMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-7 w-7 flex-none items-center justify-center border-2 border-hall',
        on ? 'bg-hall' : 'bg-white',
        round && 'rounded-full',
        className,
      )}
    >
      {on && <Ball size={14} className={fresh ? 'animate-fade-in' : undefined} />}
    </span>
  );
}
