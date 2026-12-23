// The card's one menu: a short list of large rows, each only when it applies.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Sheet } from '@/components/Sheet';
import { moreRows } from '@/components/settings/more';
import { now } from '@/lib/clock';
import { useCard, useMyPersona } from '@/stores/card';
import type { Board } from '@/types';

export interface MoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: Board;
}

export function MoreSheet({ open, onOpenChange, board }: MoreSheetProps) {
  const boards = useCard((s) => s.boards);
  const persona = useMyPersona(board.id);
  // `open` is a dependency on purpose: the clock is read again each time the menu opens.
  const rows = useMemo(() => moreRows({ board, boards, persona, at: now() }), [board, boards, persona, open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="More" description="Other places on the card, and settings.">
      <nav aria-label="More">
        <ul className="border-y-2 border-hall">
          {rows.map((row) => (
            <li key={row.key} className="border-t-2 border-hall first:border-t-0">
              <Link
                to={row.to}
                onClick={() => onOpenChange(false)}
                className="block origin-left py-3 transition-transform duration-press ease-press active:scale-[0.97]"
              >
                <span className="t-heading block text-hall">{row.title}</span>
                <span className="t-caption mt-1 block text-ink">{row.caption}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Sheet>
  );
}
