// "Neither of you has a card yet?" Two names, and a fresh card is dealt for the year.
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Sheet } from '@/components/Sheet';
import { DataError } from '@/data/errors';
import { isIos } from '@/lib/device';
import { useCard } from '@/stores/card';
import { NAME_MAX, cleanName } from './newCard';

interface StartCardSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The year the card is for. Shown, not chosen. */
  year: number;
}

type NameField = 'yours' | 'theirs';

export function StartCardSheet({ open, onOpenChange, year }: StartCardSheetProps) {
  const id = useId();
  const [yours, setYours] = useState('');
  const [theirs, setTheirs] = useState('');
  const [missing, setMissing] = useState<NameField | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const yoursField = useRef<HTMLInputElement>(null);
  const theirsField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setMissing(null);
      setError(null);
      return;
    }
    // The sheet does not take focus by itself. Wait for it to finish sliding up, so the
    // keyboard does not arrive halfway through. An iPhone may move the page for it: that
    // is how it brings the field above its keyboard.
    const timer = window.setTimeout(() => yoursField.current?.focus({ preventScroll: !isIos() }), 420);
    return () => window.clearTimeout(timer);
  }, [open]);

  // The keyboard's key reads "next" on the first name, so it goes on to the other one. It
  // would start the card otherwise, and be told that a name is missing.
  const onYoursKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !cleanName(yours)) return;
    event.preventDefault();
    theirsField.current?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (working) return;
    const personA = cleanName(yours);
    const personB = cleanName(theirs);
    if (!personA || !personB) {
      const which: NameField = personA ? 'theirs' : 'yours';
      setMissing(which);
      (which === 'yours' ? yoursField : theirsField).current?.focus();
      return;
    }
    setMissing(null);
    setError(null);
    setWorking(true);
    try {
      // Whoever starts the card is its first person. On success the app moves on to the card.
      await useCard.getState().createCard({ personA, personB, year, persona: 'a' });
    } catch (failure) {
      setError(failure instanceof DataError ? failure.message : "Couldn't start the card. Try again in a moment.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Start a new card"
      description={`Two names, and a card is dealt for ${year}.`}
      footer={
        <button type="submit" form={id} className="btn btn-printed btn-block" disabled={working}>
          {working ? 'Starting the card' : 'Start the card'}
        </button>
      }
    >
      <p className="t-teaser -mt-1">for {year}</p>
      <form id={id} className="mt-5 space-y-4" onSubmit={submit} noValidate>
        <div>
          <label className="field-label" htmlFor={`${id}-yours`}>
            Your name
          </label>
          <input
            ref={yoursField}
            id={`${id}-yours`}
            className="field"
            value={yours}
            onChange={(e) => {
              setYours(e.target.value);
              if (missing === 'yours') setMissing(null);
            }}
            onKeyDown={onYoursKey}
            maxLength={NAME_MAX}
            autoComplete="given-name"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            aria-invalid={missing === 'yours' ? true : undefined}
            aria-describedby={missing === 'yours' ? `${id}-yours-error` : undefined}
          />
          {missing === 'yours' && (
            <p id={`${id}-yours-error`} className="field-error" role="alert">
              The card needs your name.
            </p>
          )}
        </div>
        <div>
          <label className="field-label" htmlFor={`${id}-theirs`}>
            Their name
          </label>
          <input
            ref={theirsField}
            id={`${id}-theirs`}
            className="field"
            value={theirs}
            onChange={(e) => {
              setTheirs(e.target.value);
              if (missing === 'theirs') setMissing(null);
            }}
            maxLength={NAME_MAX}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={missing === 'theirs' ? true : undefined}
            aria-describedby={missing === 'theirs' ? `${id}-theirs-error` : undefined}
          />
          {missing === 'theirs' && (
            <p id={`${id}-theirs-error`} className="field-error" role="alert">
              The card needs their name.
            </p>
          )}
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
