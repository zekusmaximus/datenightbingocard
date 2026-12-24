// A full page that is not the card: a sheet of newsprint inside the hall-blue frame,
// with a masthead that says where you are and takes you back.
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { ClockStrip } from './ClockStrip';
import { Glyph } from './Glyph';

interface PageProps {
  title: string;
  /** Where "back" goes. Defaults to the card. */
  backTo?: string;
  /** Spoken name for the back button, e.g. "Back to the card". */
  backLabel?: string;
  /** Sits on the right of the masthead. */
  action?: ReactNode;
  children: ReactNode;
  /** Pinned at the bottom: the thumb zone. */
  footer?: ReactNode;
  /** Extra classes for the paper, e.g. "skin-2026". */
  className?: string;
  /** No paper: the content sits straight on the hall blue, and is coloured for it. */
  bare?: boolean;
}

export function Page({ title, backTo = '/', backLabel = 'Back to the card', action, children, footer, className, bare = false }: PageProps) {
  const navigate = useNavigate();
  return (
    <div className="on-blue flex min-h-dvh flex-col">
      <ClockStrip />
      <div className="app-column flex min-h-dvh flex-col">
        <header className="safe-top flex-none">
          <div className="flex h-14 items-center gap-1 px-2">
            <button
              type="button"
              onClick={() => navigate(backTo)}
              aria-label={backLabel}
              className="flex h-11 w-11 flex-none items-center justify-center text-white"
            >
              <Glyph name="back" />
            </button>
            <h1 className="t-heading min-w-0 flex-1 truncate text-white">{title}</h1>
            {action}
          </div>
        </header>
        <main className={cn('mx-3 flex-1', bare ? 'px-1 pb-4 pt-1' : 'paper px-5 py-5', !footer && 'mb-3', className)}>{children}</main>
        {footer && (
          <footer className="paper mx-3 mb-3 flex-none border-t-2 border-hall px-5 pt-3" style={{ paddingBottom: 'calc(0.75rem + var(--safe-bottom))' }}>
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
