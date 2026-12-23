// Midnight on New Year's Eve, seen with the app open: night floods the screen from
// the countdown ball, the new year drops in numeral by numeral, and ink goes up.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FxPoint } from './fx';
import { useFitText } from './useFitText';
import './fx.css';

const YEAR_PX = 232;
const FADE_MS = 320;
const HOLD_MS = 5200;

export interface MidnightMomentProps {
  year: number;
  /** "Ashley & Jeff", or empty when there is no card to take names from. */
  names: string;
  /** Where the countdown ball was. */
  origin: FxPoint | null;
  reduced: boolean;
  onDone: () => void;
}

export function MidnightMoment({ year, names, origin, reduced, onDone }: MidnightMomentProps) {
  const digits = String(year).split('');
  const greeting = names.trim() === '' ? 'Happy New Year.' : `Happy New Year, ${names.trim()}.`;
  const { ref: yearRef, size } = useFitText<HTMLParagraphElement>(YEAR_PX, String(year));
  const [shown, setShown] = useState(!reduced);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => done.current(), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    const timer = window.setTimeout(leave, HOLD_MS);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leave();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [leave]);

  const delay = (ms: number): CSSProperties | undefined => (reduced ? undefined : { animationDelay: `${ms}ms` });
  const floodFrom = origin ? ({ '--fx-x': `${origin.x}px`, '--fx-y': `${origin.y}px` } as CSSProperties) : undefined;

  return (
    <div
      className="fx-moment fx-flood fx-layer on-night flex flex-col items-center justify-center overflow-hidden px-4 text-center"
      style={{
        ...floodFrom,
        animationDuration: '420ms',
        transitionDuration: `${FADE_MS}ms`,
        opacity: leaving || !shown ? 0 : 1,
        paddingTop: 'calc(var(--safe-top) + 24px)',
        paddingBottom: 'calc(var(--safe-bottom) + 24px)',
      }}
      data-moment="midnight"
    >
      <p ref={yearRef} className="t-numeral inline-block whitespace-nowrap text-white" style={{ fontSize: size }}>
        <span className="visually-hidden">{year}</span>
        {digits.map((digit, i) => (
          <span key={i} aria-hidden="true" className="fx-drop" style={delay(160 + i * 95)}>
            {digit}
          </span>
        ))}
      </p>
      <p className="t-greeting fx-rise mt-6 max-w-[18ch]" style={delay(820)}>
        {greeting}
      </p>

      <button type="button" className="absolute inset-0 h-full w-full cursor-default" aria-label="Carry on" onClick={leave} />
    </div>
  );
}
