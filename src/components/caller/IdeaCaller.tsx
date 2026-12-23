// Placeholder: replaced by "Call an idea" (a suggestion from the built-in deck).
import type { DateSize } from '@/types';

export interface CalledIdea {
  title: string;
  teaser: string;
  size: DateSize;
  tags: string[];
}

export interface IdeaCallerProps {
  /** Called when the person takes the suggestion. */
  onPick: (idea: CalledIdea) => void;
  /** Titles already on the card, so the caller does not suggest them again. */
  exclude?: string[];
}

export function IdeaCaller(_props: IdeaCallerProps) {
  return null;
}
