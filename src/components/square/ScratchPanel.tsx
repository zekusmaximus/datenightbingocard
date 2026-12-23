// Placeholder: replaced by the scratch-off foil panel.
import type { ReactNode } from 'react';

export interface ScratchPanelProps {
  /** What is under the foil. */
  children: ReactNode;
  /** Called once, when enough foil is gone (or "Show it without scratching" is used). */
  onRevealed: () => void;
  /** Panel height in pixels; the width fills the sheet. */
  height?: number;
}

export function ScratchPanel({ children, onRevealed }: ScratchPanelProps) {
  return (
    <div>
      {children}
      <button type="button" className="btn btn-plain" onClick={onRevealed}>
        Show it without scratching
      </button>
    </div>
  );
}
