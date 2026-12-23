// An idea on last year's card that has not happened. It is printed whole and at full
// strength (it is still good), with two things that can be done about it: say it did
// happen after all, or bring it along to the newer card.
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Board, Square } from '@/types';
import { broughtTo, landingSquare } from './kept';

interface KeptIdeaProps {
  square: Square;
  /** Set while the card can still be rewritten (it is not kept yet). */
  onEdit?: () => void;
}

export function KeptIdea({ square, onEdit }: KeptIdeaProps) {
  const teaser = (square.teaser ?? '').trim();
  const plan = (square.description ?? '').trim();
  return (
    <div>
      {teaser && <p className="t-teaser text-ink-soft">{teaser}</p>}
      {plan && <p className="t-body mt-3 whitespace-pre-line">{plan}</p>}
      {square.tags.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Labels">
          {square.tags.map((tag) => (
            <li key={tag} className="chip">
              {tag}
            </li>
          ))}
        </ul>
      )}
      {onEdit && (
        <button type="button" className="btn btn-plain -ml-1 mt-2" onClick={onEdit}>
          Edit the idea
        </button>
      )}
    </div>
  );
}

interface KeptIdeaActionsProps {
  square: Square;
  /** The card after this one, when this phone can see it. */
  newer: Board | null;
  /** "We did this one" was tapped: ask roughly when. */
  onDid: () => void;
}

export function KeptIdeaActions({ square, newer, onDid }: KeptIdeaActionsProps) {
  const squares = useCard((s) => s.squares);
  const [bringing, setBringing] = useState(false);
  const went = newer ? broughtTo(squares, newer.id, square.id) : null;
  const landing = newer ? landingSquare(squares, newer.id) : null;

  const bring = async () => {
    if (!landing || bringing) return;
    setBringing(true);
    try {
      await useCard.getState().patchSquare(landing.id, {
        title: square.title,
        teaser: square.teaser,
        description: square.description,
        tags: square.tags,
        carried_from: square.id,
        author: null,
      });
    } catch (error) {
      notify.error(error);
    } finally {
      setBringing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="btn btn-printed btn-block" onClick={onDid}>
        We did this one
      </button>
      {newer &&
        (went ? (
          <p className="t-body animate-fade-in py-2.5 text-center text-ink-soft" role="status">
            Went to {newer.year}.
          </p>
        ) : landing ? (
          <button type="button" className="btn btn-outline btn-block" disabled={bringing} onClick={bring}>
            Bring it to {newer.year}
          </button>
        ) : (
          <p className="t-body py-2.5 text-center text-ink-soft">The {newer.year} card is full.</p>
        ))}
    </div>
  );
}
