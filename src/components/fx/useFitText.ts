import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * The biggest type size, up to `maxPx`, at which an element's text fits the width of
 * its parent. The element must not wrap (give it `whitespace-nowrap` and
 * `inline-block`). Measured before the first paint, and again when the screen turns
 * or the real font arrives.
 */
export function useFitText<T extends HTMLElement>(maxPx: number, text: string): { ref: RefObject<T>; size: number } {
  const ref = useRef<T>(null);
  const [size, setSize] = useState(maxPx);

  useLayoutEffect(() => {
    const element = ref.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    let cancelled = false;

    const fit = () => {
      if (cancelled) return;
      const style = window.getComputedStyle(parent);
      const room = parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      // Measure at full size. offsetWidth ignores transforms, so a running animation does not skew it.
      const before = element.style.fontSize;
      element.style.fontSize = `${maxPx}px`;
      const natural = element.offsetWidth;
      element.style.fontSize = before;
      if (natural <= 0 || room <= 0) return;
      setSize(Math.min(maxPx, Math.floor((maxPx * room) / natural)));
    };

    fit();
    window.addEventListener('resize', fit);
    void document.fonts?.ready.then(fit);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', fit);
    };
  }, [maxPx, text]);

  return { ref, size };
}
