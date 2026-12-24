// A date's photos, large: one at a time on night ink, turned with a swipe or with
// "Next" and "Previous". The strip shows prints; this shows the photo itself, whole.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Confirm } from '@/components/Confirm';
import { Sheet } from '@/components/Sheet';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { notify } from '@/lib/notify';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';
import { useCard, usePhotoUrl } from '@/stores/card';
import type { Photo } from '@/types';
import { dragAxis, draggedBy, turnFor, turnedIndex } from './PhotoTurn';

interface PhotoViewerProps {
  photos: Photo[];
  /** The id of the photo on show, or null when shut. */
  viewing: string | null;
  onViewingChange: (id: string | null) => void;
  /** The date's title, when this phone may know it. */
  title: string;
  alt: string;
  canRemove: boolean;
  /** Pictures still on this phone for photos added from it a moment ago, by photo id. */
  copies: Record<string, string>;
  skin: Skin;
}

/** Space between two photos while one slides out and the next slides in. */
const GUTTER = 16;

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  at: number;
  axis: 'x' | 'y' | null;
}

export function PhotoViewer({ photos, viewing, onViewingChange, title, alt, canRemove, copies, skin }: PhotoViewerProps) {
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [asking, setAsking] = useState(false);

  // The sheet takes a moment to slide shut: keep the last photo on it until it has.
  const [shown, setShown] = useState(viewing);
  if (viewing && viewing !== shown) setShown(viewing);

  const open = viewing !== null && photos.some((p) => p.id === viewing);
  const count = photos.length;
  const several = count > 1;
  const index = Math.max(0, photos.findIndex((p) => p.id === shown));
  const photo = photos[index];

  // The photo on show was removed on the other phone.
  useEffect(() => {
    if (viewing !== null && !open) onViewingChange(null);
  }, [viewing, open, onViewingChange]);

  useEffect(() => {
    if (!open) setAsking(false);
  }, [open]);

  const go = useCallback(
    (to: number) => {
      const target = photos[Math.min(Math.max(to, 0), photos.length - 1)];
      if (target) onViewingChange(target.id);
    },
    [photos, onViewingChange],
  );

  useEffect(() => {
    if (!open || !several || asking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(index + 1);
      else if (event.key === 'ArrowLeft') go(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, several, asking, go, index]);

  const settle = () => {
    gesture.current = null;
    setDrag(0);
    setDragging(false);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!several || (event.pointerType === 'mouse' && event.button !== 0)) return;
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, axis: null };
    try {
      // So a mouse that leaves the photo mid-drag still ends its turn.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; the drag simply never starts.
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.axis) g.axis = dragAxis(dx, dy);
    // A drag down belongs to the sheet (it slides shut). Anything else is kept from it,
    // so the sheet does not wobble while a photo is being turned.
    if (g.axis === 'y') return;
    event.stopPropagation();
    if (g.axis === 'x' && !reduced) {
      setDragging(true);
      setDrag(draggedBy(dx, index, count));
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    if (g.axis === 'x') {
      const width = stage.current?.clientWidth ?? 320;
      go(turnedIndex(index, count, turnFor(event.clientX - g.x, width, event.timeStamp - g.at)));
    }
    settle();
  };

  const remove = async () => {
    if (!photo) return;
    const neighbor = photos[index + 1] ?? photos[index - 1] ?? null;
    onViewingChange(neighbor ? neighbor.id : null);
    try {
      await useCard.getState().removePhoto(photo);
    } catch (error) {
      notify.error(error);
    }
  };

  const slideStyle = (i: number): CSSProperties => {
    const away = i - index;
    // With reduced motion the photos change places with a cross-fade and nothing slides.
    if (reduced) return { opacity: away === 0 ? 1 : 0, transition: 'opacity 200ms ease-out' };
    return {
      transform: `translate3d(calc(${away * 100}% + ${away * GUTTER + drag}px), 0, 0)`,
      transition: dragging ? 'none' : 'transform 280ms var(--ease-press)',
    };
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onViewingChange(null);
        }}
        title={title || 'Photo'}
        description={
          several
            ? 'The photos from this date, one at a time. Swipe, or use Next and Previous.'
            : 'A photo from this date, shown large.'
        }
        tall
        className={skin === '2026' ? 'skin-2026' : undefined}
        footer={
          canRemove ? (
            <button type="button" className="btn btn-plain" onClick={() => setAsking(true)}>
              Remove this photo
            </button>
          ) : undefined
        }
      >
        <div className="flex h-full flex-col">
          <div
            ref={stage}
            // pinch-zoom only: sideways drags turn the photo, downward ones reach the sheet.
            style={{ touchAction: 'pinch-zoom' }}
            className={cn('relative -mx-5 min-h-0 flex-1 select-none overflow-hidden bg-foreground', several && 'cursor-grab active:cursor-grabbing')}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={settle}
            onLostPointerCapture={settle}
          >
            {photos.map((p, i) => (
              <Slide key={p.id} photo={p} copy={copies[p.id]} alt={alt} current={i === index} style={slideStyle(i)} />
            ))}
          </div>
          {several && (
            <div className="flex flex-none items-center justify-between gap-3 pt-1">
              <button type="button" className="btn btn-plain" aria-disabled={index === 0} onClick={() => go(index - 1)}>
                Previous
              </button>
              <span aria-hidden="true" className="flex items-center gap-1.5">
                {photos.map((p, i) => (
                  <span key={p.id} className={cn('block h-2 w-2 border-2 border-primary', i === index && 'bg-primary')} />
                ))}
              </span>
              <button type="button" className="btn btn-plain" aria-disabled={index === count - 1} onClick={() => go(index + 1)}>
                Next
              </button>
            </div>
          )}
          <p className="visually-hidden" role="status">
            {several ? `Photo ${index + 1} of ${count}` : ''}
          </p>
        </div>
      </Sheet>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Remove this photo?"
        body="The photo goes from both phones. This cannot be taken back."
        confirmLabel="Remove it"
        danger
        onConfirm={remove}
      />
    </>
  );
}

interface SlideProps {
  photo: Photo;
  copy: string | undefined;
  alt: string;
  current: boolean;
  style: CSSProperties;
}

function Slide({ photo, copy, alt, current, style }: SlideProps) {
  const thumb = usePhotoUrl(photo.thumb_path ?? photo.storage_path);
  const full = usePhotoUrl(photo.storage_path);
  // What the phone already has (the print from the strip, or the file just chosen) goes
  // up at once; the full photo takes its place when it has arrived.
  const soft = copy ?? thumb;
  const [seen, setSeen] = useState(false);
  const [sharp, setSharp] = useState(false);
  const layered = Boolean(full && soft && soft !== full);
  const size = { width: photo.width ?? undefined, height: photo.height ?? undefined };
  const fill = 'absolute inset-0 h-full w-full object-contain';

  return (
    <div className="absolute inset-0" style={style} aria-hidden={!current}>
      {!seen && photo.width && photo.height && (
        <svg viewBox={`0 0 ${photo.width} ${photo.height}`} className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
          <rect width={photo.width} height={photo.height} className="fill-muted" />
        </svg>
      )}
      {soft && (!full || (layered && !sharp)) && (
        <img
          // Before src: Safari starts asking as soon as it has one, and would ask again.
          crossOrigin="anonymous"
          loading="lazy"
          src={soft}
          alt={full ? '' : alt}
          decoding="async"
          draggable={false}
          {...size}
          onLoad={() => setSeen(true)}
          className={fill}
        />
      )}
      {full && (
        <img
          crossOrigin="anonymous"
          loading="lazy"
          src={full}
          alt={alt}
          decoding="async"
          draggable={false}
          {...size}
          onLoad={() => {
            setSeen(true);
            setSharp(true);
          }}
          className={cn(fill, 'transition-opacity duration-200 ease-out', layered && !sharp && 'opacity-0')}
        />
      )}
    </div>
  );
}
