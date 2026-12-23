// Last year's mark: what a card put on a square when its date happened. The 2026 card
// stamped a heart; a hall card daubs a blot.
import type { CSSProperties } from 'react';
import { Blot } from '@/components/ink/Blot';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';

// The same outline the new card uses where last year's ink came through (card/Tile.tsx).
const HEART_PATH =
  'M50 82 C22 62 12 46 12 33 C12 21 21 13 31 13 C39 13 46 17 50 24 C54 17 61 13 69 13 C79 13 88 21 88 33 C88 46 78 62 50 82 Z';

interface MarkProps {
  skin: Skin;
  /** Keeps a blot's shape steady: the square's id. */
  seed: string;
  /** Size and position; the mark fills its box. */
  className?: string;
  style?: CSSProperties;
  /** How strongly it prints, 0 to 1. A heart is a stamp; a blot is already translucent. */
  strength?: number;
  /** Seen from the back of the paper. */
  mirrored?: boolean;
}

export function Mark({ skin, seed, className, style, strength = 1, mirrored = false }: MarkProps) {
  if (skin === '2026') {
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={cn('pointer-events-none block', className)} style={style}>
        <path d={HEART_PATH} fill="var(--op-mark)" fillOpacity={strength} />
      </svg>
    );
  }
  return (
    <span aria-hidden="true" className={cn('pointer-events-none block', className)} style={{ opacity: strength, ...style }}>
      <Blot seed={seed} className={mirrored ? '-scale-x-100' : undefined} />
    </span>
  );
}
