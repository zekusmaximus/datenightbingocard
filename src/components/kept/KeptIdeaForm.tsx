// Writing or rewriting an idea on last year's card while it is still the current one.
// Three plain fields that save as they are typed, the way the newer card's form does (see
// SheetSaver). Once the card is kept the database takes no more ideas, so this form is
// never shown there.
import { useEffect, useId, useState } from 'react';
import { PLAN_MAX, TEASER_MAX, TITLE_MAX, cleanText } from '@/components/square/IdeaWords';
import { useSquareSaver } from '@/components/square/SheetSaver';
import { useRoom } from '@/components/square/useRoom';
import { isBlank } from '@/lib/outbox';
import { isBeingWritten } from '@/stores/card';
import type { Persona, Square } from '@/types';

interface KeptIdeaFormProps {
  square: Square;
  /** Which person this phone is, so a newly written idea knows who wrote it. */
  persona: Persona | null;
  /** Put the cursor in the first field (a blank square goes straight into writing). */
  autoFocus?: boolean;
}

type Field = 'title' | 'teaser' | 'plan';

export function KeptIdeaForm({ square, persona, autoFocus = false }: KeptIdeaFormProps) {
  const id = useId();
  const saver = useSquareSaver(square.id);

  // A new idea stays on this phone until the form is left. Then it goes on the card, and if
  // the other person has written in the same square meanwhile, into the next blank one.
  const [fresh] = useState(() => isBlank(square.title) || isBeingWritten(square.id));
  useEffect(() => saver.keepHere(fresh), [saver, fresh]);

  /** What is in a field that is being typed in. Every other field shows the card. */
  const [typed, setTyped] = useState<Partial<Record<Field, string>>>({});
  const title = typed.title ?? square.title ?? '';
  const teaser = typed.teaser ?? square.teaser ?? '';
  const plan = typed.plan ?? square.description ?? '';
  const titleRoom = useRoom(TITLE_MAX, square.title);
  const teaserRoom = useRoom(TEASER_MAX, square.teaser);
  const planRoom = useRoom(PLAN_MAX, square.description);

  const type = (field: Field, text: string) => setTyped((t) => ({ ...t, [field]: text }));
  const leave = (field: Field) => {
    saver.flush();
    setTyped((t) => ({ ...t, [field]: undefined }));
  };

  /** Whoever first puts words on a blank square wrote it. */
  const saveTitle = (words: string | null) => saver.save(fresh ? { title: words, author: words === null ? null : persona } : { title: words });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className="field-label" htmlFor={`${id}-title`}>
          The date
        </label>
        <input
          id={`${id}-title`}
          className="field"
          value={title}
          maxLength={titleRoom}
          autoFocus={autoFocus}
          autoComplete="off"
          enterKeyHint="next"
          onChange={(e) => {
            type('title', e.target.value);
            const words = cleanText(e.target.value, titleRoom);
            // An idea keeps its old title while that is being retyped: without one it would
            // be off the card. It goes when the field is left empty.
            if (words !== null || fresh) saveTitle(words);
          }}
          onBlur={() => {
            if (!fresh && typed.title !== undefined && isBlank(typed.title)) saveTitle(null);
            leave('title');
          }}
        />
      </div>

      <div>
        <label className="field-label" htmlFor={`${id}-teaser`}>
          A hint
        </label>
        <input
          id={`${id}-teaser`}
          className="field"
          value={teaser}
          maxLength={teaserRoom}
          autoComplete="off"
          enterKeyHint="next"
          aria-describedby={`${id}-teaser-hint`}
          onChange={(e) => {
            type('teaser', e.target.value);
            saver.save({ teaser: cleanText(e.target.value, teaserRoom) });
          }}
          onBlur={() => leave('teaser')}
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
          value={plan}
          maxLength={planRoom}
          onChange={(e) => {
            type('plan', e.target.value);
            saver.save({ description: cleanText(e.target.value, planRoom) });
          }}
          onBlur={() => leave('plan')}
        />
      </div>
    </div>
  );
}
