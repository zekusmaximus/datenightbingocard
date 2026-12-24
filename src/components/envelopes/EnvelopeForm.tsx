// What goes into an envelope, while it is being written. It stays on this phone from the
// first letter until it is sealed in, and is sealed later if there is no signal now
// (give/drafts.ts).
import { useId, useState, type FormEvent } from 'react';
import { dropDraft, insistOnDraft, keepDraft, sealDraft, useDraft } from '@/components/give/drafts';
import type { PrizeRung } from '@/types';
import { SENTENCE_MAX, cleanSentence, placeholderFor } from './envelopeCopy';

interface EnvelopeFormProps {
  boardId: string;
  rung: PrizeRung;
  /** The two of them write this one together. */
  shared: boolean;
  /** What the envelope says now. Null while there is nothing in it. */
  written: string | null;
  /** There is another sentence in it by now. One of the two has to be chosen. */
  taken: boolean;
  /** That other sentence is the other person's. */
  theirs: boolean;
  /** This one goes in by itself as soon as it can. */
  waiting: boolean;
  /** Nobody asks for this form any more: it closes once there is nothing left in it to seal. */
  onDone: () => void;
}

export function EnvelopeForm({ boardId, rung, shared, written, taken, theirs, waiting, onDone }: EnvelopeFormProps) {
  const what = { boardId, rung };
  const draft = useDraft(what);
  const [text, setText] = useState(draft?.text ?? written ?? '');
  /** What the envelope said when this was begun, however often the field is emptied on the way. */
  const [begun] = useState(written);
  const [busy, setBusy] = useState(false);
  const fieldId = useId();
  const hintId = useId();
  const sentence = cleanSentence(text);

  const seal = async (event: FormEvent) => {
    event.preventDefault();
    if (!sentence || busy) return;
    setBusy(true);
    // (One that was refused is not written down any more.)
    if (!draft) keepDraft(what, text, begun);
    onDone();
    await (taken ? insistOnDraft(what) : sealDraft(what));
    setBusy(false);
  };

  const leave = () => {
    dropDraft(what);
    onDone();
  };

  return (
    <form onSubmit={seal} className="mt-4">
      <label htmlFor={fieldId} className="field-label">
        What’s inside?
      </label>
      <textarea
        id={fieldId}
        className="field"
        rows={2}
        maxLength={SENTENCE_MAX}
        placeholder={placeholderFor(rung, shared)}
        aria-describedby={hintId}
        readOnly={busy}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          keepDraft(what, e.target.value, begun);
        }}
      />
      <p id={hintId} className="field-hint">
        {shared ? 'One sentence, written together.' : 'One sentence. Only this phone can read it until the envelope opens.'}
      </p>
      <div role="status">
        {waiting && !busy && <p className="t-label mt-3 text-hall">Kept on this phone. It gets sealed when there is a connection.</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
        <button type="submit" className="btn btn-printed" disabled={!sentence || busy}>
          {busy ? 'Sealing it' : theirs ? 'Seal mine instead' : taken ? 'Seal this instead' : 'Seal it'}
        </button>
        {written !== null && (
          <button type="button" className="btn btn-plain" onClick={leave} disabled={busy}>
            {theirs ? 'Leave theirs' : taken ? 'Leave it as it is' : 'Keep it as it was'}
          </button>
        )}
      </div>
    </form>
  );
}
