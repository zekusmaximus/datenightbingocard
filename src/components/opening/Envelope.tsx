// An unopened envelope, drawn simply: foil (what you do not know yet) and one flap.
import { cn } from '@/lib/utils';

export function Envelope({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('foil relative block aspect-[3/2] shadow-[0_3px_0_rgba(21,18,63,0.28)]', className)}>
      <svg viewBox="0 0 120 80" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" focusable="false">
        <path d="M0 0 L60 46 L120 0" fill="none" stroke="hsl(var(--ink))" strokeOpacity="0.5" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
