// Labels on an idea: type one, press comma or return, and it becomes a chip. A chip
// is its own remove button.
import { useState, type KeyboardEvent } from 'react';
import { Glyph } from '@/components/Glyph';
import { LABELS_MAX, LABEL_MAX, addLabels } from './IdeaWords';

interface IdeaLabelsProps {
  id: string;
  labels: string[];
  onChange: (labels: string[]) => void;
}

export function IdeaLabels({ id, labels, onChange }: IdeaLabelsProps) {
  const [typed, setTyped] = useState('');
  const full = labels.length >= LABELS_MAX;

  const add = (text: string) => {
    const next = addLabels(labels, text);
    if (next.length !== labels.length) onChange(next);
    setTyped('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    add(typed);
  };

  return (
    <div>
      <label className="field-label" htmlFor={full ? undefined : id}>
        Labels
      </label>
      {labels.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {labels.map((label) => (
            <li key={label}>
              <button
                type="button"
                className="chip min-h-[44px]"
                aria-label={`Remove the label ${label}`}
                onClick={() => onChange(labels.filter((l) => l !== label))}
              >
                {label}
                <Glyph name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <input
          id={id}
          className="field scroll-mb-6 scroll-mt-28"
          value={typed}
          // One over the limit so a comma can still be typed after a full-length label.
          maxLength={LABEL_MAX + 1}
          placeholder="outdoors, free, after dark"
          enterKeyHint="enter"
          autoCapitalize="none"
          autoComplete="off"
          onChange={(e) => {
            // Phone keyboards do not always send a key event for the comma, so it is read from the text.
            if (e.target.value.includes(',')) add(e.target.value);
            else setTyped(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (typed.trim() !== '') add(typed);
          }}
        />
      )}
      <p className="field-hint">{full ? 'Six labels fill a square. Tap one to take it off.' : 'Type one, then press comma or return. Tap a label to take it off.'}</p>
    </div>
  );
}
