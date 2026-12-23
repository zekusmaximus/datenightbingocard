// Small hooks the opening needs: keeping the screen awake, tinting the browser's own
// bars to match the page, and the usual "latest value" and "after first paint".
import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';

/** The newest value of something, for callbacks that must not restart an effect. */
export function useLatest<T>(value: T): MutableRefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** False for the first painted frame, then true: lets a CSS transition run from a starting style. */
export function useEntered(): boolean {
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  return entered;
}

/** Keeps the screen from sleeping while two people talk over it. Best effort, never throws. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;

    const request = async () => {
      if (gone || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (gone) {
          void next.release().catch(() => undefined);
          return;
        }
        lock = next;
        // The phone drops the lock whenever the page is hidden; it is asked for again on return.
        next.addEventListener('release', () => {
          if (lock === next) lock = null;
        });
      } catch {
        // Low battery, or the browser said no: the show goes on.
      }
    };

    void request();
    const onVisibility = () => void request();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void lock?.release().catch(() => undefined);
      lock = null;
    };
  }, []);
}

/**
 * Tints the browser's own bars (Safari's, Chrome's) to match the page while the show
 * runs, and puts the app's colour back afterwards.
 */
export function useThemeColour(colour: string): void {
  const original = useRef<string | null>(null);
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    if (original.current === null) original.current = meta.getAttribute('content') ?? '';
    meta.setAttribute('content', colour);
  }, [colour]);
  useEffect(
    () => () => {
      if (original.current !== null) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', original.current);
    },
    [],
  );
}

/** The size of the screen, kept up to date. */
export function useViewport(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const update = () =>
      setSize((prev) => (prev.width === window.innerWidth && prev.height === window.innerHeight ? prev : { width: window.innerWidth, height: window.innerHeight }));
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return size;
}
