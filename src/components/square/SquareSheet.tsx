// The sheet that opens over the card for one square. It has five faces:
//
//   blank       straight into writing an idea
//   idea        the idea, read; press and hold the ring once it has happened
//   daubed      the memory: the day, how it was, photos, a line from each of them
//   sealed      someone's surprise for this phone: their hint, and foil to scratch
//   free space  the middle square: the night the card was opened
//
// Which face shows is decided in SheetMode.ts; this file wires the faces together.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Confirm } from '@/components/Confirm';
import { Sheet } from '@/components/Sheet';
import { fx, type FxPoint } from '@/components/fx/fx';
import { Ball } from '@/components/ink/Ball';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { on } from '@/lib/bus';
import { callNumber } from '@/lib/callNumbers';
import { yearDigits } from '@/lib/cardCopy';
import { isBeingPrepared, isSealedByMe } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { skinFor } from '@/lib/skin';
import { buzz, play } from '@/lib/sound';
import { tonightOrToday } from '@/lib/tonight';
import { isBeingWritten, useBoard, useCard, useMyPersona, useSquare, useSquarePhotos } from '@/stores/card';
import { otherPersona, personaName, type Board, type Square, type SquarePatch } from '@/types';
import { HoldToDaub } from './HoldToDaub';
import { IdeaForm, type IdeaField } from './IdeaForm';
import { IdeaView } from './IdeaView';
import { CLEARED, hasMemories } from './IdeaWords';
import { SheetActions, type SheetAction } from './SheetActions';
import { SheetHeader } from './SheetHeader';
import { useKeyboardUp } from './SheetKeyboard';
import { SheetMemory } from './SheetMemory';
import { hasActions, sheetActions, sheetMode, sheetTitle } from './SheetMode';
import { useSquareSaver } from './SheetSaver';
import { SheetSealed } from './SheetSealed';
import './SheetToast.css';

export interface SquareSheetProps {
  /** The square to show, or null when closed. */
  squareId: string | null;
  onClose: () => void;
}

type View = 'form' | 'idea' | 'memory' | 'sealed' | 'free';

/** How long the ring keeps its ink on screen before the sheet turns to the memory. */
const LANDING_MS = 650;
/** How long the uncovered words stay where they were scratched before the sheet rearranges. */
const REVEAL_MS = 1000;

const SPOKEN: Record<View, string> = {
  form: 'Write the idea for this square. It saves as you type.',
  idea: 'An idea on the card. Press and hold the ring once you have done it.',
  memory: 'A date you did. Add the day, photos and a line each.',
  sealed: 'A surprise. Scratch the foil to find out what it is.',
  free: 'The free space in the middle of the card.',
};

function centerOf(el: Element | null): FxPoint | null {
  if (!el) return null;
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * The free space before its ink: the New Year's ball, waiting on its square. It stands for
 * the night the card is opened, so nobody can daub it while the card is still being made.
 */
function FreeSpace({ year, waits }: { year: number; waits: boolean }) {
  return (
    <div className="flex animate-fade-in flex-col items-center gap-7 pt-8">
      <div className="halftone flex h-[172px] w-[172px] items-center justify-center border-2 border-hall" aria-hidden="true">
        <Ball pink sway size={108}>
          {yearDigits(year)}
        </Ball>
      </div>
      {waits && <p className="t-teaser text-center">It gets its ink when the card is opened.</p>}
    </div>
  );
}

function OpenSquare({ square, board, open, onClose }: { square: Square; board: Board; open: boolean; onClose: () => void }) {
  const persona = useMyPersona(board.id);
  const reduced = useReducedMotion();
  const keyboardUp = useKeyboardUp();
  const saver = useSquareSaver(square.id);

  const mode = sheetMode(square, persona);
  const actions = sheetActions(square, board, persona);
  // A kept card's ideas can no longer be changed; its dates and memories still can.
  const kept = board.archived_at !== null;

  // A square that is blank, or was at some point of this visit, is being written rather
  // than edited. So is one whose form was still open when the app went away.
  const [fresh, setFresh] = useState(mode === 'blank' || isBeingWritten(square.id));
  if (mode === 'blank' && !fresh) setFresh(true);
  // Unless what is in it now came from the other phone, before a word was written here:
  // then there is an idea to show, and no blank form to write over it with.
  if (open && fresh && mode === 'idea' && !isBeingWritten(square.id)) setFresh(false);
  const [editing, setEditing] = useState(false);
  const [formFocus, setFormFocus] = useState<IdeaField | null>(mode === 'blank' && !kept ? 'title' : null);
  // The author has handed this phone over so the other person can scratch their surprise here.
  const [borrowed, setBorrowed] = useState(false);
  // A view kept on screen for a beat after the card has already moved on (ink landing, foil falling).
  const [held, setHeld] = useState<View | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  /** A question on top of the sheet, and the idea it is about. */
  const [asking, setAsking] = useState<{ what: 'clear' | 'lift'; title: string | null } | null>(null);
  // The other phone can answer it first: a date that was daubed meanwhile is not to be
  // cleared by a button that was put up for an idea.
  if (asking && (asking.title !== square.title || !actions[asking.what])) setAsking(null);
  const [ringKey, setRingKey] = useState(0);

  const header = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const holdTimer = useRef<number | null>(null);

  const natural: View =
    mode === 'free'
      ? 'free'
      : mode === 'daubed' || mode === 'free-daubed'
        ? 'memory'
        : mode === 'sealed'
          ? 'sealed'
          : kept
            ? 'idea'
            : mode === 'blank'
              ? 'form'
              : borrowed && isSealedByMe(square, persona)
                ? 'sealed'
                : fresh || editing
                  ? 'form'
                  : 'idea';
  const view = held ?? natural;

  // While a new idea is being written it stays on this phone. It goes to the card when
  // the sheet is closed, or when the square turns into something else (a daub).
  const writingNew = natural === 'form' && fresh;
  useEffect(() => {
    saver.keepHere(writingNew);
  }, [saver, writingNew]);

  /**
   * Keeps a view on screen while the card behind it changes. Said and done at once, or
   * the change would be drawn first and the view would flash away and back.
   */
  const holdView = (which: View, ms: number) => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    flushSync(() => setHeld(which));
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      setHeld(null);
    }, ms);
  };
  useEffect(
    () => () => {
      if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    },
    [],
  );

  // The shared sheet leaves focus on the card behind it. Put it on the heading (unless a
  // field already took it), so a keyboard or a screen reader starts inside the sheet.
  useEffect(() => {
    const scroller = header.current?.parentElement;
    if (!scroller || scroller.contains(document.activeElement)) return;
    header.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, []);

  // A new face starts at its top.
  useEffect(() => {
    header.current?.parentElement?.scrollTo({ top: 0 });
  }, [view]);

  // However the sheet was closed (the phone's back button and back swipe press nothing in
  // it): what was being written goes to the card, and whatever was open on top goes too.
  useEffect(() => {
    if (open) return;
    // The field with the cursor in it is left first. A label counts once its field is left,
    // and a finger's swipe or the back button closes the sheet without that.
    const field = document.activeElement;
    if (field instanceof HTMLElement && header.current?.parentElement?.contains(field)) field.blur();
    saver.finish();
    setActionsOpen(false);
    setAsking(null);
  }, [open, saver]);

  const authorName = personaName(board, square.author);
  const otherName = persona ? personaName(board, otherPersona(persona)) : '';
  const free = square.is_free;

  const title =
    view === 'sealed'
      ? sheetTitle('sealed', square, authorName)
      : view === 'form'
        ? fresh
          ? 'What goes here?'
          : 'Edit the idea'
        : kept && mode === 'blank'
          ? 'A blank square'
          : sheetTitle(mode, square, authorName);

  const patch = (change: SquarePatch) => {
    useCard
      .getState()
      .patchSquare(square.id, change)
      .catch((error: unknown) => notify.error(error));
  };
  const putUpNext = (squareId: string | null) => {
    useCard
      .getState()
      .setUpNext(board.id, squareId)
      .catch((error: unknown) => notify.error(error));
  };

  const daubIt = () => {
    // Words still on their way to the card go first, so the ink lands on a titled square.
    saver.flush();
    const squareId = square.id;
    // Daubing breaks the seal and takes the date off "up next". Taking the daub back has to
    // put both back.
    const asBefore = { reseal: isSealedByMe(square, persona), upNext: board.up_next_square_id === squareId, since: performance.now() };

    play('thock');
    buzz();
    const at = centerOf(ring.current);
    if (at) fx.burst(at);
    holdView(view, reduced ? 250 : LANDING_MS);

    useCard
      .getState()
      .daub(squareId)
      .catch((error: unknown) => {
        notify.error(error);
        // The ink did not take: a fresh ring, ready to be held again.
        setRingKey((key) => key + 1);
      });

    notify.undo('Daubed.', () => {
      useCard
        .getState()
        .liftDaub(squareId, asBefore)
        .catch((error: unknown) => notify.error(error));
    });
  };

  const revealed = (at: FxPoint | null) => {
    play('pop');
    if (at) fx.burst(at);
    holdView('sealed', REVEAL_MS);
    setBorrowed(false);
    useCard
      .getState()
      .unseal(square.id)
      .catch((error: unknown) => notify.error(error));
  };

  const pick = (action: SheetAction) => {
    setActionsOpen(false);
    switch (action) {
      case 'edit':
        setFormFocus('title');
        setEditing(true);
        break;
      case 'seal':
        // Sealing again after it was once opened needs the opening forgotten too.
        if (persona) patch({ is_surprise: true, revealed_at: null, author: persona });
        break;
      case 'unseal':
        patch({ is_surprise: false });
        break;
      case 'put-up-next':
        putUpNext(square.id);
        break;
      case 'take-off-up-next':
        putUpNext(null);
        break;
      case 'hand-over':
        setBorrowed(true);
        break;
      case 'clear':
      case 'lift':
        setAsking({ what: action, title: square.title });
        break;
    }
  };

  const clearSquare = async () => {
    setEditing(false);
    // The blank form that follows should not throw the keyboard up by itself.
    setFormFocus(null);
    try {
      await useCard.getState().patchSquare(square.id, CLEARED);
      if (board.up_next_square_id === square.id) await useCard.getState().setUpNext(board.id, null);
    } catch (error) {
      notify.error(error);
    }
  };

  const liftDaub = async () => {
    try {
      await useCard.getState().liftDaub(square.id);
    } catch (error) {
      notify.error(error);
    }
  };

  const closeActions = (next: boolean) => {
    setActionsOpen(next);
    // Closing a sheet leaves focus nowhere; hand it back to the button that opened it.
    if (!next) window.setTimeout(() => moreButton.current?.focus({ preventScroll: true }), 0);
  };

  let body: ReactNode;
  if (view === 'form') {
    body = (
      <IdeaForm
        board={board}
        square={square}
        persona={persona}
        saver={saver}
        fresh={fresh}
        focus={formFocus}
        onBack={fresh ? undefined : () => setEditing(false)}
      />
    );
  } else if (view === 'sealed') {
    body = <SheetSealed square={square} onRevealed={revealed} onKeepSealed={borrowed ? () => setBorrowed(false) : undefined} />;
  } else if (view === 'memory') {
    body = <SheetMemory board={board} square={square} saver={saver} line={free ? 'The night the card was opened.' : (square.teaser ?? '').trim()} />;
  } else if (view === 'free') {
    body = <FreeSpace year={board.year} waits={isBeingPrepared(board)} />;
  } else if (kept && mode === 'blank') {
    body = <p className="t-teaser mt-1 animate-fade-in">Kept as it was.</p>;
  } else {
    body = (
      <IdeaView
        board={board}
        square={square}
        persona={persona}
        onEdit={
          kept
            ? undefined
            : (field) => {
                setFormFocus(field);
                setEditing(true);
              }
        }
      />
    );
  }

  // The thumb zone: the ring, wherever there is something to daub. While the keyboard
  // is up it steps aside, because the sheet has half its height and someone is typing.
  // Nothing can have happened yet on a card that is still being prepared.
  const landing = held !== null && held !== 'sealed';
  const daubable = landing || (!isBeingPrepared(board) && (view === 'free' || ((view === 'idea' || view === 'form') && mode === 'idea')));
  const footer =
    daubable && (landing || !keyboardUp) ? (
      <div className="flex items-center gap-4">
        <div ref={ring} className="flex-none">
          <HoldToDaub key={ringKey} onDaub={daubIt} label={free ? (reduced ? 'Daub it' : 'Hold to daub') : 'We did this'} />
        </div>
        <div className="min-w-0">
          <p className="t-heading">{free ? (tonightOrToday() === 'tonight' ? 'Tonight counts.' : 'Today counts.') : 'Did it?'}</p>
          <p className="t-caption mt-1.5 italic">
            {reduced ? 'Press the ring to daub it.' : free ? 'Press and hold to daub it.' : 'Press and hold the ring until the ink takes.'}
          </p>
        </div>
      </div>
    ) : undefined;

  const showMore = held === null && view !== 'form' && !(view === 'sealed' && mode !== 'sealed') && hasActions(actions);
  // While a view is held its button is gone, but what is on the page stays where it is.
  const [hadMore, setHadMore] = useState(showMore);
  if (held === null && hadMore !== showMore) setHadMore(showMore);

  const photos = useSquarePhotos(square.id).length;
  const photosOnTheWay = useCard((s) => s.waitingPhotos.some((p) => p.squareId === square.id));
  const wasDaubed = hasMemories(square) || photos > 0 || photosOnTheWay;
  // The daub broke its seal, and lifting the daub does not close it again.
  const ownSurprise = square.is_surprise && persona !== null && square.author === persona;

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (next) return;
          saver.finish();
          onClose();
        }}
        title={title}
        hideTitle
        description={view === 'idea' && !daubable ? 'An idea on the card.' : SPOKEN[view]}
        tall
        className="square-sheet"
        footer={footer}
      >
        <SheetHeader
          ref={header}
          letter={callNumber(square.board_id, square.position).letter}
          title={title}
          onMore={showMore ? () => setActionsOpen(true) : undefined}
          moreRef={moreButton}
          keepPlace={held !== null && hadMore}
        />
        {body}
      </Sheet>

      <SheetActions open={actionsOpen} onOpenChange={closeActions} title={title} actions={actions} otherName={otherName} onPick={pick} />
      <Confirm
        open={asking?.what === 'clear'}
        onOpenChange={(next) => !next && setAsking(null)}
        title="Clear this square?"
        body={
          wasDaubed
            ? 'The idea goes, and so do the photos, lines and notes from when it was daubed. This cannot be taken back.'
            : 'The idea goes and the square is blank again. This cannot be taken back.'
        }
        confirmLabel="Clear it"
        danger
        onConfirm={clearSquare}
      />
      <Confirm
        open={asking?.what === 'lift'}
        onOpenChange={(next) => !next && setAsking(null)}
        title="Lift the daub?"
        body={`The ink comes off. Your photos and lines stay.${ownSurprise ? ` It was a surprise: ${otherName} can read it until you seal it again.` : ''}`}
        confirmLabel="Lift the daub"
        onConfirm={liftDaub}
      />
    </>
  );
}

/** One visit to a square. If the square is gone from the store, so is the sheet. */
function Visit({ squareId, open, onClose }: { squareId: string; open: boolean; onClose: () => void }) {
  const square = useSquare(squareId);
  const board = useBoard(square?.board_id);
  if (!square || !board) return null;
  return <OpenSquare square={square} board={board} open={open} onClose={onClose} />;
}

export function SquareSheet({ squareId, onClose }: SquareSheetProps) {
  // Only a hall-skin card's squares open here: last year's card has a sheet of its own.
  const openId = useCard((s) => {
    const square = squareId ? s.squares.find((sq) => sq.id === squareId) : undefined;
    const board = square ? s.boards.find((b) => b.id === square.board_id) : undefined;
    return square && board && skinFor(board) === 'hall' ? square.id : null;
  });

  // An idea that had to go to another square takes its sheet along as it is: somebody may
  // be typing in it.
  const moved = useRef<{ from: string; to: string } | null>(null);
  useEffect(
    () =>
      on('ideaMoved', (move) => {
        moved.current = move;
      }),
    [],
  );

  // The sheet slides away after its square id is gone, so the last square stays in it
  // until then. Every visit starts the sheet afresh (`visit` is its key).
  const [shown, setShown] = useState({ id: openId, open: openId !== null, visit: 0 });
  if (shown.open !== (openId !== null) || (openId !== null && openId !== shown.id)) {
    const along = shown.open && moved.current?.from === shown.id && moved.current.to === openId;
    setShown({ id: openId ?? shown.id, open: openId !== null, visit: openId !== null && !along ? shown.visit + 1 : shown.visit });
  }

  if (shown.id === null) return null;
  return <Visit key={shown.visit} squareId={shown.id} open={shown.open} onClose={onClose} />;
}
