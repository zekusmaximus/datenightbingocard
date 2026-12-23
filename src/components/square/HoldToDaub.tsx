// Placeholder: replaced by the press-and-hold dauber ring.
export interface HoldToDaubProps {
  /** Called once when the hold completes and the ink takes. */
  onDaub: () => void;
  /** Words inside the ring. */
  label?: string;
  disabled?: boolean;
  /** Diameter in pixels. */
  size?: number;
}

export function HoldToDaub({ onDaub, label = 'Hold to daub', disabled }: HoldToDaubProps) {
  return (
    <button type="button" className="btn btn-outline" disabled={disabled} onClick={onDaub}>
      {label}
    </button>
  );
}
