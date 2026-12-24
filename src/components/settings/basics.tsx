// The everyday half of the settings page: what the card is called, whose phone this
// is, whether it is in step with the server, how much room the photos take.
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { coupleNames } from '@/lib/cardCopy';
import { storageUsed } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { play, unlockAudio } from '@/lib/sound';
import { useCard, useMyPersona } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { personaName, type Board, type BoardPatch, type Persona } from '@/types';
import { possessive, stepStatus, storageFraction, storageLine } from './copy';
import { Section } from './Section';
import { useSavedText } from './useSavedText';

const PERSONAS: readonly Persona[] = ['a', 'b'];

// button.chip is 40px tall; anything tapped on this page is at least 44.
const CHIP = 'chip !min-h-[44px] min-w-[52px] justify-center break-words transition-transform duration-press ease-press active:scale-[0.97]';

function SavedField({
  board,
  field,
  label,
  hideLabel = false,
  maxLength,
}: {
  board: Board;
  field: 'board_title' | 'person_a' | 'person_b';
  label: string;
  hideLabel?: boolean;
  maxLength: number;
}) {
  const id = useId();
  const text = useSavedText(board[field], (value) => {
    const patch: BoardPatch = { [field]: value };
    useCard
      .getState()
      .patchBoard(board.id, patch)
      .catch((error: unknown) => notify.error(error));
  });
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : 'field-label'}>
        {label}
      </label>
      <input
        id={id}
        className="field"
        value={text.value}
        maxLength={maxLength}
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="done"
        onChange={(e) => text.onChange(e.target.value)}
        onFocus={text.onFocus}
        onBlur={text.onBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </div>
  );
}

export function CardSection({ board }: { board: Board }) {
  if (board.archived_at !== null) {
    return (
      <Section title="The card">
        <p className="t-label">{board.board_title}</p>
        <p className="t-names">{coupleNames(board)}</p>
        <p className="t-caption text-ink-soft">The {board.year} card is kept as it was.</p>
      </Section>
    );
  }
  return (
    <Section title="The card">
      <SavedField board={board} field="board_title" label="Title" maxLength={60} />
      <fieldset className="min-w-0">
        <legend className="field-label">The two of you</legend>
        <div className="grid grid-cols-2 gap-3">
          <SavedField board={board} field="person_a" label="One name" hideLabel maxLength={40} />
          <SavedField board={board} field="person_b" label="The other name" hideLabel maxLength={40} />
        </div>
      </fieldset>
    </Section>
  );
}

export function PhoneSection({ board }: { board: Board }) {
  const persona = useMyPersona(board.id);
  const sound = usePrefs((s) => s.sound);
  const [saving, setSaving] = useState(false);
  const soundLabel = useId();

  const choose = async (next: Persona) => {
    if (next === persona || saving) return;
    setSaving(true);
    try {
      await useCard.getState().setPersona(board.id, next);
    } catch (error) {
      notify.error(error);
    } finally {
      setSaving(false);
    }
  };

  const setSound = (on: boolean) => {
    usePrefs.getState().setSound(on);
    if (on) {
      // A taste of what was just turned on. The tap is what lets the phone make sound.
      unlockAudio();
      play('thock');
    }
  };

  const name = personaName(board, persona).trim();

  return (
    <Section title="This phone">
      <div>
        <p className="t-body" aria-live="polite">
          {name ? `This phone is ${possessive(name)}.` : 'Whose phone is this?'}
        </p>
        <div role="group" aria-label="Whose phone this is" className="mt-2 flex flex-wrap gap-2">
          {PERSONAS.map((p) => (
            <button key={p} type="button" className={CHIP} aria-pressed={persona === p} onClick={() => void choose(p)}>
              {personaName(board, p)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p id={soundLabel} className="t-body">
          Hall sounds
        </p>
        <div role="group" aria-labelledby={soundLabel} className="flex flex-none gap-2">
          <button type="button" className={CHIP} aria-pressed={sound} onClick={() => setSound(true)}>
            On
          </button>
          <button type="button" className={CHIP} aria-pressed={!sound} onClick={() => setSound(false)}>
            Off
          </button>
        </div>
      </div>
    </Section>
  );
}

export function StepSection() {
  const offline = useCard((s) => s.offline);
  const unsent = useCard((s) => s.unsent);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);

  const check = async () => {
    if (checking) return;
    setChecking(true);
    try {
      await useCard.getState().refresh();
      setChecked(true);
    } catch (error) {
      setChecked(false);
      notify.error(error);
    } finally {
      setChecking(false);
    }
  };

  const upToDate = !offline && unsent === 0;
  const status = stepStatus({ offline, unsent });

  return (
    <Section title="Sync">
      <div className="flex items-center justify-between gap-3">
        <p className="t-body min-w-0" role="status">
          {checking ? 'Checking.' : checked && upToDate ? `${status} Checked just now.` : status}
        </p>
        <button type="button" className="btn btn-plain -mr-1 flex-none" disabled={checking} onClick={() => void check()}>
          Check now
        </button>
      </div>
    </Section>
  );
}

export function PhotosSection({ board }: { board: Board }) {
  const photos = useCard((s) => s.photos);
  const used = storageUsed(photos, board.id);
  const fraction = storageFraction(used);
  return (
    <Section title="Photos">
      <p className="t-body">{storageLine(used)}</p>
      <div aria-hidden="true" className="h-[6px] bg-news-3">
        {/* Even one photo shows as a sliver of ink. */}
        <div className="h-full bg-hall" style={{ width: fraction > 0 ? `max(3px, ${(fraction * 100).toFixed(2)}%)` : 0 }} />
      </div>
    </Section>
  );
}

export function OpeningSection({ board }: { board: Board }) {
  return (
    <Section title="The opening">
      <Link to="/opening?replay=1" className="btn btn-outline">
        {board.opened_at ? 'Watch it again' : 'Watch it'}
      </Link>
    </Section>
  );
}
