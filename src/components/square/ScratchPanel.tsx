// The scratch panel on a sealed square: the words lie under a canvas painted as foil,
// and rubbing with a finger (or two, one each) takes the foil off. When a little over
// half of it is gone, the rest falls away.
//
// Scratching cannot be done from a keyboard or a screen reader, so the canvas is hidden
// from both and the plain button under the panel does the same reveal.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { play } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { BRUSH, paintFoil, replayStrokes, rub } from './ScratchFoil';
import { REVEAL_SHARE, clearedShare, createScratchGrid, rubGrid, type Point, type ScratchGrid } from './ScratchGrid';

export interface ScratchPanelProps {
  /** What is under the foil. */
  children: ReactNode;
  /** Called once, when enough foil is gone (or "Show it without scratching" is used). */
  onRevealed: () => void;
  /** Panel height in pixels; the width fills the sheet. */
  height?: number;
}

/** covered: foil on. falling: the last of the foil is fading away. open: none left. */
type Phase = 'covered' | 'falling' | 'open';

const FALL_MS = 300;
/** About eight scratch sounds a second, however fast the finger moves. */
const SOUND_GAP_MS = 125;
const WORDS = 'Scratch here';
const WORDS_FONT = '800 30px "Big Shoulders"';
/** Sharper than three device pixels to one is wasted on foil. */
const MAX_DENSITY = 3;

/** With a mouse, the pointer is the brush: a ring its size. */
const BRUSH_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${BRUSH}' height='${BRUSH}'%3E%3Ccircle cx='${BRUSH / 2}' cy='${BRUSH / 2}' r='${BRUSH / 2 - 1.5}' fill='none' stroke='%2315123F' stroke-width='1.5'/%3E%3C/svg%3E") ${BRUSH / 2} ${BRUSH / 2}, crosshair`;

function density(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
}

export function ScratchPanel({ children, onRevealed, height = 210 }: ScratchPanelProps) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>('covered');
  // The words stay invisible until there is foil over them.
  const [foiled, setFoiled] = useState(false);
  // No canvas to draw on (rare): a flat foil cover, and the button does the reveal.
  const [flat, setFlat] = useState(false);

  const panel = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const painted = useRef({ width: 0, height: 0, density: 0 });
  // Every stroke so far, as fractions of the panel, so the foil can be redrawn at any size.
  const strokes = useRef<Point[][]>([]);
  const fingers = useRef(new Map<number, { last: Point; stroke: Point[] }>());
  const grid = useRef<ScratchGrid | null>(null);
  const lastSound = useRef(0);
  const phaseNow = useRef<Phase>('covered');
  const told = useRef(false);
  const byButton = useRef(false);
  const callback = useRef(onRevealed);
  useEffect(() => {
    callback.current = onRevealed;
  });

  /** Lays fresh foil at the panel's present size, then takes off whatever was already rubbed away. */
  const paint = useCallback(() => {
    const box = panel.current;
    const surface = canvas.current;
    if (!box || !surface) return;
    const width = box.clientWidth;
    const tall = box.clientHeight;
    if (width === 0 || tall === 0) return;
    const ctx = surface.getContext('2d');
    if (!ctx) {
      setFlat(true);
      return;
    }
    const ratio = density();
    surface.width = Math.round(width * ratio);
    surface.height = Math.round(tall * ratio);
    // Draw in CSS pixels; the backing store carries the extra density, so the foil is crisp.
    ctx.setTransform(surface.width / width, 0, 0, surface.height / tall, 0, 0);
    paintFoil(ctx, width, tall, WORDS);
    replayStrokes(ctx, strokes.current, width, tall);
    painted.current = { width, height: tall, density: ratio };
    if (!grid.current) grid.current = createScratchGrid(width, tall);
    setFoiled(true);
  }, []);

  // Before the first paint of the screen, so the words are never seen bare.
  useLayoutEffect(() => {
    paint();
  }, [paint]);

  useEffect(() => {
    const box = panel.current;
    if (!box || phase !== 'covered') return;
    const repaintIfResized = () => {
      const was = painted.current;
      if (box.clientWidth !== was.width || box.clientHeight !== was.height || density() !== was.density) paint();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(repaintIfResized);
    observer?.observe(box);
    window.addEventListener('resize', repaintIfResized);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', repaintIfResized);
    };
  }, [paint, phase]);

  // The words on the foil are in the hall's typeface. If it had not arrived when the
  // foil was painted, paint again once it has.
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts || fonts.check(WORDS_FONT)) return;
    let live = true;
    fonts.load(WORDS_FONT).then(
      () => {
        if (live && phaseNow.current === 'covered') paint();
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [paint]);

  // For browsers that scroll in spite of `touch-action`. It has to be a listener of our
  // own: React's touch handlers are passive and cannot hold the page still.
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const hold = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    surface.addEventListener('touchmove', hold, { passive: false });
    return () => surface.removeEventListener('touchmove', hold);
  }, [flat]);

  const tell = useCallback(() => {
    if (told.current) return;
    told.current = true;
    callback.current();
  }, []);

  const reveal = useCallback(() => {
    if (phaseNow.current !== 'covered') return;
    phaseNow.current = 'falling';
    fingers.current.clear();
    setPhase('falling');
  }, []);

  // The parent hears about it once the foil has gone, so that whatever it does next
  // (the square stops being sealed) does not cut the moment short.
  useEffect(() => {
    if (phase !== 'falling') return;
    const timer = window.setTimeout(() => {
      phaseNow.current = 'open';
      setPhase('open');
      tell();
    }, FALL_MS);
    return () => window.clearTimeout(timer);
  }, [phase, tell]);

  // Taken down mid-fall (the sheet was closed): the words were seen, so it still counts.
  useEffect(
    () => () => {
      if (phaseNow.current === 'falling') tell();
    },
    [tell],
  );

  // The button that was pressed is going away: put a screen reader on what it uncovered.
  useEffect(() => {
    if (phase === 'covered' || !byButton.current) return;
    byButton.current = false;
    words.current?.focus({ preventScroll: true });
  }, [phase]);

  const scratch = (from: Point, to: Point) => {
    const ctx = canvas.current?.getContext('2d');
    const { width, height: tall } = painted.current;
    if (!ctx || !grid.current || width === 0) return;
    rub(ctx, from, to);
    rubGrid(grid.current, width, tall, from, to, BRUSH / 2);
  };

  const asFraction = (point: Point): Point => ({
    x: point.x / (painted.current.width || 1),
    y: point.y / (painted.current.height || 1),
  });

  const afterScratch = () => {
    const now = performance.now();
    if (now - lastSound.current >= SOUND_GAP_MS) {
      lastSound.current = now;
      play('scratch');
    }
    if (grid.current && clearedShare(grid.current) >= REVEAL_SHARE) reveal();
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (phaseNow.current !== 'covered') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const surface = event.currentTarget;
    try {
      // The stroke carries on even if the finger strays off the panel.
      surface.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; the press still leaves its dot.
    }
    const rect = surface.getBoundingClientRect();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const stroke = [asFraction(point)];
    strokes.current.push(stroke);
    fingers.current.set(event.pointerId, { last: point, stroke });
    scratch(point, point);
    afterScratch();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const finger = fingers.current.get(event.pointerId);
    if (!finger || phaseNow.current !== 'covered') return;
    const rect = event.currentTarget.getBoundingClientRect();
    // Every position the finger passed through since the last frame, not only the latest.
    const native = event.nativeEvent;
    const passed = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    for (const step of passed.length > 0 ? passed : [native]) {
      const point = { x: step.clientX - rect.left, y: step.clientY - rect.top };
      scratch(finger.last, point);
      finger.stroke.push(asFraction(point));
      finger.last = point;
    }
    afterScratch();
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId);
  };

  const covered = phase === 'covered';
  const falling = cn('transition-[opacity,transform] ease-out', !covered && 'pointer-events-none opacity-0', !covered && !reduced && 'translate-y-2');

  return (
    <div>
      {/* data-vaul-no-drag: a scratch must not drag the sheet shut. */}
      <div ref={panel} data-vaul-no-drag="" className={cn('relative overflow-hidden', phase !== 'open' && 'select-none')} style={{ minHeight: height }}>
        <div
          ref={words}
          tabIndex={-1}
          aria-hidden={covered || undefined}
          className="flex flex-col items-center justify-center gap-2 px-4 py-5 text-center outline-none"
          style={{ minHeight: height, visibility: foiled || flat || !covered ? 'visible' : 'hidden' }}
        >
          {children}
        </div>
        {phase !== 'open' && !flat && (
          <canvas
            ref={canvas}
            aria-hidden="true"
            className={cn('absolute inset-0 block h-full w-full touch-none', falling)}
            style={{ transitionDuration: `${FALL_MS}ms`, cursor: BRUSH_CURSOR, WebkitTouchCallout: 'none' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onLostPointerCapture={onPointerEnd}
            onContextMenu={(event) => event.preventDefault()}
          />
        )}
        {phase !== 'open' && flat && (
          <div aria-hidden="true" className={cn('foil absolute inset-0 flex items-center justify-center', falling)} style={{ transitionDuration: `${FALL_MS}ms` }}>
            <span className="t-heading opacity-70">Sealed</span>
          </div>
        )}
      </div>
      {phase !== 'open' && (
        <button
          type="button"
          className={cn('btn btn-plain -ml-1 mt-1', !covered && 'invisible')}
          disabled={!covered}
          onClick={() => {
            byButton.current = true;
            reveal();
          }}
        >
          Show it without scratching
        </button>
      )}
    </div>
  );
}
