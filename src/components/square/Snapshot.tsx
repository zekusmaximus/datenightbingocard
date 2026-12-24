// A snapshot: one photo as a white-bordered print, thicker along the bottom like an
// instant photo, lying a degree or two askew. A print is a physical thing, so it is the
// one place on the sheet that gets a shadow.
import { useState } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { cn } from '@/lib/utils';
import { snapshotAspect, snapshotTilt } from './SnapshotShape';

interface SnapshotProps {
  /** Seeds the lean: a photo id, so the print lies the same way on every visit. */
  seed: string;
  /** The picture. Undefined while its link is not known yet: the print shows blank paper. */
  src: string | undefined;
  alt: string;
  /** The photo's own size in pixels, when known. */
  width?: number | null;
  height?: number | null;
  /**
   * Not on the card yet: the picture is pale until it has been stored. "sending" shows
   * that it is on its way, "waiting" that it goes later.
   */
  pending?: 'sending' | 'waiting';
  /** Spoken name of the print. */
  label: string;
  /** Opens the photo large. Omit while there is nothing to open yet. */
  onOpen?: () => void;
}

export function Snapshot({ seed, src, alt, width, height, pending, label, onOpen }: SnapshotProps) {
  const reduced = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  // Older photos were stored without their size: take it from the picture once it is here.
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const aspect = snapshotAspect(width ?? natural?.width, height ?? natural?.height);

  return (
    <span className="block" style={{ transform: `rotate(${snapshotTilt(seed)}deg)` }}>
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        aria-label={label}
        aria-busy={pending === 'sending' || undefined}
        className="block w-full bg-white p-[6px] pb-[18px] shadow-[0_2px_0_hsl(var(--ink)/0.2)] transition-transform duration-press ease-press enabled:active:scale-[0.97]"
      >
        <span className="relative block overflow-hidden bg-muted" style={{ aspectRatio: String(aspect) }}>
          {src && (
            <img
              // Before src: Safari starts asking as soon as it has one, and would ask again.
              crossOrigin="anonymous"
              loading="lazy"
              src={src}
              alt={alt}
              decoding="async"
              width={width ?? undefined}
              height={height ?? undefined}
              draggable={false}
              onLoad={(event) => {
                setLoaded(true);
                if (!width || !height) {
                  setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
                }
              }}
              className={cn(
                'absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-out',
                !loaded ? 'opacity-0' : pending ? 'opacity-60' : 'opacity-100',
              )}
            />
          )}
          {pending === 'sending' && (
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 block h-[3px] overflow-hidden bg-white/70">
              <span
                className={cn(
                  'block h-full bg-primary',
                  reduced ? 'w-full opacity-60' : 'w-1/3 animate-[glint_1.2s_ease-in-out_infinite]',
                )}
              />
            </span>
          )}
        </span>
      </button>
    </span>
  );
}
