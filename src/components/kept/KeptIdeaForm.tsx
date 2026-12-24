// Writing or rewriting an idea on last year's card while it is still the current one.
// Three plain fields that save as they are typed; once the card is kept the database
// refuses these changes, so this form is never shown there.
import { useCallback, useId } from 'react';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Persona, Square, SquarePatch } from '@/types';
import { useSavedText } from './useSavedText';

interface KeptIdeaFormProps {
  square: Square;
  /** Which person this phone is, so a newly written idea knows who wrote it. */
  persona: Persona | null;
  /** Put the cursor in the first field (a blank square goes straight into writing). */
  autoFocus?: boolean;
}

export function KeptIdeaForm({ square, persona, autoFocus = false }: KeptIdeaFormProps) {
  const id = useId();

  const patch = useCallback(
    (fields: SquarePatch) => {
      const { patchSquare, refresh } = useCard.getState();
      patchSquare(square.id, fields).catch(async (error: unknown) => {
        // The next card may have been given while this was being written: from then on this
        // one is kept, and the phone is on its way to the new one. No complaints there.
        await refresh({ quiet: true });
        const kept = useCard.getState().boards.some((b) => b.id === square.board_id && b.archived_at !== null);
        if (!kept) notify.error(error);
      });
    },
    [square.id, square.board_id],
  );

  const title = useSavedText(square.title, (value) => {
    // Whoever first puts words on a blank square wrote it.
    const firstWords = value !== null && (square.title ?? '').trim() === '' && square.author === null && persona !== null;
    patch(firstWords ? { title: value, author: persona } : { title: value });
  });
  const teaser = useSavedText(square.teaser, (value) => patch({ teaser: value }));
  const plan = useSavedText(square.description, (value) => patch({ description: value }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className="field-label" htmlFor={`${id}-title`}>
          The date
        </label>
        <input
          id={`${id}-title`}
          className="field"
          value={title.text}
          maxLength={60}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="next"
          onChange={(e) => title.onChange(e.target.value)}
          onBlur={title.onBlur}
        />
      </div>

      <div>
        <label className="field-label" htmlFor={`${id}-teaser`}>
          A hint
        </label>
        <input
          id={`${id}-teaser`}
          className="field"
          value={teaser.text}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="next"
          aria-describedby={`${id}-teaser-hint`}
          onChange={(e) => teaser.onChange(e.target.value)}
          onBlur={teaser.onBlur}
        />
        <p id={`${id}-teaser-hint`} className="field-hint">
          A line to look forward to.
        </p>
      </div>

      <div>
        <label className="field-label" htmlFor={`${id}-plan`}>
          The plan
        </label>
        <textarea
          id={`${id}-plan`}
          className="field"
          rows={4}
          value={plan.text}
          maxLength={600}
          onChange={(e) => plan.onChange(e.target.value)}
          onBlur={plan.onBlur}
        />
      </div>
    </div>
  );
}
