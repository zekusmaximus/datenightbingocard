// An idea, read: the hint, the plan, its labels, and where it came from.
import { isSealedByMe, previousBoard } from '@/lib/cards';
import { formatShortDay, today, weekdayName } from '@/lib/dates';
import { useCard } from '@/stores/card';
import { otherPersona, personaName, type Board, type Persona, type Square } from '@/types';
import type { IdeaField } from './IdeaForm';

interface IdeaViewProps {
  board: Board;
  square: Square;
  persona: Persona | null;
  /** Opens the form at a field. Omit when the idea can no longer be changed (a kept card). */
  onEdit?: (field: IdeaField) => void;
}

export function IdeaView({ board, square, persona, onEdit }: IdeaViewProps) {
  const teaser = (square.teaser ?? '').trim();
  const plan = (square.description ?? '').trim();

  // The year of the card this idea was carried over from, when this phone can see that card.
  const carriedYear = useCard((s) => {
    if (!square.carried_from) return null;
    const from = s.squares.find((sq) => sq.id === square.carried_from);
    const source = from ? s.boards.find((b) => b.id === from.board_id) : previousBoard(s.boards, board);
    return source?.year ?? null;
  });

  const sealedByMe = isSealedByMe(square, persona);
  const otherName = persona ? personaName(board, otherPersona(persona)) : '';
  const upNext = board.up_next_square_id === square.id;
  // A pencilled-in day that has gone by is treated as never set.
  const pencilled = square.planned_for && square.planned_for >= today() ? square.planned_for : null;

  return (
    <div className="animate-fade-in">
      {teaser && <p className="t-teaser mt-1">{teaser}</p>}
      {plan && <p className="t-body mt-2.5 whitespace-pre-line">{plan}</p>}

      {square.tags.length > 0 && (
        <ul className="mt-3.5 flex flex-wrap gap-2" aria-label="Labels">
          {square.tags.map((tag) => (
            <li key={tag} className="chip">
              {tag}
            </li>
          ))}
        </ul>
      )}

      {onEdit && (!teaser || !plan) && (
        <div className="-ml-1 mt-2 flex flex-wrap gap-x-5">
          {!teaser && (
            <button type="button" className="btn btn-plain" onClick={() => onEdit('teaser')}>
              Add a hint
            </button>
          )}
          {!plan && (
            <button type="button" className="btn btn-plain" onClick={() => onEdit('plan')}>
              Add the plan
            </button>
          )}
        </div>
      )}

      {square.carried_from && (
        <p className="t-caption mt-3.5 italic text-hall">
          {carriedYear ? `Carried over from your ${carriedYear} card.` : 'Carried over from an earlier card.'}
        </p>
      )}

      {sealedByMe && (
        <p className="t-caption mt-3.5 flex items-start gap-2.5">
          <span aria-hidden="true" className="foil mt-[2px] block h-[18px] w-[18px] flex-none" />
          <span>
            Sealed for {otherName}. They see foil until they scratch it.
          </span>
        </p>
      )}

      {(upNext || pencilled) && (
        <p className="t-caption mt-3.5 flex items-start gap-2.5">
          <span aria-hidden="true" className="ball mt-[1px] h-[18px] w-[18px]" />
          <span>
            {upNext && 'Up next. '}
            {pencilled && `Pencilled in for ${weekdayName(pencilled)}, ${formatShortDay(pencilled)}.`}
          </span>
        </p>
      )}
    </div>
  );
}
