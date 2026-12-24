// The Bingo moment: hall blue floods the screen from where the ink landed, the line
// is daubed again on a little card, and the call comes down like a stamp.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { lineStreak } from '@/components/card/BingoGrid';
import { Blot, INK_PINK } from '@/components/ink/Blot';
import { SQUARE_COUNT, type BingoLine } from '@/lib/bingo';
import { buzz, play } from '@/lib/sound';
import { fx, type FxPoint } from './fx';
import { FULL_HOUSE_CALL, FULL_HOUSE_SUBTITLE, callFor, callLines, creditFor, inkOrder, rippleOrder, subtitleFor } from './moments';
import { useFitText } from './useFitText';
import './fx.css';

const CALL_PX = 128;
const FADE_MS = 220;

/** When each thing happens, in milliseconds from the start. */
const LINE_TIMING = { ink: 110, inkStep: 60, slam: 330, impact: 520, subtitle: 640, credit: 760, leave: 2350 };
const FULL_TIMING = { ink: 110, inkStep: 22, slam: 620, impact: 810, subtitle: 940, credit: 1060, leave: 4300 };

export interface BingoMomentProps {
  boardId: string;
  /** The lines this daub finished. May be empty for a full house reported on its own. */
  lines: readonly BingoLine[];
  full: boolean;
  /** The other person's name when they were the one who daubed; empty otherwise. */
  daubedBy: string;
  /** False when the lines came from several daubs made while this phone was closed. */
  together: boolean;
  /** Where the ink landed on screen, if it was on screen. */
  origin: FxPoint | null;
  /** The square that did it, when known. */
  position: number | null;
  reduced: boolean;
  onDone: () => void;
}

export function BingoMoment({ boardId, lines, full, daubedBy, together, origin, position, reduced, onDone }: BingoMomentProps) {
  const timing = full ? FULL_TIMING : LINE_TIMING;
  const call = full ? FULL_HOUSE_CALL : callFor(lines, together);
  const subtitle = full ? FULL_HOUSE_SUBTITLE : subtitleFor(lines, together);
  const credit = creditFor(daubedBy, !together);
  const pieces = useMemo(() => callLines(call), [call]);
  const order = useMemo(() => (full ? rippleOrder(position) : inkOrder(lines)), [full, lines, position]);
  const turn = useMemo(() => new Map(order.map((cell, i) => [cell, i])), [order]);

  const { ref: callRef, size } = useFitText<HTMLParagraphElement>(CALL_PX, call);
  // With less motion the whole sheet cross-fades in; otherwise the flood is the entrance.
  const [shown, setShown] = useState(!reduced);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  const leave = useCallback(() => setLeaving(true), []);
  /** Whether the finger came down on this moment, and not on what was there before it. */
  const pressed = useRef(false);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => done.current(), FADE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    const frame = requestAnimationFrame(() => setShown(true));

    play('streak');
    at(reduced ? 0 : timing.impact, () => {
      play('bingo');
      buzz(full ? [30, 40, 30, 40, 120] : [30, 40, 90]);
      // Ink jumps out from under the call as it lands.
      const box = callRef.current?.getBoundingClientRect();
      if (box) fx.burst({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, { count: 30, power: 2.1 });
      if (full) fx.fireworks({ durationMs: 5000 });
      else fx.rain({ count: 30, durationMs: 1500 });
    });
    at(timing.leave, leave);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leave();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener('keydown', onKey);
    };
    // One run per moment: the parent gives each moment its own key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const delay = (ms: number): CSSProperties | undefined => (reduced ? undefined : { animationDelay: `${ms}ms` });
  const floodFrom = origin ? ({ '--fx-x': `${origin.x}px`, '--fx-y': `${origin.y}px` } as CSSProperties) : undefined;

  return (
    <div
      className="fx-moment fx-flood fx-layer on-blue flex flex-col items-center justify-center overflow-hidden px-5 text-center"
      style={{
        ...floodFrom,
        opacity: leaving || !shown ? 0 : 1,
        paddingTop: 'calc(var(--safe-top) + 72px)',
        paddingBottom: 'calc(var(--safe-bottom) + 40px)',
      }}
      data-moment={full ? 'full-house' : 'bingo'}
    >
      {/* The line itself, daubed again on a little card. */}
      <div className="relative w-[min(40vw,168px)] flex-none" aria-hidden="true">
        <div className="grid grid-cols-5 gap-[2px]">
          {Array.from({ length: SQUARE_COUNT }, (_, cell) => {
            const index = turn.get(cell);
            return (
              <div key={cell} className="paper relative aspect-square">
                {index !== undefined && (
                  <span className="absolute inset-0 animate-bloom" style={delay(timing.ink + index * timing.inkStep)}>
                    <Blot seed={`${boardId}:${cell}`} specks={false} />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {!full && (
          <svg viewBox="0 0 500 500" preserveAspectRatio="none" className="ink-multiply pointer-events-none absolute inset-0 h-full w-full" focusable="false">
            {lines.map((line, i) => (
              <path
                key={line.id}
                d={lineStreak(line, boardId)}
                fill={INK_PINK}
                opacity={0.5}
                className="animate-fade-in"
                style={delay(timing.ink + (i + 1) * 5 * timing.inkStep)}
              />
            ))}
          </svg>
        )}
      </div>

      <p
        ref={callRef}
        className="t-numeral mt-7 inline-block whitespace-nowrap text-white"
        style={{ fontSize: size, lineHeight: 0.9 }}
      >
        {pieces.map((piece, i) => (
          <span key={piece} className="fx-slam block" style={delay(timing.slam + i * 90)}>
            {piece}
          </span>
        ))}
      </p>
      {subtitle !== '' && (
        <p className="t-greeting fx-rise mt-5" style={delay(timing.subtitle)}>
          {subtitle}
        </p>
      )}
      {credit !== '' && (
        <p className="t-body fx-rise mt-2" style={delay(timing.credit)}>
          {credit}
        </p>
      )}

      {/* It can come up under a finger that is just lifting off something else, and that would
          press it away unseen. A press without a finger (`detail` is 0 then) always counts. */}
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-default"
        aria-label="Carry on"
        onPointerDown={() => (pressed.current = true)}
        onClick={(event) => {
          if (pressed.current || event.detail === 0) leave();
        }}
      />
    </div>
  );
}
