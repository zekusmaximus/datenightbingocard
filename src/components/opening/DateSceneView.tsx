// One date that happened, as a full-screen scene on last year's paper: the month,
// the title, the photo as a snapshot, and their words.
//
// A date with no photo (or with one that would not load) is not a gap. Its title is set
// as large as it will go, with last year's mark pressed once behind it.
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
  /** The date's photo: undefined while it is on its way, null when there is none to show. */
  picture: HTMLImageElement | null | undefined;
  /** On its way out, under the next scene. */
  leaving?: boolean;
}

// The white border of a snapshot, in pixels (see .op-snapshot).
const FRAME_X = 20;
const FRAME_Y = 22;
const MAX_PHOTO_WIDTH = 360;

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/**
 * The photo inside its white border, which is empty for as long as the photo is on its way.
 * It is the picture that was loaded, and not a second <img> of it: Safari can ask for that one
 * again just as the scene comes up, and by then the signal may be gone.
 */
function Photo({ picture, alt }: { picture: HTMLImageElement | undefined; alt: string }) {
  const frame = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!picture) return;
    picture.alt = alt;
    picture.draggable = false;
    frame.current?.replaceChildren(picture);
  }, [picture, alt]);
  return <span ref={frame} className="op-photo" />;
}

export function DateSceneView({ scene, skin, index, picture, leaving = false }: DateSceneViewProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [zone, setZone] = useState<{ width: number; height: number } | null>(null);
  // A scene that came up without its photo stays as it is, even if the photo turns up now.
  const [bare] = useState(picture === null);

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

  if (!scene.photo || bare || picture === null) {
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

  // Photos from the 2026 app were stored without their size.
  const known = scene.photo.width && scene.photo.height ? scene.photo.width / scene.photo.height : picture && picture.naturalWidth / picture.naturalHeight;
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
            <Photo picture={picture} alt={`A photo from ${scene.title}`} />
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
