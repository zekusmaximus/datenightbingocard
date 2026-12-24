// Home: the card.
//
//   masthead   their names, and which card this is
//   B I N G O  the sheet: 25 squares
//   foot       what has been daubed, in ink, and one quiet remark
//   rack       the caller: what is up next, or "Call a date"
//   corner     last year's card peeking in, and "More"
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ClockStrip } from '@/components/ClockStrip';
import { CallerRack } from '@/components/caller/CallerRack';
import { BingoGrid } from '@/components/card/BingoGrid';
import { MoreSheet } from '@/components/card/MoreSheet';
import { useArrival } from '@/components/card/arrival';
import { NextEnvelopeLine } from '@/components/envelopes/NextEnvelopeLine';
import { MiniBlot } from '@/components/ink/Blot';
import { SquareSheet } from '@/components/square/SquareSheet';
import { cardProgress } from '@/lib/bingo';
import { on } from '@/lib/bus';
import { cardSerial, coupleNames, statusPhrase, tallyText } from '@/lib/cardCopy';
import { cardNumber, isBeingPrepared, previousBoard } from '@/lib/cards';
import { tonightOrToday } from '@/lib/tonight';
import { cn } from '@/lib/utils';
import { unfinishedIdea, useCard, useMyPersona, useSquares } from '@/stores/card';
import { otherPersona, personaName, type Board, type Persona, type Square } from '@/types';

function Masthead({ board }: { board: Board }) {
  const boards = useCard((s) => s.boards);
  return (
    <header className="flex items-end justify-between gap-3 px-4 pb-1.5 pt-3 text-white" data-carried="names">
      {/* Set tight and cut to one line: the box reaches down far enough for the tail of a y. */}
      <h1 className="t-names min-w-0 truncate">{coupleNames(board)}</h1>
      <p className="t-small-label flex-none opacity-90">{cardSerial(cardNumber(boards, board), board.year)}</p>
    </header>
  );
}

/**
 * The foot of the sheet. The ink is the count: one small blot per date that happened,
 * and a remark only when there is something to say. No number is printed, because a
 * number that sits unchanged for months turns into a reproach.
 */
function Foot({ squares }: { squares: Square[] }) {
  const progress = useMemo(() => cardProgress(squares), [squares]);
  const phrase = statusPhrase(progress);
  return (
    <div className="paper mx-3 flex min-h-[46px] items-center justify-between gap-3 border-t-2 border-hall px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1" role="img" aria-label={tallyText(progress.done)}>
        {Array.from({ length: progress.done }, (_, i) => (
          <MiniBlot key={i} seed={`tally-${i}`} className="h-[15px] w-[15px]" />
        ))}
        {/* An unmarked sheet says what this strip is for, rather than sitting empty. */}
        {progress.done === 0 && <span className="t-caption italic text-ink-soft">The first ink lands here.</span>}
      </div>
      {phrase && (
        <p className="t-caption max-w-[60%] flex-none text-right italic leading-tight" aria-live="polite">
          {phrase}
        </p>
      )}
    </div>
  );
}

/** While one person is still preparing the card as a gift. */
function PreparingNotice({ board }: { board: Board }) {
  const persona = useMyPersona(board.id);
  const recipient = persona ? personaName(board, otherPersona(persona)) : '';
  return (
    <div className="mx-3 mb-2 flex items-center justify-between gap-3 border-2 border-white px-3 py-2 text-white">
      <p className="t-caption min-w-0">
        Only this phone can see this card{recipient ? ` until you give it to ${recipient}` : ' until you hand it over'}.
      </p>
      {/* Not "Give it": that is the button on the page this opens. */}
      <Link to="/give" className="btn btn-paper btn-small flex-none">
        Get it ready
      </Link>
    </div>
  );
}

/**
 * The giver handed over their phone for the opening ("Play it on this phone"), and the
 * other person still has it. Until it is given back the app is theirs: what the giver
 * sealed stays sealed.
 */
function LentNotice({ board, holder }: { board: Board; holder: Persona }) {
  const owner = personaName(board, otherPersona(holder));
  return (
    <div className="mx-3 mb-2 flex items-center justify-between gap-3 border-2 border-white px-3 py-2 text-white">
      <p className="t-caption min-w-0">
        {personaName(board, holder)} is holding this phone, so {owner}’s surprises stay sealed.
      </p>
      <button type="button" className="btn btn-paper btn-small flex-none" onClick={() => useCard.getState().takePhoneBack()}>
        Give it back
      </button>
    </div>
  );
}

/** Last year's card, peeking in: a small copy of the sheet, tinted where a date happened. */
function LastYearCorner({ board }: { board: Board }) {
  const squares = useSquares(board.id);
  const happened = useMemo(() => new Set(squares.filter((s) => s.status === 'completed').map((s) => s.position)), [squares]);
  return (
    <Link
      to={`/kept/${board.id}`}
      aria-label={`Open the ${board.year} card`}
      className="skin-2026 absolute -bottom-[66px] left-[14px] block h-[150px] w-[170px] -rotate-[5deg] rounded-xl bg-[#FDF8F6] p-3 shadow-[0_2px_0_rgba(21,18,63,0.25)] transition-transform duration-200 ease-press active:-translate-y-1"
    >
      <span className="block font-display text-[15px] font-bold leading-tight text-[#8B2942]">{board.board_title}</span>
      <span className="mt-1.5 grid grid-cols-5 gap-[2px] overflow-hidden rounded bg-[#E6D9D2]" aria-hidden="true">
        {Array.from({ length: 25 }, (_, i) => (
          <span key={i} className={cn('block aspect-square', happened.has(i) ? 'bg-[#F4C6CD]' : 'bg-[#FBF4F0]')} />
        ))}
      </span>
    </Link>
  );
}

/**
 * Shown once, straight after the card is opened for the first time: the free space was
 * daubed a moment ago, so offer to put a photo of the evening on it.
 */
function FirstNightSlip({ onAdd, onDismiss }: { onAdd: () => void; onDismiss: () => void }) {
  return (
    // No entrance of its own: it comes in with the rest of the page (useArrival). On the
    // smallest phones the buttons go under the words, which would be a column of single ones.
    <div className="paper mx-3 mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-2 border-hall px-3 py-2" role="status">
      <p className="t-caption min-w-[7.5rem] flex-1">{tonightOrToday() === 'tonight' ? 'Tonight' : 'Today'} is your free space. Add a photo of it?</p>
      <div className="flex flex-none items-center gap-1">
        <button type="button" className="btn btn-printed btn-small" onClick={onAdd}>
          Add a photo
        </button>
        <button type="button" className="btn btn-plain btn-small" onClick={onDismiss}>
          Later
        </button>
      </div>
    </div>
  );
}

export default function CardScreen({ board }: { board: Board }) {
  const navigate = useNavigate();
  const squares = useSquares(board.id);
  const boards = useCard((s) => s.boards);
  const lastYear = previousBoard(boards, board);
  const guest = useCard((s) => s.guest);
  const [params, setParams] = useSearchParams();
  const [moreOpen, setMoreOpen] = useState(false);

  const openId = params.get('sq');
  const openSquare = useCallback(
    (id: string, without?: string) => {
      const next = new URLSearchParams(params);
      if (without) next.delete(without);
      next.set('sq', id);
      setParams(next);
    },
    [params, setParams],
  );
  const closeSquare = useCallback(() => {
    // Back out of the sheet's history entry when there is one, so the phone's back
    // button and the close button do the same thing.
    if (window.history.state?.idx > 0) navigate(-1);
    else {
      const next = new URLSearchParams(params);
      next.delete('sq');
      setParams(next, { replace: true });
    }
  }, [navigate, params, setParams]);
  const onOpenTile = useCallback((square: Square) => openSquare(square.id), [openSquare]);

  // An idea that was still being written when the app went away is not on the card yet.
  // Its form opens again where it was left, and the idea goes out when that is closed.
  const lookedBack = useRef(false);
  useEffect(() => {
    if (lookedBack.current) return;
    lookedBack.current = true;
    const unfinished = openId ? null : unfinishedIdea(board.id);
    if (unfinished) openSquare(unfinished);
  }, [board.id, openId, openSquare]);

  // The idea in the open sheet had to go to another square: the sheet goes along.
  useEffect(
    () =>
      on('ideaMoved', ({ from, to }) => {
        if (from !== openId) return;
        const next = new URLSearchParams(params);
        next.set('sq', to);
        setParams(next, { replace: true });
      }),
    [openId, params, setParams],
  );

  // "?first=1" is how the opening hands over to the card.
  const firstNight = params.get('first') === '1';
  const freeSquare = squares.find((s) => s.is_free) ?? null;
  const dismissFirstNight = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete('first');
    setParams(next, { replace: true });
  }, [params, setParams]);
  const addFirstPhoto = useCallback(() => {
    if (!freeSquare) return;
    // The offer is taken: this step of the history forgets it first, so that closing the
    // square, which goes back one step, does not make it again.
    dismissFirstNight();
    openSquare(freeSquare.id, 'first');
  }, [dismissFirstNight, freeSquare, openSquare]);

  const page = useRef<HTMLDivElement>(null);
  useArrival(page);

  return (
    <div className="on-blue flex min-h-dvh flex-col overflow-hidden">
      <ClockStrip />
      <div ref={page} className="app-column relative flex min-h-dvh flex-col safe-top">
        <Masthead board={board} />
        {isBeingPrepared(board) && <PreparingNotice board={board} />}
        {guest !== null && <LentNotice board={board} holder={guest} />}
        <BingoGrid board={board} squares={squares} onOpen={onOpenTile} />
        <Foot squares={squares} />
        {firstNight && freeSquare?.status === 'completed' && !openId && (
          <FirstNightSlip onAdd={addFirstPhoto} onDismiss={dismissFirstNight} />
        )}
        <NextEnvelopeLine board={board} squares={squares} />
        <CallerRack board={board} squares={squares} onOpenSquare={openSquare} />

        <div className="min-h-[96px] flex-1" />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[110px]" style={{ paddingBottom: 'var(--safe-bottom)' }}>
          <div className="pointer-events-auto">{lastYear && <LastYearCorner board={lastYear} />}</div>
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="btn btn-plain pointer-events-auto absolute right-[18px]"
            style={{ bottom: 'calc(22px + var(--safe-bottom))' }}
          >
            More
          </button>
        </div>
      </div>

      <SquareSheet squareId={openId} onClose={closeSquare} />
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} board={board} />
    </div>
  );
}
