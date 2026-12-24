// The couple code: the one thing a new phone needs to get onto the card. It can be
// typed, pasted, or arrive as the whole invitation link.
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { DataError } from '@/data/errors';
import { extractCode, type Invitation } from '@/lib/links';
import { useCard } from '@/stores/card';
import { codeProblem, formatCodeField, readInvitationText } from './codeField';

export function JoinForm({ className }: { className?: string }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  // Reading the clipboard needs a secure page and a browser that allows it.
  const [canPaste] = useState(() => typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function');
  // A pasted link can say whose phone this is. Kept for as long as its code is the one in the field.
  const pasted = useRef<Invitation | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const joinButton = useRef<HTMLButtonElement>(null);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const invitation = readInvitationText(input.value);
    if (invitation?.persona) pasted.current = invitation;
    // Regroup only while typing at the end, so the caret never jumps mid-correction.
    const atEnd = input.selectionStart === null || input.selectionStart >= input.value.length;
    setText(atEnd ? formatCodeField(input.value) : input.value);
    setError(null);
  };

  const paste = async () => {
    let clip: string;
    try {
      clip = await navigator.clipboard.readText();
    } catch {
      // Refused, or the browser asked and was told no. The keyboard's own Paste still works.
      setError("Couldn’t read the clipboard. Press and hold the field, then choose Paste.");
      field.current?.focus();
      return;
    }
    const invitation = readInvitationText(clip);
    if (!invitation) {
      setError(
        clip.trim() === ''
          ? 'Nothing is copied yet. Copy the link your partner sent, then paste again.'
          : "That wasn’t a couple code or an invitation link. Copy the link your partner sent, then paste again.",
      );
      return;
    }
    pasted.current = invitation;
    setText(formatCodeField(clip));
    setError(null);
    joinButton.current?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (working) return;
    const code = extractCode(text);
    if (!code) {
      setError(codeProblem(text));
      field.current?.focus();
      return;
    }
    setError(null);
    setWorking(true);
    try {
      const persona = pasted.current?.code === code ? pasted.current.persona : null;
      // On success the store moves the app on to the card and this screen goes away.
      await useCard.getState().joinCard(code, persona);
    } catch (failure) {
      setError(failure instanceof DataError ? failure.message : "Couldn’t join the card. Try again in a moment.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <form className={className} onSubmit={submit} noValidate>
      <label htmlFor={id} className="field-label text-white">
        Couple code
      </label>
      <div className="flex items-stretch gap-1">
        {/* A code is the hall's printing, not their handwriting: Big Shoulders, spaced to read across two screens. */}
        <input
          ref={field}
          id={id}
          name="couple-code"
          className="field min-w-0 flex-1 font-hall text-[1.3125rem] font-bold tracking-[0.04em] placeholder:font-semibold placeholder:not-italic"
          value={text}
          onChange={onChange}
          placeholder="xxxx xxxx xxxx xxxx"
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
        />
        {canPaste && (
          <button type="button" className="btn btn-plain flex-none px-3" onClick={() => void paste()} disabled={working}>
            Paste
          </button>
        )}
      </div>
      {/* Danger red is unreadable as text on night ink, so the error sits on its own slip of newsprint. */}
      {error && (
        <p id={errorId} role="alert" className="paper t-caption mt-2 border-2 border-danger px-3 py-2">
          {error}
        </p>
      )}
      <p id={hintId} className="field-hint text-white/80">
        Your partner’s phone shows it under More, then Invitation. Or open the link they sent you.
      </p>
      <button ref={joinButton} type="submit" className="btn btn-paper btn-block mt-5" disabled={working}>
        {working ? 'Joining the card' : 'Join the card'}
      </button>
    </form>
  );
}
