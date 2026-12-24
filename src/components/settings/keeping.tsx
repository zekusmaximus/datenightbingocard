// The rarely-used half of the settings page: a copy to keep, a new code, starting the
// card over, and taking this phone off the card.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Confirm } from '@/components/Confirm';
import { dropDrafts, useAnyDraft } from '@/components/give/drafts';
import { cardToJoin, isSealedFor } from '@/lib/cards';
import { isIos } from '@/lib/device';
import { spokenCode } from '@/lib/links';
import { notify } from '@/lib/notify';
import { saveFiles } from '@/lib/saveFile';
import { skinFor } from '@/lib/skin';
import { personaNow, useCard } from '@/stores/card';
import type { Board } from '@/types';
import { photoFileNames, savedPhotosText } from './copy';
import { everythingFile, photoFiles } from './download';
import { Section } from './Section';

/** A copy that has been fetched but not handed over: the phone wants a fresh tap for that. */
interface Waiting {
  what: 'everything' | 'photos';
  files: File[];
  /** What to say once it has been saved. */
  said: string;
}

/** Share sheets choke on very long lists, so photos are handed over a handful at a time. */
const PHOTOS_AT_ONCE = 25;

export function KeepCopySection() {
  const photoCount = useCard((s) => s.photos.length);
  // Nothing was ever sealed on the 2026 card, so there it would only raise questions.
  const holdsSealed = useCard((s) => s.boards.some((b) => skinFor(b) === 'hall'));
  const [busy, setBusy] = useState<'everything' | 'photos' | null>(null);
  const [note, setNote] = useState('');
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const stop = useRef<AbortController | null>(null);

  // Fetching stops when the page is left: files should not keep landing unasked.
  useEffect(() => () => stop.current?.abort(), []);

  /** Hands files over, keeping whatever the phone will only take from another tap. */
  const hand = async ({ what, files, said }: Waiting) => {
    const batch = files.slice(0, isIos() ? PHOTOS_AT_ONCE : files.length);
    const rest = files.slice(batch.length);
    const result = await saveFiles(batch);
    if (result === 'tap-again') {
      setWaiting({ what, files, said });
      setNote(what === 'photos' ? 'The photos are ready. Tap again to save them.' : 'The copy is ready. Tap again to save it.');
    } else if (result === 'canceled') {
      setWaiting({ what, files, said });
      setNote('');
    } else if (rest.length > 0) {
      setWaiting({ what, files: rest, said });
      setNote('Those are saved. Tap again for the next ones.');
    } else {
      setWaiting(null);
      setNote(said);
    }
  };

  const run = async (what: 'everything' | 'photos', make: () => Promise<Waiting | null>, failed: string) => {
    if (busy) return;
    setBusy(what);
    try {
      const made = waiting?.what === what ? waiting : await make();
      if (made) await hand(made);
    } catch (error) {
      setNote('');
      notify.error(error, failed);
    } finally {
      setBusy(null);
    }
  };

  const everything = () =>
    run(
      'everything',
      async () => {
        const file = await everythingFile();
        return { what: 'everything', files: [file], said: `Saved ${file.name}.` };
      },
      "Couldn’t make the copy. Check your connection and try again.",
    );

  const photos = () =>
    run(
      'photos',
      async () => {
        const s = useCard.getState();
        const items = photoFileNames(s.photos, s.squares, (square) => isSealedFor(square, personaNow(s, square.board_id)));
        if (items.length === 0) return null;
        const controller = new AbortController();
        stop.current = controller;
        const { files, failed } = await photoFiles(items, {
          signal: controller.signal,
          onProgress: (index) => setNote(`Fetching photo ${index}.`),
        });
        if (controller.signal.aborted) return null;
        const said = savedPhotosText(files.length, failed);
        if (files.length === 0) {
          setNote(said);
          return null;
        }
        return { what: 'photos', files, said };
      },
      "Couldn’t fetch the photos. Check your connection and try again.",
    );

  return (
    <Section title="Keep a copy">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-4">
        <div>
          <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void everything()}>
            {waiting?.what === 'everything' ? 'Save the copy' : 'Download everything'}
          </button>
          {holdsSealed && <p className="t-caption mt-2 text-ink-soft">The file also holds what is still sealed.</p>}
        </div>
        {photoCount > 0 && (
          <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => void photos()}>
            {waiting?.what === 'photos' ? 'Save the photos' : 'Download the photos'}
          </button>
        )}
      </div>
      <div>
        <div role="status">{note && <p className="t-caption mb-1">{note}</p>}</div>
        <p className="t-caption text-ink-soft">
          Worth doing once a year.{photoCount > 1 && !isIos() ? ' Your browser may ask before it saves more than one file.' : ''}
        </p>
      </div>
    </Section>
  );
}

export function NewCodeSection({ board }: { board: Board }) {
  const boards = useCard((s) => s.boards);
  const [asking, setAsking] = useState(false);
  const [made, setMade] = useState(false);
  const toJoin = cardToJoin(boards, board);

  const make = async () => {
    try {
      await useCard.getState().regenerateCode(board.id);
      setMade(true);
    } catch (error) {
      notify.error(error, "Couldn’t make a new code. Check your connection and try again.");
    }
  };

  return (
    <Section title="A new code">
      <p className="t-body">
        If the link got out, make a new code. The old link stops working on every year’s card. Phones already on the card stay on it.
      </p>
      <button type="button" className="btn btn-outline" onClick={() => setAsking(true)}>
        Make a new code
      </button>
      {made && toJoin && (
        <div className="border-2 border-hall px-3 py-2 animate-fade-in" role="status">
          <p className="t-caption text-ink-soft">{toJoin.id === board.id ? 'The new code' : `The new code for the ${toJoin.year} card`}</p>
          <p className="t-heading tabular mt-1 select-all break-words">{spokenCode(toJoin.couple_code)}</p>
          <Link to={`/give?card=${toJoin.id}`} className="btn btn-plain -mb-1 mt-1">
            Open the invitation
          </Link>
        </div>
      )}
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Make a new code?"
        body="The old link and the old code stop working on every year’s card. Phones already on the card stay on it."
        confirmLabel="Make it"
        typeToConfirm="NEW CODE"
        onConfirm={make}
      />
    </Section>
  );
}

export function StartOverSection({ board, hasEarlierCard }: { board: Board; hasEarlierCard: boolean }) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const what = `Clears every idea, date, line and photo on the ${board.year} card.${hasEarlierCard ? " Last year’s card is not touched." : ''}`;

  const clear = async () => {
    try {
      await useCard.getState().resetCard(board.id);
      dropDrafts(board.id);
      notify.done(`The ${board.year} card is clear.`);
      navigate('/');
    } catch (error) {
      notify.error(error, "Couldn’t clear the card. Check your connection and try again.");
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
  const unsent = useCard((s) => s.unsent > 0);
  const boards = useCard((s) => s.boards);
  const draft = useAnyDraft();
  const [asking, setAsking] = useState(false);
  const toJoin = cardToJoin(boards, board) ?? board;

  const leave = async () => {
    try {
      await useCard.getState().signOut();
      // So that joining again lands on the card, not back here.
      navigate('/', { replace: true });
    } catch (error) {
      notify.error(error, "Couldn’t take this phone off the card. Try again.");
    }
  };

  // The code is the way back, so it is in front of them at the moment they need it. A card
  // still being prepared comes along with the one before it (see BringItOver).
  const body = [
    'It forgets the card. The card itself stays as it is.',
    `To join again you need the link or the code: ${spokenCode(toJoin.couple_code)}.`,
    toJoin.id === board.id ? '' : `After joining, it offers to bring back the ${board.year} card too.`,
    unsent || draft ? 'Changes that have not been sent yet will not be kept.' : '',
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
