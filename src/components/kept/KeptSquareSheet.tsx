// One square of a kept card, opened.
//
//   a date that happened   its memories, which can always be added to
//   an idea, still good    the idea whole, "We did this one" and "Bring it to {year}"
//   writing                a short form, only while the card is not kept yet
//   sealed for this phone  who sealed it and its hint, never its words
//
// It wears the card's own skin: last year's cream and burgundy for a 2026 card.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Confirm } from '@/components/Confirm';
import { Sheet } from '@/components/Sheet';
import { on } from '@/lib/bus';
import { isSealedFor, nextBoard } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { skinFor } from '@/lib/skin';
import { buzz, play } from '@/lib/sound';
import { useCard, useMyPersona, useSquare } from '@/stores/card';
import { personaName, type Board, type Square } from '@/types';
import { KeptIdea, KeptIdeaActions } from './KeptIdea';
import { KeptIdeaForm } from './KeptIdeaForm';
import { KeptMemory } from './KeptMemory';
import { WhenSheet } from './WhenSheet';
import './kept.css';

interface KeptSquareSheetProps {
  board: Board;
  /** The square to show, or null when the sheet is closed. */
  squareId: string | null;
  onClose: () => void;
}

function isBlank(square: Square): boolean {
  return square.status !== 'completed' && !square.is_free && (square.title ?? '').trim() === '';
}

/** Whether a square of this card has anything to open: bare paper on a kept card does not. */
export function opensOnKept(board: Board, square: Square): boolean {
  return !(isBlank(square) && board.archived_at !== null);
}

export function KeptSquareSheet({ board, squareId, onClose }: KeptSquareSheetProps) {
  const boards = useCard((s) => s.boards);
  const persona = useMyPersona(board.id);
  const newer = nextBoard(boards, board);
  const kept = board.archived_at !== null;
  const paper = skinFor(board) === '2026' ? 'skin-2026 kept-skin rounded-t-lg' : undefined;

  // An idea that had to go to another square takes the sheet along as it is: somebody may be
  // typing in it.
  const moved = useRef<{ from: string; to: string } | null>(null);
  useEffect(
    () =>
      on('ideaMoved', (move) => {
        moved.current = move;
      }),
    [],
  );

  // The last square stays on the paper while the sheet slides away, and every opening
  // starts from the read view (or straight into writing, on a blank square). `visit` counts
  // the openings.
  const [requested, setRequested] = useState<string | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [visit, setVisit] = useState(0);
  const [writing, setWriting] = useState<'new' | 'edit' | null>(null);
  const [whenOpen, setWhenOpen] = useState(false);
  const [liftOpen, setLiftOpen] = useState(false);
  if (squareId !== requested) {
    const along = squareId !== null && requested !== null && moved.current?.from === requested && moved.current.to === squareId;
    setRequested(squareId);
    if (squareId) setShownId(squareId);
    if (!along) {
      setWhenOpen(false);
      setLiftOpen(false);
    }
    if (squareId && !along) {
      const next = useCard.getState().squares.find((s) => s.id === squareId);
      setVisit(visit + 1);
      setWriting(next && isBlank(next) && !kept ? 'new' : null);
    }
  }

  const found = useSquare(shownId);
  const square = found && found.board_id === board.id ? found : null;
  const open = squareId !== null && square !== null && square.id === squareId && opensOnKept(board, square);

  const did = (day: string) => {
    if (!square) return;
    const id = square.id;
    const since = performance.now();
    const { daub, liftDaub } = useCard.getState();
    daub(id, day).catch((error: unknown) => notify.error(error));
    play('thock');
    buzz();
    setWhenOpen(false);
    // A slip of the thumb can be taken back for a few seconds.
    notify.undo('Daubed.', () => {
      liftDaub(id, { since }).catch((error: unknown) => notify.error(error));
    });
  };

  const lift = () => {
    if (!square) return;
    useCard
      .getState()
      .liftDaub(square.id)
      .catch((error: unknown) => notify.error(error));
  };
  const liftBody =
    skinFor(board) === '2026' ? 'The heart comes off. Your photos, lines and notes stay.' : 'The ink comes off. Your photos and lines stay.';

  const doneWriting = () => {
    setWriting(null);
    // Nothing was written after all: there is no idea to go back to.
    if (square && isBlank(square)) onClose();
  };

  let title = '';
  let description = '';
  let body: ReactNode = null;
  let footer: ReactNode;

  if (square) {
    const name = (square.title ?? '').trim();
    if (square.status !== 'completed' && isSealedFor(square, persona)) {
      const author = personaName(board, square.author);
      const hint = (square.teaser ?? '').trim();
      title = author ? `Sealed by ${author}` : 'Sealed';
      description = 'A sealed square. Its words stay hidden on this phone.';
      body = <p className="t-teaser">{hint || 'No hint. Brave.'}</p>;
    } else if (square.status === 'completed') {
      title = name || (square.is_free ? 'Free space' : 'A date');
      description = `What you kept from this date on the ${board.year} card.`;
      body = <KeptMemory key={visit} board={board} square={square} onLift={() => setLiftOpen(true)} />;
    } else if (!kept && (writing !== null || isBlank(square))) {
      title = writing === 'edit' ? 'Edit the idea' : 'What goes here?';
      description = `Write an idea on the ${board.year} card. It saves as you type.`;
      body = <KeptIdeaForm key={visit} square={square} persona={persona} autoFocus={writing !== 'edit'} />;
      footer = (
        <button type="button" className="btn btn-printed btn-block" onClick={doneWriting}>
          Done
        </button>
      );
    } else {
      title = name;
      description = `An idea from the ${board.year} card.`;
      body = <KeptIdea key={visit} square={square} onEdit={kept ? undefined : () => setWriting('edit')} />;
      footer = <KeptIdeaActions key={visit} square={square} newer={newer} onDid={() => setWhenOpen(true)} />;
    }
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={title || 'A square'}
        description={description || undefined}
        className={paper}
        footer={footer}
      >
        {body}
      </Sheet>

      <WhenSheet
        open={open && whenOpen}
        onOpenChange={setWhenOpen}
        year={board.year}
        idea={(square?.title ?? '').trim()}
        className={paper}
        onConfirm={did}
      />

      <Confirm
        open={open && liftOpen}
        onOpenChange={setLiftOpen}
        title="Lift the daub?"
        body={liftBody}
        confirmLabel="Lift the daub"
        className={paper}
        onConfirm={lift}
      />
    </>
  );
}
