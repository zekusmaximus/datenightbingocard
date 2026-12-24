// Taps on an iPhone while a sheet is up.
//
// A finger drifts a pixel or two during a tap. A sheet's scroll lock cancels every
// movement that scrolls nothing, and iOS drops the tap of a touch it had to cancel: the
// button looks pressed and nothing happens. So the first pixels of a touch are kept from
// the lock, but only of a touch on something to press. iOS asks just once, at the first
// movement, whether it may scroll by itself, and the lock has to refuse it then: a finger
// that pulls the sheet down by its words would lose the sheet otherwise.
import { useRef, type TouchEvent } from 'react';
import { isIos } from './device';

/** What a tap can be meant for. The dimmed page beside a sheet is one: a tap there closes it. */
const PRESSABLE = 'a, button, input, label, select, summary, textarea, [data-vaul-overlay]';

/** How far a finger may drift and still be tapping, in pixels. iOS starts to scroll at about the same distance. */
export const DRIFT_PX = 10;

interface Point {
  x: number;
  y: number;
}

export function isDrift(from: Point, to: Point): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) < DRIFT_PX;
}

/** Handlers for whatever is pressed while a sheet is up: the sheet, and the notices over it. */
export function useSteadyTap() {
  const from = useRef<Point | null>(null);

  const onTouchStart = (event: TouchEvent) => {
    const finger = event.touches[0];
    const pressing = event.touches.length === 1 && event.target instanceof Element && event.target.closest(PRESSABLE) !== null;
    // Other phones do not report the small movements at all: the first one is a drag already.
    from.current = pressing && isIos() ? { x: finger.clientX, y: finger.clientY } : null;
  };

  const onTouchMove = (event: TouchEvent) => {
    const finger = event.touches[0];
    if (!from.current) return;
    if (event.touches.length === 1 && isDrift(from.current, { x: finger.clientX, y: finger.clientY })) event.stopPropagation();
    // A drag stays a drag, also when the finger comes back.
    else from.current = null;
  };

  return { onTouchStart, onTouchMove };
}
