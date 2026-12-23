// "Bring one back": last year's ideas that are still good, to fill a blank square with.
import { Sheet } from '@/components/Sheet';
import type { Square } from '@/types';

interface IdeaBringBackProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The year of the card the ideas come from. */
  year: number;
  ideas: Square[];
  onPick: (idea: Square) => void;
}

export function IdeaBringBack({ open, onOpenChange, year, ideas, onPick }: IdeaBringBackProps) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Bring one back from ${year}`}
      description={`Ideas from your ${year} card that are still good. Pick one to fill this square.`}
    >
      <p className="t-caption text-ink-soft">Still good, all of them. Pick one and it fills this square.</p>
      <ul className="mt-3">
        {ideas.map((idea) => (
          <li key={idea.id} className="border-t-2 border-hall">
            <button
              type="button"
              onClick={() => onPick(idea)}
              className="flex min-h-[56px] w-full flex-col items-start justify-center py-2.5 text-left transition-transform duration-press ease-press active:scale-[0.99]"
            >
              <span className="t-label text-ink">{idea.title}</span>
              {idea.teaser && <span className="t-caption mt-1 italic text-ink-soft">{idea.teaser}</span>}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
