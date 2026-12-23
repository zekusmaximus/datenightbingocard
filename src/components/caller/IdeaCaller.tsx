// "Call an idea": the caller's gesture, small, inside a blank square. A ball rolls out
// with a suggestion from the built-in deck; take it or call another.
import { useRef, useState } from 'react';
import { Ball } from '@/components/ink/Ball';
import { IDEAS } from '@/data/ideas';
import { play } from '@/lib/sound';
import { drawIdea } from './deck';
import './caller.css';

export interface CalledIdea {
  title: string;
  teaser: string;
  tags: string[];
}

export interface IdeaCallerProps {
  /** Called when the person takes the suggestion. */
  onPick: (idea: CalledIdea) => void;
  /** Titles already on the card, so the caller does not suggest them again. */
  exclude?: string[];
}

export function IdeaCaller({ onPick, exclude = [] }: IdeaCallerProps) {
  const [idea, setIdea] = useState<CalledIdea | null>(null);
  // Titles shown since the sheet opened, so nothing comes round twice before the deck is spent.
  const seen = useRef<string[]>([]);

  const call = () => {
    const draw = drawIdea(IDEAS, { exclude, seen: seen.current, random: Math.random });
    if (!draw) return;
    seen.current = draw.seen;
    setIdea(draw.idea);
    play('roll');
  };

  const use = () => {
    if (!idea) return;
    play('pop');
    onPick(idea);
    setIdea(null);
  };

  if (!idea) {
    return (
      <button type="button" className="btn btn-plain -ml-1 gap-2.5" onClick={call}>
        <Ball size={26} />
        Call an idea
      </button>
    );
  }

  return (
    <div className="mb-1 mt-2 w-full border-2 border-hall p-3" role="group" aria-label="An idea from the caller" aria-live="polite">
      {/* Keyed by the idea, so each one rolls in afresh. */}
      <div key={idea.title} className="flex items-start gap-3">
        <span className="caller-roll-small mt-0.5 flex-none">
          <Ball size={34} />
        </span>
        <div className="min-w-0 flex-1 animate-fade-in">
          <p className="t-heading break-words">{idea.title}</p>
          <p className="t-body mt-1 italic">{idea.teaser}</p>
          {idea.tags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Labels">
              {idea.tags.map((tag) => (
                <li key={tag} className="chip">
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-printed btn-small" onClick={use}>
          Use it
        </button>
        <button type="button" className="btn btn-outline btn-small" onClick={call}>
          Another
        </button>
      </div>
    </div>
  );
}
