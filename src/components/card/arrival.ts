// The opening ends on this very card, only a little lower on the screen than the card's own
// page has it. So the card is carried over instead of jumping: the names and the sheet glide
// from where they lay, and the rest of the page comes in behind them.
import { useLayoutEffect, type RefObject } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';

/** Marks what is carried over, on both screens: data-carried="names" and "sheet". */
const CARRIED = 'data-carried';

const GLIDE = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const COME_IN = { duration: 420, delay: 120, easing: 'ease', fill: 'backwards' } as const;

/** How far down the screen each part lay as the opening left. */
let leftAt: Map<string, number> | null = null;

/** For the opening, as it leaves: notes where its card lies, if the card is on screen by then. */
export function leaveCardHere(): void {
  const parts = [...document.querySelectorAll(`[${CARRIED}]`)].filter((el) => getComputedStyle(el).visibility === 'visible');
  if (parts.length > 0) leftAt = new Map(parts.map((el) => [el.getAttribute(CARRIED) ?? '', el.getBoundingClientRect().top]));
}

/** For the card's page, on the element whose children are the parts of the page. */
export function useArrival(page: RefObject<HTMLElement>): void {
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const from = leftAt;
    leftAt = null;
    if (!from || !page.current || reduced) return;
    for (const el of page.current.children) {
      const was = from.get(el.getAttribute(CARRIED) ?? '');
      if (was === undefined) el.animate([{ opacity: 0 }, { opacity: 1 }], COME_IN);
      else el.animate([{ transform: `translateY(${was - el.getBoundingClientRect().top}px)` }, { transform: 'none' }], GLIDE);
    }
    // Once, as the page comes up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
