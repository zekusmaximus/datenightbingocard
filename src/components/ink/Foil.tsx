// Foil: what you do not know yet. A sealed square, a scratch panel, an unopened envelope.
import { useEffect, useState, type ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { cn } from '@/lib/utils';

interface FoilProps {
  children?: ReactNode;
  className?: string;
  /** Let a glint cross it now and then (one square at a time is plenty). */
  glint?: boolean;
}

export function Foil({ children, className, glint = false }: FoilProps) {
  const reduced = useReducedMotion();
  const [glinting, setGlinting] = useState(false);

  useEffect(() => {
    if (!glint || reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (delay: number) => {
      timer = setTimeout(() => {
        setGlinting(true);
        timer = setTimeout(() => {
          setGlinting(false);
          schedule(12_000 + Math.random() * 8_000);
        }, 950);
      }, delay);
    };
    schedule(2_500 + Math.random() * 4_000);
    return () => clearTimeout(timer);
  }, [glint, reduced]);

  return (
    <span className={cn('foil relative block overflow-hidden', className)}>
      {children}
      {glinting && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-glint"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.85), transparent)' }}
        />
      )}
    </span>
  );
}
