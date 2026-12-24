// The square sheet's title row: the column's call circle, the title, and "more".
// It stays put while the sheet scrolls under it.
import { forwardRef, type Ref } from 'react';
import { Glyph } from '@/components/Glyph';
import { cn } from '@/lib/utils';
import { titleSizeClass } from './SheetMode';
import './SheetHeader.css';

interface SheetHeaderProps {
  /** The column letter from the square's call number. */
  letter: string;
  title: string;
  /** Opens the square's actions. Omit when there are none. */
  onMore?: () => void;
  moreRef?: Ref<HTMLButtonElement>;
  /** Leaves the button's place empty while it is away for a moment, so the title is not set anew around it. */
  keepPlace?: boolean;
}

export const SheetHeader = forwardRef<HTMLDivElement, SheetHeaderProps>(function SheetHeader(
  { letter, title, onMore, moreRef, keepPlace = false },
  ref,
) {
  return (
    // The right padding leaves room for the sheet's close button, which sits on this line.
    // Sticky offsets are measured from inside the scroller's padding, so -top-2 (with the
    // matching -mt-2 and pt-2) keeps the paper flush with the scroller's top edge.
    <div ref={ref} className="paper sticky -top-2 z-[2] -mx-5 -mt-2 flex items-start gap-2.5 pb-2 pl-5 pr-14 pt-2">
      <span
        aria-hidden="true"
        className="mt-[6px] flex h-8 w-8 flex-none items-center justify-center rounded-full border-2 border-hall bg-white font-hall text-[19px] font-black leading-none text-hall"
      >
        {letter}
      </span>
      {/* Focusable from code only: the sheet puts focus here when it opens. */}
      <h2 tabIndex={-1} className={cn('t-title min-w-0 flex-1 break-words py-1 outline-none', titleSizeClass(title))}>
        {title}
      </h2>
      {onMore ? (
        <button
          ref={moreRef}
          type="button"
          onClick={onMore}
          aria-label="More for this square"
          className="flex h-11 w-11 flex-none items-center justify-center text-hall transition-transform duration-press ease-press active:scale-[0.92]"
        >
          <Glyph name="more" />
        </button>
      ) : (
        keepPlace && <span aria-hidden="true" className="h-11 w-11 flex-none" />
      )}
    </div>
  );
});
