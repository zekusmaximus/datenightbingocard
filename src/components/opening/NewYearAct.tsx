// The second act: the new year.
//
//   ball      the page goes to night ink; a pink ball falls and bursts; pink floods the
//             screen from where it landed; the year, and one line under it
//   daub      the pink draws back onto the middle square while the new card prints
//             around it, and comes to rest as the ball again; they press and hold it,
//             and it flattens into the first blot
//   envelope  the first envelope rises from the foot
//
// One point on the screen runs through all of it: the middle of the new card's free
// space. The ball lands there, the flood grows from there and shrinks back to there,
// and the first daub is made there.
import { useEffect, useRef, useState } from 'react';
import { fx } from '@/components/fx/fx';
import { Ball } from '@/components/ink/Ball';
import { Blot } from '@/components/ink/Blot';
import { yearDigits } from '@/lib/cardCopy';
import { buzz, play } from '@/lib/sound';
import { cn } from '@/lib/utils';
import type { Board, Square } from '@/types';
import type { Cast } from './beats';
import { CardStage, PRINT_MS, type Center, type PrintState } from './CardStage';
import { Envelope } from './Envelope';
import { floodReach } from './geometry';
import { yearGreeting } from './greeting';
import { HoldTarget } from './HoldTarget';
import { useEntered, useLatest, useViewport } from './hooks';
import { timeline } from './timeline';

export type NewYearBeat = 'ball' | 'daub' | 'envelope';
/** What the screen's own controls sit on, so they can stay readable. */
export type Ground = 'night' | 'pink' | 'blue';

type Phase =
  /** Night coming down over last year's paper. */
  | 'night'
  | 'fall'
  /** Pink growing from where the ball burst. */
  | 'flood'
  /** Pink everywhere: the year and its line. Waits for a tap. */
  | 'year'
  /** Pink drawing back onto the middle square; the card printing. */
  | 'print'
  /** The flat pink giving way to the glossy ball it has become. */
  | 'rest'
  /** Waiting for the hold. */
  | 'prompt'
  | 'daubed'
  | 'envelope';

const NIGHT_MS = 450;
const BREATH_MS = 250;
/** When the ball lands: see op-fall in opening.css. */
const FALL_MS = 1200;
const FLOOD_MS = 700;
/** The year is held this long before a tap can move on. */
const YEAR_HOLD_MS = 1200;
const SHRINK_MS = 700;
const BALL_SIZE = 96;
// How the middle square is daubed, a row to a sentence. The words change only while nobody
// is pressing.
const HOW = 'Press and hold it.\nOne thumb each, if you like.';
/** After a while without a touch. */
const HOW_ALONE = 'Press and hold it.\nOne thumb works too.';
const ALONE_MS = 6000;
/** Soon after somebody let go before the ring was full. */
const HOW_LONGER = 'Keep holding until it fills.';
const LONGER_MS = 800;
// Ticks on the way down, closer together as the ball picks up speed.
const TICKS_MS = [0, 400, 690, 920, 1080];
// Everything thrown over the flood is white: pink ink cannot be seen on it, and eats
// into the numerals.
const SPARKS: ReadonlyArray<{ at: number; x: number; y: number }> = [
  { at: 380, x: 0.22, y: 0.2 },
  { at: 720, x: 0.78, y: 0.14 },
  { at: 1150, x: 0.5, y: 0.1 },
  { at: 1600, x: 0.16, y: 0.5 },
  { at: 2050, x: 0.84, y: 0.44 },
];

interface NewYearActProps {
  board: Board;
  squares: readonly Square[];
  cast: Cast;
  /** "The middle square is tonight." */
  middleLine: string;
  envelopeLine: string | null;
  beat: NewYearBeat;
  reduced: boolean;
  /** Night has covered last year's paper: it can be taken away. */
  onCovered: () => void;
  onGround: (ground: Ground) => void;
  onSettled: () => void;
  onSay: (text: string) => void;
  /** The first daub has been made (or, on a card with no free space, the card has printed). */
  onDaub: () => void;
  onFail: (error: unknown) => void;
}

const isOneOf = (phase: Phase, ...phases: Phase[]) => phases.includes(phase);

export function NewYearAct({ board, squares, cast, middleLine, envelopeLine, beat, reduced, onCovered, onGround, onSettled, onSay, onDaub, onFail }: NewYearActProps) {
  const [phase, setPhase] = useState<Phase>('night');
  const [center, setCenter] = useState<Center | null>(null);
  const [greeting, setGreeting] = useState('');
  // Whether the line under the year has changed while on screen (midnight passed).
  const [turned, setTurned] = useState(false);
  const [how, setHow] = useState(HOW);
  const hint = useRef<ReturnType<typeof setTimeout>>();
  const afterDaub = useRef<ReturnType<typeof setTimeout>>();
  const viewport = useViewport();
  const entered = useEntered();

  const free = squares.find((s) => s.is_free) ?? null;
  /** The middle square is waiting for their thumbs. */
  const asking = phase === 'prompt' && free !== null;
  const digits = yearDigits(board.year);
  /** "Happy New Year,": if the greeting takes two rows, the name has the second. */
  const wish = greeting.slice(0, greeting.indexOf(',') + 1);
  // Until the card has been measured (or if it has no middle square to find), the middle of the screen.
  const point = center ?? { x: viewport.width / 2, y: viewport.height * 0.4, size: 72 };
  const ballOnSquare = Math.round(point.size * 0.78);

  const live = useLatest({ point, covered: onCovered, ground: onGround, settled: onSettled, say: onSay, daub: onDaub, fail: onFail, free });

  useEffect(() => {
    const run = timeline((error) => live.current.fail(error));
    const now = live.current;

    if (beat === 'ball') {
      const landsAt = NIGHT_MS + BREATH_MS + (reduced ? 500 : FALL_MS);
      now.ground('night');
      setPhase('night');
      run.at(NIGHT_MS, () => live.current.covered());
      run.at(NIGHT_MS + BREATH_MS, () => setPhase('fall'));
      if (!reduced) for (const tick of TICKS_MS) run.at(NIGHT_MS + BREATH_MS + tick, () => play('tick'));
      run.at(landsAt, () => {
        const at = live.current.point;
        const line = yearGreeting(board.year, cast.recipient);
        setGreeting(line);
        setPhase('flood');
        play('midnight');
        fx.burst({ x: at.x, y: at.y }, { count: 30, color: '#FFFFFF', power: 1.6 });
        live.current.say(`${board.year}. ${line}`);
      });
      for (const spark of SPARKS) {
        run.at(landsAt + spark.at, () => fx.burst({ x: window.innerWidth * spark.x, y: window.innerHeight * spark.y }, { count: 16, color: '#FFFFFF', power: 1.25 }));
      }
      run.at(landsAt + 300, () => live.current.ground('pink'));
      run.at(landsAt + FLOOD_MS, () => setPhase('year'));
      run.at(landsAt + FLOOD_MS + YEAR_HOLD_MS, () => live.current.settled());
    }

    if (beat === 'daub') {
      const landed = reduced ? 450 : SHRINK_MS;
      now.ground('blue');
      setPhase('print');
      run.at(landed, () => setPhase('rest'));
      run.at(Math.max(landed + 240, reduced ? 0 : PRINT_MS), () => {
        setPhase('prompt');
        if (live.current.free) {
          live.current.say(`${middleLine} ${reduced ? 'Daub it.' : HOW}`);
        } else {
          // A card with no free space has nothing to hold: it is simply theirs now.
          live.current.daub();
          live.current.say(`Your ${board.year} card.`);
          run.at(700, () => live.current.settled());
        }
      });
    }

    if (beat === 'envelope') {
      setPhase('envelope');
      if (envelopeLine) now.say(envelopeLine);
      run.at(900, () => live.current.settled());
    }

    return run.clear;
    // The beat alone restarts its own timing; everything else is read fresh through `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);

  // If midnight passes while the year is on screen, the line under it becomes true and says so.
  useEffect(() => {
    if (phase !== 'flood' && phase !== 'year') return;
    const timer = setInterval(() => {
      const line = yearGreeting(board.year, cast.recipient);
      setGreeting((prev) => {
        if (prev !== line) {
          setTurned(true);
          live.current.say(line);
        }
        return line;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, board.year, cast.recipient]);

  useEffect(() => {
    if (!asking || reduced) return;
    hint.current = setTimeout(() => setHow(HOW_ALONE), ALONE_MS);
    return () => clearTimeout(hint.current);
  }, [asking, reduced]);

  useEffect(() => () => clearTimeout(afterDaub.current), []);

  const land = () => {
    if (phase !== 'prompt') return;
    try {
      setPhase('daubed');
      play('thock');
      buzz([20, 30, 70]);
      fx.burst({ x: point.x, y: point.y }, { count: 24, power: 1.2 });
      onDaub();
      onSay("That’s the first one.");
      afterDaub.current = setTimeout(() => live.current.settled(), 900);
    } catch (error) {
      onFail(error);
    }
  };

  const cardShown = !isOneOf(phase, 'night', 'fall', 'flood');
  const print: PrintState = isOneOf(phase, 'night', 'fall', 'flood', 'year') ? 'blank' : phase === 'print' ? 'printing' : 'printed';
  const nightShown = isOneOf(phase, 'night', 'fall', 'flood');
  const pinkShown = isOneOf(phase, 'night', 'fall', 'flood', 'year', 'print', 'rest');
  const flooded = phase === 'flood' || phase === 'year';
  const daubed = phase === 'daubed' || phase === 'envelope';

  const reach = floodReach(point.x, point.y, viewport.width, viewport.height);
  const circle = (radius: number) => `circle(${radius}px at ${point.x.toFixed(1)}px ${point.y.toFixed(1)}px)`;
  // The flood swells out of the ball that fell, and draws back into the one on the square.
  const clip = circle(flooded ? reach : (nightShown ? BALL_SIZE : ballOnSquare) / 2);

  return (
    <div className="absolute inset-0">
      <CardStage
        board={board}
        squares={squares}
        visible={cardShown}
        print={print}
        hushed={asking}
        reduced={reduced}
        onCenter={setCenter}
        center={
          free ? (
            <div className="paper halftone absolute inset-0 flex items-center justify-center" aria-hidden={daubed ? 'true' : undefined}>
              <span aria-hidden="true" className={cn('t-numeral relative z-[3] text-[30px]', daubed ? 'text-white' : 'text-hall')}>
                {digits}
              </span>
              {daubed && <Blot seed={free.id} bloom className="absolute inset-0 z-[2]" />}
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-[4] flex items-center justify-center">
                <Ball pink size={ballOnSquare} className={cn(daubed && 'op-out-press')}>
                  {digits}
                </Ball>
              </span>
              <HoldTarget
                ring={Math.round(point.size * 1.5)}
                disabled={phase !== 'prompt'}
                instant={reduced}
                onPress={() => clearTimeout(hint.current)}
                onLetGo={() => {
                  hint.current = setTimeout(() => {
                    setHow(HOW_LONGER);
                    onSay(HOW_LONGER);
                  }, LONGER_MS);
                }}
                onComplete={land}
              />
            </div>
          ) : null
        }
        goes={daubed || !free}
      >
        {(phase === 'prompt' || daubed) && (
          <>
            {asking && (
              <div aria-hidden="true">
                <p className="t-title" style={{ fontSize: 'min(2rem, 7.7vw)' }}>
                  {middleLine}
                </p>
                {!reduced && (
                  <p key={how} className="op-in-fade mt-2 whitespace-pre-line text-[min(1.375rem,6.4vw)] leading-[1.32]">
                    {how}
                  </p>
                )}
              </div>
            )}
            {asking && reduced && (
              <button
                type="button"
                className="btn btn-paper mt-4"
                onClick={(event) => {
                  event.stopPropagation();
                  land();
                }}
              >
                Daub it
              </button>
            )}
            {phase === 'prompt' && !free && (
              <p className="t-title" aria-hidden="true">
                Your {board.year} card.
              </p>
            )}
            {phase === 'daubed' && (
              <p className="t-title op-in-rise" aria-hidden="true">
                That’s the first one.
              </p>
            )}
            {phase === 'envelope' && envelopeLine && (
              <div className="op-in-far flex items-center gap-4" aria-hidden="true">
                <Envelope className="w-[min(6.5rem,25vw)] flex-none" />
                <p className="min-w-0 text-[1.375rem] italic leading-[1.15] [text-wrap:balance]">{envelopeLine}</p>
              </div>
            )}
          </>
        )}
      </CardStage>

      {nightShown && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 bg-ink"
          style={{ opacity: entered ? 1 : 0, transition: `opacity ${NIGHT_MS - 50}ms ease` }}
        />
      )}

      {/* It stays until the pink has covered it, so that no frame goes without either. */}
      {isOneOf(phase, 'fall', 'flood') && (
        <div
          aria-hidden="true"
          className={cn('absolute z-20', reduced ? 'op-in-fade' : 'op-falling')}
          style={{
            left: point.x - BALL_SIZE / 2,
            top: point.y - BALL_SIZE / 2,
            // From just above the top of the screen.
            ['--op-drop' as string]: `${-(point.y + BALL_SIZE / 2)}px`,
          }}
        >
          <Ball pink size={BALL_SIZE}>
            {digits}
          </Ball>
        </div>
      )}

      {pinkShown && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-20 bg-pink text-ink"
          style={
            reduced
              ? { opacity: flooded ? 1 : 0, visibility: isOneOf(phase, 'night', 'fall') ? 'hidden' : 'visible', transition: 'opacity 450ms ease' }
              : {
                  clipPath: clip,
                  WebkitClipPath: clip,
                  opacity: phase === 'rest' ? 0 : 1,
                  visibility: isOneOf(phase, 'night', 'fall') ? 'hidden' : 'visible',
                  transition: `clip-path ${flooded ? FLOOD_MS : SHRINK_MS}ms ${flooded ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.2, 0.7, 0.2, 1)'}, -webkit-clip-path ${
                    flooded ? FLOOD_MS : SHRINK_MS
                  }ms ${flooded ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.2, 0.7, 0.2, 1)'}, opacity 220ms ease`,
                }
          }
        >
          {(flooded || phase === 'print') && (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center px-6 pb-[8dvh] text-center"
              style={{ opacity: flooded ? 1 : 0, transition: 'opacity 150ms ease' }}
            >
              <p className="t-numeral op-in-settle" style={{ fontSize: 'min(45vw, 13rem)', animationDelay: '360ms' }}>
                {board.year}
              </p>
              <p key={greeting} className="t-greeting op-in-fade mt-5 [text-wrap:balance]" style={{ animationDelay: turned ? '0ms' : '640ms' }}>
                <span className="whitespace-nowrap">{wish}</span>
                {greeting.slice(wish.length)}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
