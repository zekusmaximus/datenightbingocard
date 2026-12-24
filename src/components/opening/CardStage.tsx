// The new card, as the show presents it: the real sheet (the same BingoGrid the card
// screen uses, in the same place under the same masthead), with a layer of the show's
// own on top of it:
//
//   - every square starts unprinted (covered in the frame's blue) and prints in a wave;
//   - a square sealed as a surprise stays under foil whoever's phone this is, because
//     the show is watched by the person the surprise is for;
//   - the middle square is the show's to draw: the ball rests there, then the first blot.
//
// The sheet underneath cannot be touched or tabbed into while the show runs.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BingoGrid } from '@/components/card/BingoGrid';
import { Foil } from '@/components/ink/Foil';
import { SQUARE_COUNT } from '@/lib/bingo';
import { cardSerial, coupleNames } from '@/lib/cardCopy';
import { cardNumber, isSealedFor } from '@/lib/cards';
import { cn } from '@/lib/utils';
import { useCard, useMyPersona } from '@/stores/card';
import { personaName, type Board, type Square } from '@/types';
import { cardAsGiven } from './beats';
import { CENTRE, printRanks } from './geometry';

export interface Centre {
  /** Middle of the middle square, in viewport pixels. */
  x: number;
  y: number;
  /** The square's width. */
  size: number;
}

export type PrintState = 'blank' | 'printing' | 'printed';

/** After the flood starts to draw back, before the first square prints. */
const WAVE_START_MS = 90;
const WAVE_STEP_MS = 12;
const SQUARE_FADE_MS = 240;
/** When the last square has finished printing. */
export const PRINT_MS = WAVE_START_MS + SQUARE_COUNT * WAVE_STEP_MS + SQUARE_FADE_MS;

const POSITIONS = Array.from({ length: SQUARE_COUNT }, (_, position) => position);
const RANKS = printRanks();
const noop = () => undefined;

interface CardStageProps {
  board: Board;
  squares: readonly Square[];
  /** Laid out (so it can be measured) but not shown until the flood covers the screen. */
  visible: boolean;
  print: PrintState;
  /** The other 24 squares step back: the middle one is all that matters. */
  hushed: boolean;
  reduced: boolean;
  /** Where the middle square is on the screen, whenever that changes. */
  onCentre: (centre: Centre) => void;
  /** What the show puts on the middle square; null leaves the sheet's own square showing. */
  centre: ReactNode;
  /** "Tap to go on." comes up under the words, and needs its room. */
  goes: boolean;
  /** What the show says under the card, if anything. */
  children: ReactNode;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function CardStage({ board, squares, visible, print, hushed, reduced, onCentre, centre, goes, children }: CardStageProps) {
  const boards = useCard((s) => s.boards);
  const persona = useMyPersona(board.id);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const reportCentre = useRef(onCentre);
  reportCentre.current = onCentre;

  const staged = useMemo(() => cardAsGiven(squares), [squares]);
  // Nothing is up next on the night the card is opened.
  const stagedBoard = useMemo(() => ({ ...board, up_next_square_id: null, up_next_at: null }), [board]);

  // The sheet is a picture here, not a control.
  useEffect(() => {
    if (sheetRef.current) sheetRef.current.inert = true;
  }, []);

  // The show's layer is laid over the sheet's own grid, wherever the sheet put it.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const grid = wrap.querySelector('[role="grid"]');
      if (!grid) return;
      const outer = wrap.getBoundingClientRect();
      const inner = grid.getBoundingClientRect();
      const next: Box = { left: inner.left - outer.left, top: inner.top - outer.top, width: inner.width, height: inner.height };
      setBox((prev) => (prev && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height ? prev : next));
      const middle = wrap.querySelector(`[data-position="${CENTRE}"]`)?.getBoundingClientRect();
      if (middle && middle.width > 0) reportCentre.current({ x: middle.left + middle.width / 2, y: middle.top + middle.height / 2, size: middle.width });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    window.addEventListener('resize', measure);
    // Late type changes the height of the masthead and the five letters above the grid.
    void document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // How much of the frame's blue lies over the other squares.
  const veil = hushed ? 0.62 : print === 'blank' && !reduced ? 1 : 0;

  return (
    <div className="on-blue absolute inset-0 isolate overflow-hidden" style={{ visibility: visible ? 'visible' : 'hidden' }}>
      {/* The masthead sits one row lower than on the card screen, under "Skip". */}
      <div className="app-column relative flex h-full flex-col" style={{ paddingTop: 'calc(var(--safe-top) + 2.75rem)' }}>
        <header className="flex items-end justify-between gap-3 px-4 pb-1.5 pt-3 text-white" data-carried="names" aria-hidden="true">
          {/* The padding keeps the tails of the letters, which `truncate` would cut off. */}
          <p className="t-names -mb-[0.25em] min-w-0 truncate pb-[0.25em]">{coupleNames(board)}</p>
          <p className="t-small-label flex-none opacity-90">{cardSerial(cardNumber(boards, board), board.year)}</p>
        </header>

        <div ref={wrapRef} className="relative flex-none">
          {/* Its own stacking context: nothing printed on the sheet can rise above the show's layer. */}
          <div ref={sheetRef} className="pointer-events-none isolate" aria-hidden="true">
            <BingoGrid board={stagedBoard} squares={staged} onOpen={noop} />
          </div>

          {box && (
            <div className="absolute grid grid-cols-5 gap-[2px]" style={box}>
              {POSITIONS.map((position) => {
                if (position === CENTRE) {
                  return (
                    <div key={position} className="relative z-10">
                      {centre}
                    </div>
                  );
                }
                const square = staged.find((s) => s.position === position);
                // Foil on this phone already, unless it is the phone of whoever sealed it.
                const sealedHere = square ? isSealedFor(square, persona) : false;
                return (
                  <div key={position} className="relative" aria-hidden="true">
                    {square?.is_surprise && !sealedHere && (
                      <div className="paper absolute inset-0 overflow-hidden text-center">
                        <Foil className="absolute inset-[3px] flex flex-col items-center justify-center">
                          <span className="tile-title font-extrabold">Sealed</span>
                          {square.author && (
                            <span className="mt-0.5 font-hall text-[11.5px] font-semibold leading-none opacity-80">by {personaName(board, square.author)}</span>
                          )}
                        </Foil>
                      </div>
                    )}
                    <span
                      className="absolute -inset-px bg-hall"
                      style={{
                        opacity: veil,
                        transition: print === 'printing' ? `opacity ${SQUARE_FADE_MS}ms ease ${WAVE_START_MS + RANKS[position] * WAVE_STEP_MS}ms` : 'opacity 300ms ease',
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative min-h-0 flex-1">
          {children && <div className={cn('op-words op-in-fade', goes && 'op-words-go')}>{children}</div>}
        </div>
      </div>
    </div>
  );
}
