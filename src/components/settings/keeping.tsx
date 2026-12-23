// The rarely-used half of the settings page: a copy to keep, a new code, starting the
// card over, and taking this phone off the card.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Confirm } from '@/components/Confirm';
import { isSealedFor, personaOn } from '@/lib/cards';
import { spokenCode } from '@/lib/links';
import { notify } from '@/lib/notify';
import { useCard } from '@/stores/card';
import type { Board } from '@/types';
import { photoFileNames, savedPhotosText } from './copy';
import { downloadEverything, downloadPhotos } from './download';
import { Section } from './Section';

export function KeepCopySection() {
  const photoCount = useCard((s) => s.photos.length);
  const [busy, setBusy] = useState<'everything' | 'photos' | null>(null);
  const [note, setNote] = useState('');
  const stop = useRef<AbortController | null>(null);

  // Photos stop saving when the page is left: files should not keep landing unasked.
  useEffect(() => () => stop.current?.abort(), []);

  const everything = async () => {
    if (busy) return;
    setBusy('everything');
    try {
      const name = await downloadEverything();
      setNote(`Saved ${name}.`);
    } catch (error) {
      notify.error(error, "Couldn't make the copy. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const photos = async () => {
    if (busy) return;
    const s = useCard.getState();
    const items = photoFileNames(s.photos, s.squares, (square) => isSealedFor(square, personaOn(s.members, s.userId, square.board_id)));
    if (items.length === 0) return;
    const controller = new AbortController();
    stop.current = controller;
    setBusy('photos');
    try {
      const result = await downloadPhotos(items, {
        signal: controller.signal,
        onProgress: (index) => setNote(`Saving photo ${index}.`),
      });
      if (!controller.signal.aborted) setNote(savedPhotosText(result.saved, result.failed));
    } catch (error) {
      setNote('');
      notify.error(error, "Couldn't fetch the photos. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Keep a copy">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void everything()}>
          Download everything
        </button>
        {photoCount > 0 && (
          <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void photos()}>
            Download the photos
          </button>
        )}
      </div>
      <div>
        <div role="status">{note && <p className="t-caption mb-1">{note}</p>}</div>
        <p className="t-caption text-ink-soft">
          Worth doing once a year.{photoCount > 1 ? ' Your phone may ask before it saves more than one file.' : ''}
        </p>
      </div>
    </Section>
  );
}

export function NewCodeSection({ board }: { board: Board }) {
  const [asking, setAsking] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  const make = async () => {
    try {
      setCode(await useCard.getState().regenerateCode(board.id));
    } catch (error) {
      notify.error(error, "Couldn't make a new code. Check your connection and try again.");
    }
  };

  return (
    <Section title="A new code">
      <p className="t-body">
        If the link got out, make a new code. The old link stops working on every year's card. Phones already on the card stay on it.
      </p>
      <button type="button" className="btn btn-outline" onClick={() => setAsking(true)}>
        Make a new code
      </button>
      {code && (
        <div className="border-2 border-hall px-3 py-2 animate-fade-in" role="status">
          <p className="t-caption text-ink-soft">The new code</p>
          <p className="t-heading tabular mt-1 select-all break-words">{spokenCode(code)}</p>
          {board.released_at !== null && (
            <Link to="/give" className="btn btn-plain -mb-1 mt-1">
              Open the invitation
            </Link>
          )}
        </div>
      )}
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Make a new code?"
        body="The old link and the old code stop working on every year's card. Phones already on the card stay on it."
        confirmLabel="Make a new code"
        typeToConfirm="NEW CODE"
        onConfirm={make}
      />
    </Section>
  );
}

export function StartOverSection({ board, hasEarlierCard }: { board: Board; hasEarlierCard: boolean }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const what = `Clears every idea, date, line and photo on the ${board.year} card.${hasEarlierCard ? " Last year's card is not touched." : ''}`;

  const clear = async () => {
    try {
      await useCard.getState().resetCard(board.id);
      notify.done(`The ${board.year} card is clear.`);
      navigate('/');
    } catch (error) {
      notify.error(error, "Couldn't clear the card. Check your connection and try again.");
    }
  };

  return (
    <Section title="Start this card over">
      <p className="t-body">{what}</p>
      <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
        Clear the {board.year} card
      </button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Clear the ${board.year} card?`}
        body={`${what} This cannot be taken back.`}
        confirmLabel="Clear the card"
        danger
        typeToConfirm="CLEAR"
        onConfirm={clear}
      />
    </Section>
  );
}

export function LeaveSection({ board }: { board: Board }) {
  const navigate = useNavigate();
  const unsent = useCard((s) => s.unsent);
  const [asking, setAsking] = useState(false);

  const leave = async () => {
    try {
      await useCard.getState().signOut();
      // So that joining again lands on the card, not back here.
      navigate('/', { replace: true });
    } catch (error) {
      notify.error(error, "Couldn't take this phone off the card. Try again.");
    }
  };

  // The code is the way back, so it is in front of them at the moment they need it.
  const body = [
    'It forgets the card. The card itself stays as it is.',
    `To join again you need the link or the code: ${spokenCode(board.couple_code)}.`,
    unsent > 0 ? 'Changes that have not been sent yet will not be kept.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Section title="Take this phone off the card">
      <p className="t-body">It forgets the card. You can join again with the link or the code.</p>
      <button type="button" className="btn btn-outline" onClick={() => setAsking(true)}>
        Take this phone off
      </button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Take this phone off the card?"
        body={body}
        confirmLabel="Take it off"
        onConfirm={leave}
      />
    </Section>
  );
}
