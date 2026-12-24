// "One line each": a sentence about the date from each of them.
//
// A phone shows a field for its own person. The other person's line is shown once it
// exists; until then there is only a quiet way to write it from this phone too, so
// nobody is ever looking at a blank that reads as something owed.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { isIos } from '@/lib/device';
import { useMyPersona } from '@/stores/card';
import { otherPersona, personaName, type Board, type Persona, type Square } from '@/types';
import { LINE_MAX, cleanText, nearlyFull, singleLine } from './IdeaWords';
import { linePrompt } from './SheetParts';
import { useSquareSaver } from './SheetSaver';

export interface LinesEditorProps {
  board: Board;
  square: Square;
  /** Read-only when false. */
  editable?: boolean;
}

const lineOf = (square: Square, who: Persona): string => (who === 'a' ? square.line_a : square.line_b) ?? '';

function LineQuote({ text, name, onEdit }: { text: string; name: string; onEdit?: () => void }) {
  return (
    <figure className="border-l-[3px] border-heart pl-3">
      <blockquote className="t-body italic">
        {'\u201C'}
        {text}
        {'\u201D'}
      </blockquote>
      <figcaption className="flex min-h-[28px] items-center justify-between gap-3">
        <span className="t-small-label text-muted-foreground">{name}</span>
        {onEdit && (
          <button type="button" className="btn btn-plain -mr-1 text-[1rem]" onClick={onEdit} aria-label={`Edit ${name}'s line`}>
            Edit
          </button>
        )}
      </figcaption>
    </figure>
  );
}

interface LineFieldProps {
  label: string;
  /** What is stored. */
  value: string;
  placeholder: string;
  autoFocus?: boolean;
  onType: (text: string) => void;
  onLeave: () => void;
}

/** One line of text that wraps instead of scrolling sideways, so a long line stays readable. */
function LineField({ label, value, placeholder, autoFocus = false, onType, onLeave }: LineFieldProps) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const focused = useRef(false);
  const [draft, setDraft] = useState(value);

  // What the other phone writes shows up here, unless this phone is in the middle of typing.
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  }, [draft]);

  useEffect(() => {
    // An iPhone may move: that is how it brings the field above its keyboard.
    if (autoFocus) box.current?.focus({ preventScroll: !isIos() });
  }, [autoFocus]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  const count = nearlyFull(draft.length, LINE_MAX);

  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        ref={box}
        rows={1}
        className="field scroll-mb-6 scroll-mt-28"
        // One line that wraps: the shared textarea rules (a tall minimum, a resize grip) do not apply.
        style={{ minHeight: 0, resize: 'none', overflow: 'hidden' }}
        value={draft}
        maxLength={LINE_MAX}
        placeholder={placeholder}
        enterKeyHint="done"
        autoCapitalize="sentences"
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          onLeave();
        }}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          const text = singleLine(e.target.value);
          setDraft(text);
          onType(text);
        }}
      />
      {count && <p className="field-hint text-right">{count}</p>}
    </div>
  );
}

export function LinesEditor({ board, square, editable = true }: LinesEditorProps) {
  const persona = useMyPersona(board.id);
  const saver = useSquareSaver(square.id);
  const [writingTheirs, setWritingTheirs] = useState(false);

  const type = (who: Persona) => (text: string) => {
    const line = cleanText(text, LINE_MAX);
    saver.save(who === 'a' ? { line_a: line } : { line_b: line });
  };

  if (!editable) {
    const written = (['a', 'b'] as const).filter((who) => lineOf(square, who).trim() !== '');
    if (written.length === 0) return null;
    return (
      <section aria-label="One line each" className="flex flex-col gap-3">
        {written.map((who) => (
          <LineQuote key={who} text={lineOf(square, who).trim()} name={personaName(board, who)} />
        ))}
      </section>
    );
  }

  const field = (who: Persona, slot: 0 | 1, autoFocus = false) => (
    <LineField
      key={who}
      label={`${personaName(board, who)}'s line`}
      value={lineOf(square, who)}
      placeholder={linePrompt(square.id, slot)}
      autoFocus={autoFocus}
      onType={type(who)}
      onLeave={saver.flush}
    />
  );

  const heading = <h3 className="t-label text-primary">One line each</h3>;

  // A phone that has not said whose it is cannot tell "mine" from "theirs": both fields.
  if (persona === null) {
    return (
      <section className="flex flex-col gap-3">
        {heading}
        {field('a', 0)}
        {field('b', 1)}
      </section>
    );
  }

  const other = otherPersona(persona);
  const otherName = personaName(board, other);
  const theirs = lineOf(square, other).trim();

  return (
    <section className="flex flex-col gap-3">
      {heading}
      {field(persona, 0)}
      {writingTheirs ? (
        field(other, 1, true)
      ) : theirs !== '' ? (
        <LineQuote text={theirs} name={otherName} onEdit={() => setWritingTheirs(true)} />
      ) : (
        <button type="button" className="btn btn-plain -ml-1 self-start text-[1rem]" onClick={() => setWritingTheirs(true)}>
          Write {otherName}'s line too
        </button>
      )}
    </section>
  );
}
