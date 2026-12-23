// Placeholder: replaced by the caller ("Call a date", the ball, up next).
import type { Board, Square } from '@/types';

export interface CallerRackProps {
  board: Board;
  squares: Square[];
  /** Open a square's sheet. */
  onOpenSquare: (squareId: string) => void;
}

export function CallerRack(_props: CallerRackProps) {
  return null;
}
