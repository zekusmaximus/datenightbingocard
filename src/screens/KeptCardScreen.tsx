// Last year's card, kept.
//
//   masthead  the way back to this year's card, and "Kept from 2026"
//   notice    only while nobody has started next year's card: the way to make it
//   the card  last year's sheet in last year's clothes, lying on the hall's table
//   foot      "More", while this is still the newest card on the phone
//
// It is the home screen until the next card exists, and /kept/<id> after that.
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Glyph } from '@/components/Glyph';
import { BingoGrid } from '@/components/card/BingoGrid';
import { MoreSheet } from '@/components/card/MoreSheet';
import { Ball } from '@/components/ink/Ball';
import { JoinForm } from '@/components/join/JoinForm';
import { KeptGrid } from '@/components/kept/KeptGrid';
import { KeptSquareSheet, opensOnKept } from '@/components/kept/KeptSquareSheet';
import { nextYearLine } from '@/components/kept/kept';
import '@/components/kept/kept.css';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { coupleNames, yearDigits } from '@/lib/cardCopy';
import { lineageOf, nextBoard } from '@/lib/cards';
import { now } from '@/lib/clock';
import { skinFor } from '@/lib/skin';
import { notify } from '@/lib/notify';
import { useActiveBoard, useBoard, useCard, useMyPersona, useSquares } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import type { Board, Square } from '@/types';

function Masthead({ board, newer }: { board: Board; newer: Board | null }) {
  // A kept card says so. A card that is not kept yet says which card it is only when
  // there is somewhere to go back to; at home its own printed title is the heading.
  const title = board.archived_at ? `Kept from ${board.year}` : newer ? `The ${board.year} card` : null;
  if (!newer && !title) return <div className="h-4 flex-none" />;
  return (
    <header className="flex h-14 flex-none items-center gap-1 px-2 text-white">
      {newer ? (
        <Link to="/" aria-label={`Back to the ${newer.year} card`} className="flex h-11 w-11 flex-none items-center justify-center">
          <Glyph name="back" />
        </Link>
      ) : (
        <span className="w-2 flex-none" />
      )}
      {title && <h1 className="t-heading min-w-0 flex-1 truncate">{title}</h1>}
    </header>
  );
}

/** Shown only while nobody has started the next card: the one new thing on last year's screen. */
function NextYearNotice({ year }: { year: number }) {
  const reduced = useReducedMotion();
  const line = nextYearLine(year, now());
  return (
    <section className="mx-3 mb-4 flex items-center gap-4 px-1 text-white" aria-label={`The ${year + 1} card`}>
      <Ball pink size={64} sway={!reduced}>
        {yearDigits(year + 1)}
      </Ball>
      <div className="min-w-0 flex-1">
        {line && <p className="t-title text-[clamp(1.75rem,8.4vw,2.25rem)]">{line}</p>}
        <Link to="/deal" className="btn btn-paper mt-2.5">
          Make the {year + 1} card
        </Link>
      </div>
    </section>
  );
}

/**
 * A card with nothing written on it, on a phone that expected last year's dates: most
 * likely a stray card (the 2026 app made a new one whenever a phone lost its sign-in).
 * Point at the real card before offering to build next year on top of this one.
 */
function BlankCardNotice({ year }: { year: number }) {
  return (
    <section className="mx-3 mb-4 px-1 text-white" aria-label="This card is blank">
      <h2 className="t-heading">This card is blank.</h2>
      <p className="t-body mt-1">If your dates are on another card, join that one.</p>
      <JoinForm className="mt-3" />
      <Link to="/deal" className="btn btn-plain -ml-1 mt-2 text-[1.0625rem]">
        Or make the {year + 1} card from this one
      </Link>
    </section>
  );
}

/**
 * This phone says it belongs to the person who started next year's card as a gift, but
 * the card is not on it: they started it in another browser, on another phone, or this
 * one forgot its sign-in. The other person's phones never see this.
 */
function BringItOver({ board }: { board: Board }) {
  const [working, setWorking] = useState(false);
  const bring = async () => {
    if (working) return;
    setWorking(true);
    try {
      await useCard.getState().claimPrepared(board.id);
    } catch (error) {
      notify.error(error);
      setWorking(false);
    }
  };
  return (
    <section className="mx-3 mb-4 px-1 text-white" aria-label={`The ${board.year + 1} card`}>
      <h2 className="t-heading">You started the {board.year + 1} card somewhere else.</h2>
      <p className="t-body mt-1">Another browser, another phone, or this one before it forgot. It can come here too.</p>
      <button type="button" className="btn btn-paper mt-3" onClick={() => void bring()} disabled={working}>
        {working ? 'Bringing it over' : 'Bring it to this phone'}
      </button>
    </section>
  );
}

function KeptCard({ board, atHome }: { board: Board; atHome: boolean }) {
  const navigate = useNavigate();
  const boards = useCard((s) => s.boards);
  const squares = useSquares(board.id);
  const newer = nextBoard(boards, board);
  const persona = useMyPersona(board.id);
  const skin = skinFor(board);
  const [params, setParams] = useSearchParams();
  const [moreOpen, setMoreOpen] = useState(false);

  // Home is always the newest card this phone can see. A phone that was last looking at
  // this card when the next one arrived would otherwise stay here, behind a back button
  // that leads to itself, and never be shown the new card.
  const overtaken = atHome && newer !== null;
  useEffect(() => {
    if (!overtaken) return;
    const chain = lineageOf(boards, board.id);
    const newest = chain[chain.length - 1];
    if (newest && newest.id !== board.id) usePrefs.getState().setActiveBoard(newest.id);
  }, [overtaken, boards, board.id]);

  const requested = params.get('sq');
  const openId = squares.some((s) => s.id === requested && opensOnKept(board, s)) ? requested : null;
  const openSquare = useCallback(
    (square: Square) => {
      const next = new URLSearchParams(params);
      next.set('sq', square.id);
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

  if (overtaken) return null;

  // Nobody has started the next card, as far as any phone can tell. Once someone has
  // (perhaps as a surprise this phone cannot see), this place stays empty and says nothing.
  const offerNextYear = !newer && board.next_started_at === null;
  const blank = squares.length > 0 && squares.every((s) => s.is_free || (s.status === 'empty' && (s.title ?? '').trim() === ''));
  // Started as a gift by the person this phone says it belongs to, and not here.
  const mineElsewhere = !newer && board.next_started_at !== null && persona !== null && (board.next_started_by ?? null) === persona;
  const mastheadTitle = Boolean(board.archived_at || newer);
  const CardTitle = mastheadTitle ? 'h2' : 'h1';

  return (
    <div className="on-blue flex min-h-dvh flex-col overflow-x-hidden">
      <div className="app-column flex min-h-dvh flex-col safe-top">
        <Masthead board={board} newer={newer} />
        {offerNextYear && (blank ? <BlankCardNotice year={board.year} /> : <NextYearNotice year={board.year} />)}
        {mineElsewhere && <BringItOver board={board} />}

        {skin === '2026' ? (
          <article className="skin-2026 kept-skin paper mx-3 rounded-lg px-3 pb-3 pt-4 shadow-[0_2px_0_rgba(21,18,63,0.25)] sm:-rotate-[0.6deg]">
            <header className="px-1 pb-2">
              <CardTitle className="font-display text-[clamp(1.625rem,8vw,2rem)] font-bold leading-[1.05] text-hall">{board.board_title}</CardTitle>
              <p className="mt-1 font-body text-[0.9375rem] leading-snug text-ink-soft">{coupleNames(board)}</p>
            </header>
            <KeptGrid board={board} squares={squares} onOpen={openSquare} />
          </article>
        ) : (
          // A hall card that has been kept needs no costume: it is already a hall sheet.
          <BingoGrid board={board} squares={squares} onOpen={openSquare} quiet />
        )}

        {!newer && (
          <div className="mt-auto flex flex-none justify-end px-[18px] pt-6" style={{ paddingBottom: 'calc(22px + var(--safe-bottom))' }}>
            <button type="button" className="btn btn-plain" onClick={() => setMoreOpen(true)}>
              More
            </button>
          </div>
        )}
      </div>

      <KeptSquareSheet board={board} squareId={openId} onClose={closeSquare} />
      {!newer && <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} board={board} />}
    </div>
  );
}

export default function KeptCardScreen() {
  const { boardId } = useParams();
  const active = useActiveBoard();
  const routed = useBoard(boardId);
  const board = boardId ? routed : active;
  // An id this phone does not have (a card it is not on, an old link): home knows what to show.
  if (!board) return boardId ? <Navigate to="/" replace /> : null;
  return <KeptCard key={board.id} board={board} atHome={!boardId} />;
}
