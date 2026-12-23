// Last year's mark: a heart stamped on a square that happened. (From 2027 on the mark
// is a blot of dauber ink; this is the same heart that soaks through onto the new card.)
import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

const HEART_PATH =
  'M50 82 C22 62 12 46 12 33 C12 21 21 13 31 13 C39 13 46 17 50 24 C54 17 61 13 69 13 C79 13 88 21 88 33 C88 46 78 62 50 82 Z';

export function Heart({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="12 13 76 69" className={cn('block', className)} style={style} aria-hidden="true" focusable="false">
      <path d={HEART_PATH} fill="currentColor" />
    </svg>
  );
}
