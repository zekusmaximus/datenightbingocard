// Placeholder: replaced by the date stamp (the day a date happened, tappable to change).
export interface DateStampProps {
  /** YYYY-MM-DD, local calendar day. */
  day: string | null;
  /** Omit for a read-only stamp. */
  onChange?: (day: string) => void;
  /** Latest day that can be picked (defaults to today). */
  max?: string;
}

export function DateStamp({ day }: DateStampProps) {
  return <span>{day}</span>;
}
