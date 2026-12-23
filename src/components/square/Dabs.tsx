// Placeholder: replaced by the five-dab rating.
export interface DabsProps {
  /** 1 to 5, or null when not rated. */
  value: number | null;
  /** Omit for a read-only row. Tapping the current value again clears it (null). */
  onChange?: (value: number | null) => void;
  /** Dab diameter in pixels. */
  size?: number;
  /** Accessible name, e.g. "How was it?". */
  label?: string;
}

export function Dabs({ value }: DabsProps) {
  return <span>{value ?? 0} of 5</span>;
}
