// Placeholder: replaced by the square sheet (write an idea, hold to daub, memories, sealed squares).
import { Sheet } from '@/components/Sheet';
import { useSquare } from '@/stores/card';

export interface SquareSheetProps {
  /** The square to show, or null when closed. */
  squareId: string | null;
  onClose: () => void;
}

export function SquareSheet({ squareId, onClose }: SquareSheetProps) {
  const square = useSquare(squareId);
  return (
    <Sheet open={Boolean(square)} onOpenChange={(open) => !open && onClose()} title={square?.title || 'Square'}>
      <p className="t-body">{square?.teaser}</p>
    </Sheet>
  );
}
