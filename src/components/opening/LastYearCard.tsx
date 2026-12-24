// Last year's card, drawn small and in its own clothes, as one object the show can
// take apart and turn over.
//
//   whole     the card as they remember it
//   lifted    the dates that happened lift off; the rest of the card lets go and fades
//   away      nothing: the scenes are playing
//   returned  the card again, marks on the dates that happened
//   piled     the ideas that did not happen drift into a heap at the foot of the screen
//   back      turned over, and closer: where the ink came through, and the giver's line
//
// The sheet is printed with 25 blank squares. Every written square is a piece of
// paper lying on it: the ones that happened stay on the card (and turn with it), the
// others are loose and can leave it.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { BINGO_LETTERS, GRID_SIZE, SQUARE_COUNT, colOf, rowOf } from '@/lib/bingo';
import { coupleNames, yearDigits } from '@/lib/cardCopy';
import { longestWord } from '@/lib/longestWord';
import type { Skin } from '@/lib/skin';
import { cn } from '@/lib/utils';
import type { Board, Square } from '@/types';
import type { BackLine } from './beats';
import { mirrorPosition, pileSpot } from './geometry';
import { Mark } from './Mark';

export type CardStage = 'whole' | 'lifted' | 'away' | 'returned' | 'piled' | 'back';

/** Time between one date lifting off the card and the next. */
export const LIFT_STAGGER_MS = 110;

const GAP = 2;
const PILE_SCALE = 0.58;
const POSITIONS = Array.from({ length: SQUARE_COUNT }, (_, position) => position);
const CORNERS: Record<number, string> = { 0: 'tl', [GRID_SIZE - 1]: 'tr', [SQUARE_COUNT - GRID_SIZE]: 'bl', [SQUARE_COUNT - 1]: 'br' };

interface LastYearCardProps {
  board: Board;
  squares: readonly Square[];
  skin: Skin;
  /** Positions where a date happened, oldest date first. */
  kept: readonly number[];
  /** Positions of ideas that did not happen. */
  rest: readonly number[];
  stage: CardStage;
  back: BackLine;
  reduced: boolean;
  /** An element at the foot of the screen marking where the heap goes. */
  pileAnchor: RefObject<HTMLElement>;
}

interface Geometry {
  /** Width of the grid, in pixels. */
  size: number;
  cell: number;
  /** From the bottom edge of the grid down to the middle of the heap. */
  drop: number;
  /** How much larger the card can be once it is turned over and has the screen to itself. */
  grow: number;
  /** How far down it then sits, to be in the middle of that room. */
  shift: number;
}

/** The widest the turned card gets, on a tablet or a computer. */
const BACK_MAX_WIDTH = 420;

/**
 * On a short screen the card is drawn small, to leave room for the caption and the heap
 * under it. Neither is there any more when it turns over, and its back is what they have
 * come to read: so it comes closer, as far as the screen allows.
 */
function turnedRoom(card: HTMLElement): Pick<Geometry, 'grow' | 'shift'> {
  const area = card.parentElement;
  const box = card.getBoundingClientRect();
  if (!area || box.width === 0 || box.height === 0) return { grow: 1, shift: 0 };
  const outer = area.getBoundingClientRect();
  const style = getComputedStyle(area);
  const top = outer.top + parseFloat(style.paddingTop);
  const bottom = outer.bottom - parseFloat(style.paddingBottom);
  const grow = Math.max(1, Math.min(Math.min(outer.width * 0.92, BACK_MAX_WIDTH) / box.width, (bottom - top) / box.height));
  return { grow, shift: grow > 1 ? (top + bottom) / 2 - (box.top + box.height / 2) : 0 };
}

function isSealed(square: Square): boolean {
  return square.is_surprise && !square.revealed_at && square.status !== 'completed';
}

/** What is on a square: its title, the free space's year, or foil. Never a sealed title. */
function Face({ square, skin, year }: { square: Square; skin: Skin; year: number }) {
  const done = square.status === 'completed';
  if (isSealed(square)) {
    return (
      <span className="foil absolute inset-[5%] flex items-center justify-center">
        <span className="op-cell-title font-extrabold">Sealed</span>
      </span>
    );
  }
  if (square.is_free) {
    return (
      <>
        <span className="halftone absolute inset-0" />
        {done && <Mark skin={skin} seed={square.id} className="absolute inset-0" />}
        <span className={cn('t-numeral relative', done ? 'text-white' : 'text-hall')} style={{ fontSize: 'min(clamp(15px, 6.4vw, 25px), var(--op-w) * 0.075)' }}>
          {yearDigits(year)}
        </span>
      </>
    );
  }
  const title = (square.title ?? '').trim();
  return (
    <>
      {done && (
        <Mark
          skin={skin}
          seed={square.id}
          className={skin === '2026' ? 'absolute inset-[12%] h-[76%] w-[76%]' : 'absolute inset-0'}
          strength={skin === '2026' ? 0.3 : 1}
        />
      )}
      <span className="op-cell-title" style={{ '--longest-word': longestWord(title, skin === '2026' ? 'nunito' : 'hall') } as CSSProperties}>
        {title}
      </span>
    </>
  );
}

/** Type sizes for the line on the back, in pixels. The last few are for a phone held sideways. */
const LINE_SIZES = [26, 24, 22, 20, 18, 16.5, 15, 14, 13, 12, 11];
/** Line breaks they typed are kept down to this size; below it the line runs on instead. */
const KEEP_BREAKS_TO = 15;

/** The largest a line of this length should be, however much room there is. */
function largestFor(text: string): number {
  if (text.length > 200) return 18;
  return text.length > 90 ? 22 : 26;
}

/**
 * The words on the back of the card, set as large as the card has room for. The card's
 * size follows the screen's height, and a phone's browser bars take a fifth of that: a
 * line that fits in the Home Screen app can be too long for the same phone's browser.
 */
function BackText({ back }: { back: BackLine }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const text = ref.current;
    const face = text?.parentElement;
    if (!text || !face) return;
    let cancelled = false;
    const fit = () => {
      if (cancelled) return;
      const style = getComputedStyle(face);
      const room = face.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      if (room <= 0) return;
      const sizes = LINE_SIZES.filter((size) => size <= largestFor(back.text));
      const tries = [
        ...sizes.filter((size) => size >= KEEP_BREAKS_TO).map((size) => ({ size, runOn: false })),
        ...sizes.map((size) => ({ size, runOn: true })),
      ];
      for (const { size, runOn } of tries) {
        text.style.setProperty('--op-line-size', `${size}px`);
        text.toggleAttribute('data-run-on', runOn);
        // offsetHeight is the height before any turning of the card.
        if (text.offsetHeight <= room) return;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(face);
    void document.fonts?.ready.then(fit);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [back]);

  return (
    <div ref={ref} className="op-back-text">
      <p className="op-dedication">{back.signedBy ? `“${back.text}”` : back.text}</p>
      {back.signedBy && <p className="op-signature">{back.signedBy}</p>}
    </div>
  );
}

export function LastYearCard({ board, squares, skin, kept, rest, stage, back, reduced, pileAnchor }: LastYearCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);

  // The heap is placed from where the grid and the foot of the screen really are, so
  // it sits clear of the caption on a small phone and near the foot on a tall one.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const card = cardRef.current;
    if (!layer || !card) return;
    const measure = () => {
      const box = layer.getBoundingClientRect();
      const anchor = pileAnchor.current?.getBoundingClientRect();
      const next: Geometry = {
        size: box.width,
        cell: (box.width - GAP * (GRID_SIZE - 1)) / GRID_SIZE,
        drop: anchor ? anchor.top + anchor.height / 2 - box.bottom : box.width * 0.45,
        ...turnedRoom(card),
      };
      const same = (prev: Geometry) => prev.size === next.size && prev.drop === next.drop && prev.grow === next.grow && prev.shift === next.shift;
      setGeometry((prev) => (prev && same(prev) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [pileAnchor]);

  const byPosition = useMemo(() => new Map(squares.map((s) => [s.position, s])), [squares]);
  const keptOrder = useMemo(() => new Map(kept.map((position, i) => [position, i])), [kept]);
  // The bottom rows leave first, so the heap builds from underneath.
  const restOrder = useMemo(() => new Map([...rest].sort((a, b) => rowOf(b) - rowOf(a) || a - b).map((position, i) => [position, i])), [rest]);

  const sheetShown = stage !== 'lifted' && stage !== 'away';
  const lifted = stage === 'lifted';
  const turned = stage === 'back';
  const piled = stage === 'piled' || stage === 'back';

  const pileTransform = (position: number): string => {
    if (!geometry) return 'none';
    const { cell, size, drop } = geometry;
    const spot = pileSpot(position, board.id);
    const fromX = colOf(position) * (cell + GAP) + cell / 2;
    const fromY = rowOf(position) * (cell + GAP) + cell / 2;
    const x = size / 2 + spot.x * cell - fromX;
    const y = size + drop + spot.y * cell - fromY;
    return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${spot.rotate}deg) scale(${PILE_SCALE})`;
  };

  const looseCell = (position: number, where: 'card' | 'heap', shown: boolean, moving: boolean) => {
    const square = byPosition.get(position);
    if (!square || !restOrder.has(position)) return <span key={position} />;
    const style: CSSProperties = {
      opacity: shown ? 1 : 0,
      transform: where === 'heap' ? pileTransform(position) : 'none',
      transition: moving ? 'transform 720ms cubic-bezier(0.5, 0, 0.25, 1), opacity 350ms ease' : 'opacity 350ms ease',
      transitionDelay: moving && where === 'heap' ? `${(restOrder.get(position) ?? 0) * 16}ms, 0ms` : '0ms',
    };
    return (
      <div key={position} className="op-cell" data-loose={where === 'heap' ? '' : undefined} data-corner={CORNERS[position]} style={style}>
        <Face square={square} skin={skin} year={board.year} />
      </div>
    );
  };

  const onCard = stage === 'whole' || stage === 'returned';
  const closer = { '--op-back-grow': geometry?.grow ?? 1, '--op-back-shift': `${geometry?.shift ?? 0}px` } as CSSProperties;

  return (
    <div ref={cardRef} className="op-card" data-stage={stage} style={closer}>
      <div className={cn('op-flipper', turned && 'is-turned', reduced && 'is-still')}>
        <div className="op-face op-face-front">
          <div className="op-sheet" style={{ opacity: sheetShown ? 1 : 0 }}>
            <div className="op-sheet-head">
              <p className="op-sheet-title">{board.board_title}</p>
              <p className="op-sheet-names">{coupleNames(board)}</p>
            </div>
            <div className="op-letters">
              {BINGO_LETTERS.map((letter) => (
                <span key={letter} className="op-letter">
                  {letter}
                </span>
              ))}
            </div>
            <div className="op-grid op-grid-base">
              {POSITIONS.map((position) => {
                const square = byPosition.get(position);
                // A free space nobody daubed is printed on the sheet: it is not an idea that can leave.
                const printed = square && square.is_free && square.status !== 'completed';
                return (
                  <span key={position} className={cn('op-slot', printed && 'relative flex items-center justify-center')}>
                    {printed && <Face square={square} skin={skin} year={board.year} />}
                  </span>
                );
              })}
            </div>
          </div>

          {/* The dates that happened: on the card, and they turn over with it. */}
          <div className="op-grid op-grid-layer">
            {POSITIONS.map((position) => {
              const square = byPosition.get(position);
              const order = keptOrder.get(position);
              if (!square || order === undefined) return <span key={position} />;
              return (
                <div
                  key={position}
                  className="op-cell"
                  data-done=""
                  data-loose={lifted ? '' : undefined}
                  data-corner={CORNERS[position]}
                  style={{
                    opacity: stage === 'away' ? 0 : 1,
                    transform: lifted && !reduced ? 'translateY(-0.5rem) scale(1.12)' : 'none',
                    transitionDelay: lifted ? `${order * LIFT_STAGGER_MS}ms` : '0ms',
                    zIndex: lifted ? 2 : undefined,
                  }}
                >
                  <Face square={square} skin={skin} year={board.year} />
                </div>
              );
            })}
          </div>
        </div>

        <div className="op-face op-face-back op-back">
          {/* Where the ink soaked through, seen from behind: the same rows, the columns swapped over. */}
          <div className="op-grid op-grid-layer">
            {POSITIONS.map((position) => {
              const front = mirrorPosition(position);
              const square = byPosition.get(front);
              if (!square || !keptOrder.has(front)) return <span key={position} />;
              return (
                <span key={position} className="relative">
                  <Mark skin={skin} seed={square.id} mirrored strength={0.13} className="absolute inset-[12%] h-[76%] w-[76%]" />
                </span>
              );
            })}
          </div>
          <BackText back={back} />
        </div>
      </div>

      {/* The ideas that did not happen: loose, so they can leave the card for the heap. */}
      <div ref={layerRef} className="op-grid op-grid-layer">
        {reduced
          ? POSITIONS.map((position) => looseCell(position, 'card', onCard, false))
          : POSITIONS.map((position) => looseCell(position, piled ? 'heap' : 'card', onCard || stage === 'piled', true))}
      </div>
      {/* Less motion: nothing drifts. The squares fade from the card as the heap fades in. */}
      {reduced && (
        <div className="op-grid op-grid-layer">{POSITIONS.map((position) => looseCell(position, 'heap', stage === 'piled', false))}</div>
      )}
    </div>
  );
}
