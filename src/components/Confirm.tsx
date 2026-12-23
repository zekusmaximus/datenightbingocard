// "Are you sure?" as a sheet. For anything that cannot be undone, the person types a
// word first, so a stray tap can never do it.
import { useEffect, useId, useState } from 'react';
import { Sheet } from './Sheet';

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
  onConfirm: () => void | Promise<void>;
}

export function Confirm({ open, onOpenChange, title, body, confirmLabel, danger = false, typeToConfirm, onConfirm }: ConfirmProps) {
  const bodyId = useId();
  const [typed, setTyped] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => {
    if (!open) {
      setTyped('');
      setWorking(false);
    }
  }, [open]);

  const ready = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();

  const confirm = async () => {
    if (!ready || working) return;
    setWorking(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      describedBy={bodyId}
      footer={
        <div className="flex gap-3">
          <button type="button" className="btn btn-outline flex-1" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-printed'} flex-1`} disabled={!ready || working} onClick={confirm}>
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p id={bodyId} className="t-body">
        {body}
      </p>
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
