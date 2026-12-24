// The first daub's hold: press the middle square and keep pressing while a ring fills
// around it. Any number of fingers count as one hold, so two people can press at once;
// the ring drains if they all let go early.
//
// It is a real button. From the keyboard (or a switch, or a screen reader) one press
// does it, and so does one tap when the phone has asked for less motion.
import { useEffect, useRef } from 'react';
import { isMadeUpTouch, NO_TOUCH_MS } from '@/lib/device';
import { cn } from '@/lib/utils';
import { stepHold, wedge } from './geometry';
import { useLatest } from './hooks';

interface HoldTargetProps {
  /** Diameter of the ring in pixels. The touch area is never smaller than 132px. */
  ring: number;
  disabled: boolean;
  /** One press is enough: no hold. */
  instant: boolean;
  /** Somebody is pressing. */
  onPress: () => void;
  /** Nobody is pressing any more, and the ring was not full yet. */
  onLetGo: () => void;
  onComplete: () => void;
}

const MIN_HIT = 132;
// A stalled frame (the phone dimmed, the tab was hidden) must not jump the ring forward.
const LONGEST_FRAME_MS = 64;

export function HoldTarget({ ring, disabled, instant, onPress, onLetGo, onComplete }: HoldTargetProps) {
  const fillRef = useRef<HTMLSpanElement>(null);
  const fingers = useRef(new Set<number>());
  const fill = useRef(0);
  const frame = useRef(0);
  const lastFrame = useRef(0);
  const done = useRef(false);
  /** When the last press began, by the event's own clock. */
  const pressedAt = useRef(0);
  /** That press was VoiceOver's, on its way to a click. */
  const madeUp = useRef(false);
  const complete = useLatest(onComplete);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const paint = () => {
    const el = fillRef.current;
    if (!el) return;
    const shape = wedge(fill.current);
    el.style.clipPath = shape;
    el.style.setProperty('-webkit-clip-path', shape);
  };

  const finish = () => {
    if (done.current) return;
    done.current = true;
    fingers.current.clear();
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    fill.current = 1;
    paint();
    complete.current();
  };

  const tick = (time: number) => {
    const elapsed = Math.min(LONGEST_FRAME_MS, Math.max(0, time - lastFrame.current));
    lastFrame.current = time;
    fill.current = stepHold(fill.current, fingers.current.size > 0, elapsed);
    paint();
    if (fill.current >= 1) {
      finish();
      return;
    }
    frame.current = fill.current > 0 || fingers.current.size > 0 ? requestAnimationFrame(tick) : 0;
  };

  const press = (pointerId: number, target: HTMLButtonElement) => {
    if (disabled || done.current || instant) return;
    onPress();
    fingers.current.add(pointerId);
    try {
      // Keeps the hold alive when a thumb slides off the square.
      target.setPointerCapture(pointerId);
    } catch {
      // Not every browser lets every pointer be captured; the hold still works inside the square.
    }
    if (!frame.current) {
      lastFrame.current = performance.now();
      frame.current = requestAnimationFrame(tick);
    }
  };

  const release = (pointerId: number) => {
    // A finger that has lifted is reported twice when it was captured: only the first counts.
    if (fingers.current.delete(pointerId) && fingers.current.size === 0) onLetGo();
  };

  const hit = Math.max(MIN_HIT, Math.ceil(ring) + 16);
  const inset = (hit - ring) / 2;

  return (
    <button
      type="button"
      aria-label="Daub it"
      disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      className={cn(
        'absolute left-1/2 top-1/2 z-[6] select-none rounded-full transition-opacity duration-300',
        disabled ? 'pointer-events-none opacity-0' : 'cursor-pointer',
      )}
      style={{ width: hit, height: hit, marginLeft: -hit / 2, marginTop: -hit / 2, touchAction: 'none', WebkitTouchCallout: 'none' }}
      onPointerDown={(event) => {
        pressedAt.current = event.timeStamp;
        madeUp.current = false;
        press(event.pointerId, event.currentTarget);
      }}
      onPointerUp={(event) => {
        // Nobody is asked here, so a finger that only brushes the square must never pass for it.
        madeUp.current = isMadeUpTouch(pressedAt.current, event, NO_TOUCH_MS);
        release(event.pointerId);
      }}
      onPointerCancel={(event) => release(event.pointerId)}
      onLostPointerCapture={(event) => release(event.pointerId)}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // Never a "go on" tap for the show underneath.
        event.stopPropagation();
        if (disabled) return;
        // detail is 0 when the click came from a key or assistive technology, not a pointer.
        if (instant || event.detail === 0 || madeUp.current) finish();
      }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute rounded-full border-[2.5px] border-dashed border-pink"
        style={{ inset }}
      />
      <span
        ref={fillRef}
        aria-hidden="true"
        className="pointer-events-none absolute rounded-full border-[6px] border-pink"
        style={{ inset: inset - 2, clipPath: wedge(0), WebkitClipPath: wedge(0) }}
      />
    </button>
  );
}
