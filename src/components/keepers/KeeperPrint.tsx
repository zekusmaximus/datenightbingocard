// A photo on a stub: the same white-bordered print as on a square's sheet, but it is
// not a button here. The whole stub is the way in.
import { useState } from 'react';
import { snapshotAspect, snapshotTilt } from '@/components/square/SnapshotShape';
import { cn } from '@/lib/utils';
import { usePhotoUrl } from '@/stores/card';
import type { Photo } from '@/types';

interface KeeperPrintProps {
  photo: Photo;
  alt: string;
  /** The first photo of a date: shown at full strength, lying nearly straight. */
  large?: boolean;
  className?: string;
}

export function KeeperPrint({ photo, alt, large = false, className }: KeeperPrintProps) {
  const thumb = usePhotoUrl(photo.thumb_path ?? photo.storage_path);
  const full = usePhotoUrl(photo.storage_path);
  // The thumbnail is 360px: fine for a small print, soft across the width of a phone.
  const src = large ? (full ?? thumb) : thumb;
  const [loaded, setLoaded] = useState(false);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const aspect = snapshotAspect(photo.width ?? natural?.width, photo.height ?? natural?.height);
  const tilt = snapshotTilt(photo.id) * (large ? 0.4 : 1);

  return (
    <span
      className={cn('block bg-white shadow-[0_2px_0_hsl(var(--ink)/0.2)]', large ? 'p-[7px] pb-[22px]' : 'p-[4px] pb-[12px]', className)}
      style={{ transform: `rotate(${tilt}deg)` }}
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
            draggable={false}
            onLoad={(event) => {
              setLoaded(true);
              if (!photo.width || !photo.height) {
                setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
              }
            }}
            className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-out', loaded ? 'opacity-100' : 'opacity-0')}
          />
        )}
      </span>
    </span>
  );
}
