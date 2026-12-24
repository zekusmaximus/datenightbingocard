// The keepers: the dates that happened, as a book of stubs.
//
//   year chips   only when there is more than one card; each year wears its own clothes
//   given        for a gifted card: who gave it, when it was opened, the dedication
//   stubs        one per kept date, oldest first; a tap opens that square
//   the book     "Download the memory book" (the PDF code is fetched only then)
//
// Nothing here counts, and nothing mentions a date that did not happen.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Page } from '@/components/Page';
import { Ball } from '@/components/ink/Ball';
import { KeeperStub } from '@/components/keepers/KeeperStub';
import { cardLink, giftWords, keeperLink, keepersOf } from '@/components/keepers/keepers';
import '@/components/kept/kept.css';
import { makeBook, type MadeBook } from '@/components/pdf/downloadMemoryBook';
import { yearDigits } from '@/lib/cardCopy';
import { lineageOf } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { saveFiles } from '@/lib/saveFile';
import { skinFor } from '@/lib/skin';
import { useActiveBoard, useCard, useMyPersona } from '@/stores/card';
import type { Board } from '@/types';

function Keepers({ board, years, activeId, onYear }: { board: Board; years: Board[]; activeId: string; onYear: (id: string) => void }) {
  const squares = useCard((s) => s.squares);
  const photos = useCard((s) => s.photos);
  const persona = useMyPersona(board.id);
  const keepers = useMemo(() => keepersOf(board, squares, photos, persona), [board, squares, photos, persona]);
  const gift = giftWords(board);
  const skin = skinFor(board);

  const [making, setMaking] = useState(false);
  // A book that is made but not saved yet: an iPhone's Home Screen app wants a fresh tap to save.
  const [ready, setReady] = useState<MadeBook | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const onBook = async () => {
    if (making) return;
    setMaking(true);
    try {
      const book = ready ?? (await makeBook(board, squares, photos, persona, useCard.getState().photoUrls));
      if (!here.current) return;
      if (!ready && book.missing > 0) {
        const which = book.missing === 1 ? "One photo couldn’t be fetched and is" : `${book.missing} photos couldn’t be fetched and are`;
        notify.info(`${which} not in this book. Check your connection and make it again.`);
      }
      const result = await saveFiles([book.file]);
      if (here.current) setReady(result === 'tap-again' ? book : null);
    } catch (error) {
      notify.error(error, "Couldn’t make the book. Try again.");
    } finally {
      if (here.current) setMaking(false);
    }
  };

  return (
    <Page title="The keepers" className={skin === '2026' ? 'skin-2026 kept-skin rounded-lg' : undefined}>
      {years.length > 1 && (
        <div role="group" aria-label="Which year" className="mb-5 flex flex-wrap gap-2">
          {years.map((year) => (
            <button key={year.id} type="button" className="chip" aria-pressed={year.id === board.id} onClick={() => onYear(year.id)}>
              {year.year}
            </button>
          ))}
        </div>
      )}

      <h2 className="t-heading [overflow-wrap:anywhere]">{board.board_title}</h2>

      {gift && (
        <div className="mt-2">
          <p className="t-caption text-ink-soft">
            {gift.given}
            {gift.opened && ` ${gift.opened}`}
          </p>
          {gift.dedication && (
            <p className="t-teaser mt-2 [overflow-wrap:anywhere]">
              {'\u201C'}
              {gift.dedication}
              {'\u201D'}
            </p>
          )}
        </div>
      )}

      {keepers.length === 0 ? (
        <div className="flex flex-col items-center px-2 pb-6 pt-12 text-center">
          {skin === 'hall' && (
            <Ball size={64} className="mb-5">
              {yearDigits(board.year)}
            </Ball>
          )}
          <p className="t-heading">No keepers yet.</p>
          <p className="t-body mt-2 text-ink-soft">Daub a date and it lands here.</p>
          <Link to={cardLink(board, activeId)} className="btn btn-printed mt-6">
            Back to the card
          </Link>
        </div>
      ) : (
        <>
          <ol className="mt-5 flex flex-col gap-5">
            {keepers.map((keeper) => (
              <li key={keeper.id}>
                <KeeperStub boardId={board.id} skin={skin} keeper={keeper} to={keeperLink(board, activeId, keeper.id)} />
              </li>
            ))}
          </ol>

          <hr className="rule mb-5 mt-7" />
          <button type="button" className="btn btn-outline btn-block px-3" onClick={onBook} disabled={making} aria-busy={making || undefined}>
            {making ? 'Making the book' : ready ? 'Save the memory book' : 'Download the memory book'}
          </button>
          <p className="visually-hidden" role="status">
            {making ? 'Making the book' : ready ? 'The book is ready. Save the memory book.' : ''}
          </p>
        </>
      )}
    </Page>
  );
}

export default function KeepersScreen() {
  const [params, setParams] = useSearchParams();
  const active = useActiveBoard();
  const boards = useCard((s) => s.boards);
  const years = useMemo(() => (active ? lineageOf(boards, active.id) : []), [boards, active]);
  if (!active) return <Navigate to="/" replace />;

  // Any card of theirs can be asked for; anything else falls back to the card on screen.
  const board = years.find((b) => b.id === params.get('card')) ?? active;

  const onYear = (id: string) => {
    const next = new URLSearchParams(params);
    if (id === active.id) next.delete('card');
    else next.set('card', id);
    setParams(next, { replace: true });
  };

  return <Keepers key={board.id} board={board} years={years} activeId={active.id} onYear={onYear} />;
}
