// "Are you sure?" as a sheet. For anything that cannot be undone, the person types a
// word first, so a stray tap can never do it.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';

/**
 * The sheet slides in with its button under the finger that opened it, so the second
 * half of a double tap would answer the question before it has been read. For this long
 * the button lets a press go by, without a sign: nobody reads and answers any faster.
 */
const SETTLE_MS = 1000;

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What will happen, in plain words. */
  body: string;
  /** The verb on the button: it says exactly what happens. */
  confirmLabel: string;
  /** Paint the button as destructive. */
  danger?: boolean;
  /** If set, the button stays off until this word is typed. */
  typeToConfirm?: string;
  /**
   * What the button reads while onConfirm is working. With it the sheet stays until the
   * answer is in: Cancel, the X, Escape and a swipe do nothing in the meantime.
   */
  workingLabel?: string;
  /** Said on the sheet when it is still up after a press: what happened, and what to do. */
  note?: string | null;
  /** Other paper for the sheet: a card keeps the clothes of its year. */
  className?: string;
  /** The sheet closes when this is done, unless the answer is false. */
  onConfirm: () => void | boolean | Promise<void | boolean>;
}

export function Confirm({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  danger = false,
  typeToConfirm,
  workingLabel,
  note,
  className,
  onConfirm,
}: ConfirmProps) {
  const bodyId = useId();
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => {
    if (!open) {
      setTyped('');
      setWorking(false);
    }
  }, [open]);

  /** When this question came up. 0 while it is not up. */
  const openedAt = useRef(0);
  useLayoutEffect(() => {
    openedAt.current = open ? performance.now() : 0;
  }, [open]);

  const ready = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();
  /** Working on something that is not to be walked away from. */
  const held = working && workingLabel !== undefined;

  const confirm = async () => {
    const asked = openedAt.current;
    if (!ready || working || performance.now() - asked < SETTLE_MS) return;
    // On a slow line this can take longer than the question stays up. By then another one may
    // be up in the same place, and that one has not been answered.
    const stillUp = () => openedAt.current === asked;
    setWorking(true);
    try {
      if ((await onConfirm()) !== false && stillUp()) onOpenChange(false);
    } finally {
      if (stillUp()) setWorking(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!held) onOpenChange(next);
      }}
      dismissible={!held}
      title={title}
      describedBy={bodyId}
      className={className}
      footer={
        <div className="flex gap-3">
          <button type="button" className="btn btn-outline flex-1" disabled={held} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-printed'} flex-1 aria-disabled:pointer-events-none aria-disabled:opacity-100`}
            disabled={!ready || (working && !held)}
            // Not switched off while the sheet waits: that would drop the keyboard's place on it.
            aria-disabled={held || undefined}
            onClick={confirm}
          >
            {held ? workingLabel : confirmLabel}
          </button>
        </div>
      }
    >
      <p id={bodyId} className="t-body">
        {body}
      </p>
      {note !== undefined && <div role="status">{note && <p className="t-body mt-3 animate-fade-in">{note}</p>}</div>}
      {typeToConfirm && (
        <div className="mt-4">
          <label className="field-label" htmlFor="confirm-word">
            Type {typeToConfirm} to go ahead
          </label>
          <input
            id="confirm-word"
            className="field"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
        </div>
      )}
    </Sheet>
  );
}
