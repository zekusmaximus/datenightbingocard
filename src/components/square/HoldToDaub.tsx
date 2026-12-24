// The dauber ring: press and hold, and ink grows from the middle until it fills the
// ring. Letting go early takes the ink back; holding to the end makes the mark.
//
// The hold is the deliberate gesture, not the only way in. A quick press from the
// keyboard, a click that no press led up to (a screen reader, a switch) and anyone
// who has asked for less motion get a plain "are you sure" instead.
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { Confirm } from '@/components/Confirm';
import { Blot, INK_PINK } from '@/components/ink/Blot';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { isMadeUpTouch } from '@/lib/device';
import { blotOffset, blotSpecks, hashSeed } from '@/lib/ink';
import { cn } from '@/lib/utils';
import { HOLD_MS, RECEDE_MS, holdConfirmCopy } from './SheetParts';

export interface HoldToDaubProps {
  /** Called once when the hold completes and the ink takes. */
  onDaub: () => void;
  /** Words inside the ring. */
  label?: string;
  disabled?: boolean;
  /** Diameter in pixels. */
  size?: number;
  /** What the "are you sure" sheet says under its title. Defaults to a line about daubing. */
  confirmBody?: string;
}

type Phase = 'idle' | 'holding' | 'done';

const INK_RADIUS = 48;
/** How far a thumb may wander off the ring before the hold is let go. */
const SLIP_PX = 28;
/** If the ring is still on screen this long after its ink took, it becomes usable again. */
const SETTLE_MS = 1400;
/** A click this soon after a press ended belongs to that press. */
const CLICK_AFTER_PRESS_MS = 700;

const isHoldKey = (key: string) => key === ' ' || key === 'Enter';

export function HoldToDaub({ onDaub, label = 'Hold to daub', disabled = false, size = 132, confirmBody }: HoldToDaubProps) {
  const reduced = useReducedMotion();
  const hintId = useId();
  const [phase, setPhase] = useState<Phase>('idle');
  const [asking, setAsking] = useState(false);

  const phaseRef = useRef<Phase>('idle');
  const holdTimer = useRef<number | null>(null);
  const settleTimer = useRef<number | null>(null);
  const pointer = useRef<number | null>(null);
  const keyDown = useRef(false);
  const pressEndedAt = useRef(Number.NEGATIVE_INFINITY);
  /** When the press under way began, by the event's own clock. */
  const pressedAt = useRef(0);
  const onDaubRef = useRef(onDaub);
  useEffect(() => {
    onDaubRef.current = onDaub;
  }, [onDaub]);

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const complete = useCallback(() => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (phaseRef.current === 'done') return;
    go('done');
    onDaubRef.current();
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => go('idle'), SETTLE_MS);
  }, [go]);

  const begin = useCallback(() => {
    if (phaseRef.current !== 'idle') return;
    go('holding');
    holdTimer.current = window.setTimeout(complete, HOLD_MS);
  }, [complete, go]);

  /** Lets go of the ring. True when the hold had not finished. */
  const letGo = useCallback((): boolean => {
    if (phaseRef.current !== 'holding') return false;
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
    go('idle');
    return true;
  }, [go]);

  useEffect(
    () => () => {
      if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (disabled || reduced) letGo();
  }, [disabled, reduced, letGo]);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (reduced || disabled || pointer.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointer.current = e.pointerId;
    pressedAt.current = e.timeStamp;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; the hold simply ends when it is let go.
    }
    begin();
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect();
    const away = Math.hypot(e.clientX - (box.left + box.width / 2), e.clientY - (box.top + box.height / 2));
    if (away > box.width / 2 + SLIP_PX) letGo();
  };
  const onPointerEnd = (e: PointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    // VoiceOver's double tap leads up to its click with a touch: that click still asks.
    pressEndedAt.current = isMadeUpTouch(pressedAt.current, e) ? Number.NEGATIVE_INFINITY : performance.now();
    letGo();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (reduced || disabled || !isHoldKey(e.key)) return;
    // The hold decides what happens, not the click a browser makes of Enter or Space.
    e.preventDefault();
    if (e.repeat || keyDown.current) return;
    keyDown.current = true;
    begin();
  };
  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (reduced || disabled || !isHoldKey(e.key)) return;
    e.preventDefault();
    if (!keyDown.current) return;
    keyDown.current = false;
    pressEndedAt.current = performance.now();
    // A quick press from the keyboard asks instead of making anyone hold a key.
    if (letGo()) setAsking(true);
  };
  const onBlur = () => {
    keyDown.current = false;
    letGo();
  };

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (disabled || phaseRef.current !== 'idle') return;
    if (reduced) {
      setAsking(true);
      return;
    }
    // A click that no finger led up to (it says so with a count of 0, or came by itself)
    // is a screen reader's or a switch's: it cannot hold.
    if (e.detail === 0 || performance.now() - pressEndedAt.current > CLICK_AFTER_PRESS_MS) setAsking(true);
  };

  const seed = useMemo(() => hashSeed(`hold:${label}`), [label]);
  const specks = useMemo(() => {
    const { dx, dy } = blotOffset(seed);
    return blotSpecks(seed, 50 + dx, 50 + dy, INK_RADIUS);
  }, [seed]);

  const ink: CSSProperties = reduced
    ? { opacity: phase === 'done' ? 1 : 0, transition: 'opacity 200ms linear' }
    : phase === 'holding'
      ? { transform: 'scale(1)', transition: `transform ${HOLD_MS}ms linear` }
      : phase === 'done'
        ? { transform: 'scale(1.06)', transition: 'transform 520ms var(--ease-bloom)' }
        : { transform: 'scale(0)', transition: `transform ${RECEDE_MS}ms var(--ease-press)` };

  const copy = holdConfirmCopy(label);

  return (
    <span className="relative inline-flex flex-none">
      <button
        type="button"
        data-vaul-no-drag=""
        data-phase={phase}
        disabled={disabled}
        aria-describedby={hintId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={onBlur}
        onClick={onClick}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          'relative flex flex-none touch-none select-none items-center justify-center rounded-full text-center',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
        style={{ width: size, height: size, WebkitTouchCallout: 'none' }}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 rounded-full border-[2.5px] border-dashed',
            disabled ? 'border-ink-soft/40' : 'border-pink',
          )}
        />
        <span
          className={cn('t-label pointer-events-none relative [text-wrap:balance]', disabled ? 'text-ink-soft/70' : 'text-ink')}
          style={{ maxWidth: Math.round(size * 0.72) }}
        >
          {label}
        </span>
        {/* Over the words and multiplied, like the real thing: the label reads through the ink. */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={ink}>
          <Blot seed={seed} radius={INK_RADIUS} specks={false} />
        </span>
        {phase === 'done' && !reduced && (
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            focusable="false"
            className="pointer-events-none absolute inset-0 h-full w-full animate-bloom overflow-visible"
          >
            {specks.map((s, i) => (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} fill={INK_PINK} opacity={0.85} />
            ))}
          </svg>
        )}
      </button>
      <span id={hintId} className="visually-hidden">
        {reduced ? 'Press, then confirm.' : 'Press and hold until the ink takes. A quick press asks first.'}
      </span>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={copy.title}
        body={confirmBody ?? (copy.confirmLabel === 'Daub it' ? 'The ink goes on the square. It can be lifted again later.' : '')}
        confirmLabel={copy.confirmLabel}
        onConfirm={complete}
      />
    </span>
  );
}
