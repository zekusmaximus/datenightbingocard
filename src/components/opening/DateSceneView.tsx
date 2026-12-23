// One date that happened, as a full-screen scene on last year's paper: the month,
// the title, the photo as a snapshot, and their words.
//
// A date with no photo is not a gap. Its title is set as large as it will go, with
// last year's mark pressed once behind it.
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';
import type { DateScene } from './beats';
import { fitBox, titleStep } from './geometry';
import { Mark } from './Mark';

interface DateSceneViewProps {
  scene: DateScene;
  skin: Skin;
  /** Which scene this is: snapshots lean one way, then the other. */
  index: number;
  /** Signed link to the photo, once it is known. */
  url: string | undefined;
  /** The photo's real proportions, when the stored ones are missing (2026 photos have none). */
  ratio: number | undefined;
  /** On its way out, under the next scene. */
  leaving?: boolean;
}

// The white border of a snapshot, in pixels (see .op-snapshot).
const FRAME_X = 20;
const FRAME_Y = 22;
const MAX_PHOTO_WIDTH = 360;

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

export function DateSceneView({ scene, skin, index, url, ratio, leaving = false }: DateSceneViewProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [zone, setZone] = useState<{ width: number; height: number } | null>(null);

  // The snapshot takes whatever room the words leave it.
  useLayoutEffect(() => {
    const el = zoneRef.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      setZone((prev) => (prev && prev.width === box.width && prev.height === box.height ? prev : { width: box.width, height: box.height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const step = titleStep(scene.title);
  const said = scene.words ? `“${scene.words}”` : scene.aside;
  const padding: CSSProperties = {
    paddingTop: 'calc(var(--safe-top) + 4.25rem)',
    paddingBottom: 'calc(var(--safe-bottom) + 4.25rem)',
  };

  if (!scene.photo) {
    return (
      <div className={cn('absolute inset-0 flex flex-col justify-center px-7', leaving && 'op-out-fade')} style={padding}>
        <div className="relative pb-[5dvh]">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Mark
              skin={skin}
              seed={scene.squareId}
              strength={skin === '2026' ? 0.17 : 1}
              className="op-in-stamp aspect-square w-[min(17.5rem,74vw)] flex-none"
              style={{ ...delay(220), transform: 'rotate(-9deg)', ['--op-tilt' as string]: '-9deg' }}
            />
          </div>
          {scene.month && <p className="op-month op-in-fade relative">{scene.month}</p>}
          <h2 className="op-title op-in-rise relative mt-1" data-solo="" data-step={step} style={delay(60)}>
            {scene.title}
          </h2>
          {said && (
            <p className="op-quote op-in-fade relative mt-6" style={delay(520)}>
              {said}
            </p>
          )}
        </div>
      </div>
    );
  }

  const known = scene.photo.width && scene.photo.height ? scene.photo.width / scene.photo.height : ratio;
  // Leave a little air: a tilted print reaches past its own box.
  const box = zone ? fitBox(known ?? 4 / 3, Math.min(zone.width, MAX_PHOTO_WIDTH) - FRAME_X - 12, zone.height - FRAME_Y - 16) : null;
  const tilt = index % 2 === 0 ? 2 : -2;

  return (
    <div className={cn('absolute inset-0 flex flex-col px-7', leaving && 'op-out-fade')} style={padding}>
      {scene.month && <p className="op-month op-in-fade">{scene.month}</p>}
      <h2 className="op-title op-in-rise mt-1" data-step={step} style={delay(60)}>
        {scene.title}
      </h2>
      <div ref={zoneRef} className="my-4 flex min-h-0 flex-1 items-center justify-center">
        {box && box.width > 40 && (
          <figure
            className="op-snapshot op-in-land"
            style={{
              ...delay(180),
              width: box.width + FRAME_X,
              height: box.height + FRAME_Y,
              ['--op-tilt' as string]: `${tilt}deg`,
              ['--op-from-tilt' as string]: `${-3 * tilt}deg`,
            }}
          >
            {url ? (
              <img src={url} alt={`A photo from ${scene.title}`} crossOrigin="anonymous" decoding="async" draggable={false} />
            ) : (
              <span className="block h-full w-full" style={{ background: 'var(--op-line)' }} />
            )}
          </figure>
        )}
      </div>
      {said && (
        <p className="op-quote op-in-fade" style={delay(520)}>
          {said}
        </p>
      )}
    </div>
  );
}
