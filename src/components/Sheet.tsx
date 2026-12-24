// The bottom sheet every screen uses: a strip of newsprint that slides up over the
// card, with a hall-blue rule along its top edge. Built on vaul (drag to dismiss,
// focus trap, Escape to close).
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Drawer } from 'vaul';
import { isIos } from '@/lib/device';
import { useSteadyTap } from '@/lib/steadyTap';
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

/** Things that lie over a sheet without being part of it: a toast, the Bingo call, midnight. */
const OVER_A_SHEET = '[data-sonner-toaster], [data-moment]';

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
  // What had focus when the sheet came up gets it back when the sheet goes.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);
  const steadyTap = useSteadyTap();

  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      shouldScaleBackground={false}
      dismissible={dismissible}
      // iPhones slide the page up by themselves until the field shows above the keyboard.
      // vaul moving and shrinking the sheet as well left the field underneath it, and the
      // sheet at the wrong height once the phone was turned.
      repositionInputs={!isIos()}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-ink/55" {...steadyTap} />
        <Drawer.Content
          {...steadyTap}
          // Named text on the sheet, or the hidden sentence below, or nothing at all.
          {...(describedBy ? { 'aria-describedby': describedBy } : description ? {} : { 'aria-describedby': undefined })}
          // Focus goes to the sheet itself, not to its first field: a field would bring the
          // keyboard up unasked. (A sheet that wants a field focused has done so by now, and
          // then this is not called.)
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            // Unless the next sheet is up already, with the cursor in one of its fields.
            const now = document.activeElement;
            if (now && now !== document.body && !(event.currentTarget as Node).contains(now)) return;
            if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
          }}
          // A press on "Undo", or on "Bingo!" to be done with it, is not a press beside the
          // sheet, and must not close it.
          onPointerDownOutside={(event) => {
            const target = event.detail.originalEvent.target;
            if (target instanceof Element && target.closest(OVER_A_SHEET)) event.preventDefault();
          }}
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
