// TEMPORARY dev harness for package B2 (photos and scratching). Deleted before hand-in.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { Sheet } from '@/components/Sheet';
import { InkDefs } from '@/components/ink/Blot';
import { Toaster } from '@/components/ui/sonner';
import { previousBoard } from '@/lib/cards';
import { useActiveBoard, useCard, useSquares } from '@/stores/card';
import { PhotoStrip } from './PhotoStrip';
import { ScratchPanel } from './ScratchPanel';

const params = new URLSearchParams(window.location.search);
const view = params.get('view') ?? 'strip';
const position = Number(params.get('p') ?? '13');
const which = params.get('board') ?? 'active';
const canAdd = params.get('add') !== '0';
const canRemove = params.get('remove') !== '0';
const unmountOnReveal = params.get('unmount') === '1';
const inSheet = params.get('sheet') !== '0';
const skin = params.get('skin');

declare global {
  interface Window {
    __b2: { revealed: number; ready: boolean };
  }
}
window.__b2 = { revealed: 0, ready: false };

function Harness() {
  const phase = useCard((s) => s.phase);
  const boards = useCard((s) => s.boards);
  const active = useActiveBoard();
  const board = which === '2026' ? previousBoard(boards, active) : active;
  const squares = useSquares(board?.id);
  const square = squares.find((s) => s.position === position) ?? null;
  const [revealed, setRevealed] = useState(0);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    void useCard.getState().start();
  }, []);
  useEffect(() => {
    window.__b2.ready = phase === 'ready' && Boolean(square);
  }, [phase, square]);

  if (phase !== 'ready' || !board || !square) {
    return <p className="p-6 text-white">phase: {phase}; board: {board?.year ?? 'none'}; square: {square ? 'yes' : 'no'}</p>;
  }

  const body =
    view === 'scratch' ? (
      <div>
        <p className="t-teaser">Scratch it when you're both ready to find out.</p>
        <div className="mt-4">
          {unmountOnReveal && revealed > 0 ? (
            <p className="t-body" data-testid="after">The panel was taken down after the reveal.</p>
          ) : (
            <ScratchPanel
              onRevealed={() => {
                window.__b2.revealed += 1;
                setRevealed((n) => n + 1);
              }}
            >
              <span className="t-title">{params.get('title') ?? 'Hot air balloon at dawn'}</span>
              <span className="t-teaser">{params.get('teaser') ?? 'Bring a jumper. No heels.'}</span>
            </ScratchPanel>
          )}
        </div>
        <p className="t-caption mt-3" data-testid="count">
          onRevealed calls: {revealed}
        </p>
        <p className="t-body mt-6">Filler under the panel, to see that nothing scrolls while scratching.</p>
        <p className="t-body mt-6">More filler. More filler. More filler. More filler. More filler. More filler.</p>
        <p className="t-body mt-6">More filler. More filler. More filler. More filler. More filler. More filler.</p>
        <p className="t-body mt-6">More filler. More filler. More filler. More filler. More filler. More filler.</p>
        <p className="t-body mt-6">More filler. More filler. More filler. More filler. More filler. More filler.</p>
      </div>
    ) : (
      <div>
        <p className="t-teaser">{square.teaser ?? 'A date that happened.'}</p>
        <hr className="rule my-4" />
        <PhotoStrip squareId={square.id} canAdd={canAdd} canRemove={canRemove} />
        <p className="t-body mt-5 border-l-[3px] border-pink pl-3">We got told off for laughing in the quiet room. Worth it.</p>
      </div>
    );

  if (!inSheet) {
    return (
      <div className="on-blue min-h-dvh p-3">
        <main className={`paper px-5 py-5 ${skin === '2026' ? 'skin-2026 !bg-[#FDF8F6]' : ''}`}>
          <h1 className={skin === '2026' ? 'font-display text-3xl font-bold text-primary' : 't-title'}>{square.title}</h1>
          <div className="mt-3">{body}</div>
        </main>
      </div>
    );
  }

  return (
    <div className="on-blue min-h-dvh p-4">
      <p className="t-names text-white">{board.person_a} &amp; {board.person_b}</p>
      <button type="button" className="btn btn-paper mt-4" onClick={() => setOpen(true)}>
        Open the sheet
      </button>
      <Sheet open={open} onOpenChange={setOpen} title={view === 'scratch' ? 'Sealed by Jeff' : (square.title ?? 'Square')} className={skin === '2026' ? 'skin-2026' : undefined}>
        {body}
      </Sheet>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <>
    <InkDefs />
    <Harness />
    <Toaster />
  </>,
);
