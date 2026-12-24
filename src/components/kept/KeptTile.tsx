// One square of last year's card, as the 2026 app printed it.
//
//   idea   the title, at full strength: an idea that has not happened is still good
//   done   the same, with a faint heart stamped on it
//   photo  a done square with its first photo, soft, behind the words
//   blank  "Add an idea" while the card can still be written on; bare paper once it is kept
import { memo, type CSSProperties } from 'react';
import { hashSeed } from '@/lib/ink';
import { longestWord } from '@/lib/longestWord';
import { cn } from '@/lib/utils';
import type { Square } from '@/types';
import { Heart } from './Heart';

export interface KeptTileProps {
  square: Square;
  /** Read to screen readers: "Fondue at home. Daubed in January 2026." */
  label: string;
  /** Signed link to the first photo (thumbnail) of a date that happened. */
  photoUrl?: string;
  /** The heart landed just now: play the bloom. */
  fresh: boolean;
  /** The card is not kept yet, so a blank square can still be written. */
  writable: boolean;
  onOpen: (square: Square) => void;
}

/** A hand never stamps quite straight: each heart sits a few degrees off, and stays there. */
function tilt(id: string): number {
  return (hashSeed(id) % 1300) / 100 - 6.5;
}

function KeptTileImpl({ square, label, photoUrl, fresh, writable, onOpen }: KeptTileProps) {
  const done = square.status === 'completed';
  const title = (square.title ?? '').trim();
  const blank = !done && title === '';

  if (blank && !writable) {
    return <div aria-hidden="true" data-state="bare" className="aspect-square w-full bg-[var(--kept-cell)]" />;
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(square)}
      aria-label={label}
      data-kept-position={square.position}
      data-state={done ? 'done' : blank ? 'blank' : 'idea'}
      className={cn(
        'relative flex aspect-square w-full select-none items-center justify-center overflow-hidden bg-[var(--kept-cell)] p-[5px] text-center',
        'transition-transform duration-press ease-press active:scale-[0.97]',
      )}
    >
      {done && <span aria-hidden="true" className="absolute inset-0 bg-heart-light/20" />}

      {done && photoUrl && (
        <img
          // Before src: Safari starts asking as soon as it has one, and would ask again.
          crossOrigin="anonymous"
          loading="lazy"
          src={photoUrl}
          alt=""
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
      )}

      {done && (
        <span aria-hidden="true" className="absolute inset-[8%]" style={{ transform: `rotate(${tilt(square.id)}deg)` }}>
          <Heart className={cn('h-full w-full text-heart', photoUrl ? 'opacity-[0.34]' : 'opacity-[0.28]', fresh && 'animate-bloom')} />
        </span>
      )}

      {blank ? (
        <span aria-hidden="true" className="kept-tile-title relative text-hall/70">
          Add an idea
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={cn('kept-tile-title relative z-[1] text-ink', done && photoUrl && 'kept-tile-title-over-photo')}
          style={{ '--longest-word': longestWord(title, 'nunito') } as CSSProperties}
        >
          {title}
        </span>
      )}
    </button>
  );
}

export const KeptTile = memo(KeptTileImpl);
