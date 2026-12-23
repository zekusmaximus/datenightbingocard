// Placeholder: replaced by the "More" menu.
import { Sheet } from '@/components/Sheet';
import type { Board } from '@/types';

export interface MoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: Board;
}

export function MoreSheet({ open, onOpenChange }: MoreSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="More">
      <p className="t-body">Coming up.</p>
    </Sheet>
  );
}
