// The bottom sheet every screen uses: a strip of newsprint that slides up over the
// card, with a hall-blue rule along its top edge. Built on vaul (drag to dismiss,
// focus trap, Escape to close).
import type { ReactNode } from 'react';
import { Drawer } from 'vaul';
import { cn } from '@/lib/utils';
import { Glyph } from './Glyph';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read by screen readers as the sheet's name. Shown as the heading unless `hideTitle`. */
  title: string;
  hideTitle?: boolean;
  /** One sentence for screen readers about what the sheet is for, when nothing on it says so. */
  description?: string;
  /** The id of text on the sheet that already says what it is for (read once, not twice). */
  describedBy?: string;
  children: ReactNode;
  /** Pinned under the scrolling content: the thumb zone. */
  footer?: ReactNode;
  /** Extra classes for the paper (for example "skin-2026" on last year's card). */
  className?: string;
  /** Fill most of the screen even when the content is short. */
  tall?: boolean;
  /** Turn off swipe-to-dismiss (for sheets with their own touch gestures, like scratching). */
  dismissible?: boolean;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  hideTitle = false,
  description,
  describedBy,
  children,
  footer,
  className,
  tall = false,
  dismissible = true,
}: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false} dismissible={dismissible}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-ink/55" />
        <Drawer.Content
          // Named text on the sheet, or the hidden sentence below, or nothing at all.
          {...(describedBy ? { 'aria-describedby': describedBy } : description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'paper fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-[460px] flex-col border-t-[3px] border-hall outline-none',
            tall ? 'h-[92dvh]' : 'max-h-[92dvh]',
            className,
          )}
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-11 flex-none bg-hall" />
          <div className="flex flex-none items-start justify-between gap-3 px-5 pt-3">
            <Drawer.Title className={cn('t-title min-w-0 flex-1 break-words', hideTitle && 'visually-hidden')}>{title}</Drawer.Title>
            <Drawer.Close
              aria-label="Close"
              className="-mr-2 -mt-1 flex h-11 w-11 flex-none items-center justify-center text-hall"
            >
              <Glyph name="close" />
            </Drawer.Close>
          </div>
          {description && !describedBy && <Drawer.Description className="visually-hidden">{description}</Drawer.Description>}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-2">{children}</div>
          {footer && (
            <div className="flex-none border-t-2 border-hall px-5 pt-3" style={{ paddingBottom: 'calc(0.75rem + var(--safe-bottom))' }}>
              {footer}
            </div>
          )}
          {!footer && <div className="flex-none" style={{ height: 'var(--safe-bottom)' }} />}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
