// The caller's sheet: one big button, a cage that turns, and a ball that rolls out
// naming a square. "It's a date" puts that square up next; anything else changes nothing.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Sheet } from '@/components/Sheet';
import { Ball, CallBall } from '@/components/ink/Ball';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BINGO_LETTERS } from '@/lib/bingo';
import { callNumber } from '@/lib/callNumbers';
import { blankSquares, isSealedFor, openIdeas } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { play } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { useCard, useMyPersona } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { personaName, type Board, type Square } from '@/types';
import { callLabels, callOne, callState, plainLabel, type OffLabel } from './pick';
import './caller.css';

interface CallerSheetProps {
  board: Board;
  squares: Square[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open a square's sheet (used to send someone to a blank square to write an idea). */
  onOpenSquare: (squareId: string) => void;
}

type Phase = 'idle' | 'turning' | 'called';

interface Call {
  squareId: string;
  offLabel: OffLabel | null;
}

/** How long the cage turns before the ball comes out. */
const TURN_MS = 1200;
/** The ball lands this long after it starts to roll. */
const LAND_MS = 380;
/** The sheet making room for the words of a call, at the pace a sheet comes up. */
const MAKE_ROOM = { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

const RING_RADIUS = 46;
const TUMBLE_IN = 17;

/** Five balls in a ring. At rest it is a picture; turning, it is the wait. */
function Cage({ turning }: { turning: boolean }) {
  return (
    <span className="caller-cage" data-turning={turning ? '' : undefined} aria-hidden="true">
      <span className="caller-ring">
        {BINGO_LETTERS.map((letter, i) => {
          const angle = (i / BINGO_LETTERS.length) * Math.PI * 2 - Math.PI / 2;
          const tumble = {
            '--caller-in-x': `${(-Math.cos(angle) * TUMBLE_IN).toFixed(1)}px`,
            '--caller-in-y': `${(-Math.sin(angle) * TUMBLE_IN).toFixed(1)}px`,
            animationDelay: `${-i * 0.11}s`,
          } as CSSProperties;
          return (
            <span
              key={letter}
              className="caller-seat"
              style={{ transform: `translate(${(Math.cos(angle) * RING_RADIUS).toFixed(1)}px, ${(Math.sin(angle) * RING_RADIUS).toFixed(1)}px)` }}
            >
              <span className="caller-tumbler" style={tumble}>
                <Ball size={38}>{letter}</Ball>
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

const OFF_LABEL: Record<OffLabel, string> = {
  empty: "Nothing with that label is open, so here is one that isn't.",
  spent: 'That was the only open one with that label, so here is another.',
};

export function CallerSheet({ board, squares, open, onOpenChange, onOpenSquare }: CallerSheetProps) {
  const persona = useMyPersona(board.id);
  const reduced = useReducedMotion();
  const mood = usePrefs((s) => s.callerMood && plainLabel(s.callerMood));
  const setMood = usePrefs((s) => s.setCallerMood);

  const [phase, setPhase] = useState<Phase>('idle');
  const [call, setCall] = useState<Call | null>(null);
  const resultBox = useRef<HTMLDivElement>(null);

  // The sheet stands on the bottom of the screen, so whatever is under the cage decides how
  // high the cage is. It never gets shorter while the sheet is open, and the words of a call
  // are laid out unseen as soon as the cage turns: the ball lands where the cage was.
  const underCage = useRef<HTMLDivElement>(null);
  const [heldHeight, setHeldHeight] = useState(0);
  useLayoutEffect(() => {
    const el = underCage.current;
    if (phase !== 'turning' || !el) return;
    // These words need more room than there was: the sheet grows with the cage's first turn.
    if (el.offsetHeight > heldHeight) el.animate({ height: [`${heldHeight}px`, `${el.offsetHeight}px`] }, MAKE_ROOM);
  }, [phase, heldHeight]);

  const timers = useRef<number[]>([]);
  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  // Every time the sheet opens it starts at the button, not at the last ball.
  useEffect(() => {
    clearTimers();
    if (open) {
      setPhase('idle');
      setCall(null);
      setHeldHeight(0);
    }
  }, [open, clearTimers]);

  const state = useMemo(() => callState(squares), [squares]);
  const labels = useMemo(() => callLabels(squares, persona), [squares, persona]);
  // A remembered label that no longer earns a chip still shows, so the choice is never invisible.
  const chips = mood && !labels.includes(mood) ? [...labels, mood] : labels;
  const blank = useMemo(() => blankSquares(squares)[0] ?? null, [squares]);
  const canCallAgain = useMemo(() => openIdeas(squares).length > 1, [squares]);

  const called = call ? (squares.find((s) => s.id === call.squareId) ?? null) : null;

  const reveal = useCallback(() => {
    clearTimers();
    setPhase('called');
    play('roll');
    timers.current.push(window.setTimeout(() => play('pop'), LAND_MS));
  }, [clearTimers]);

  // Keyboard and screen-reader focus follows the ball to what it named.
  useEffect(() => {
    if (phase === 'called') resultBox.current?.focus({ preventScroll: true });
  }, [phase, call]);

  const start = () => {
    if (phase === 'turning') return;
    const outcome = callOne(squares, {
      label: mood,
      avoidId: call?.squareId ?? null,
      upNextId: board.up_next_square_id,
      persona,
      random: Math.random,
    });
    if (outcome.kind !== 'called') return;
    const under = underCage.current;
    const scroller = under?.parentElement;
    if (under && scroller) {
      // Long words on a small screen reach below its edge. That much is not held on to, and
      // the next turn is seen from the top.
      setHeldHeight(under.offsetHeight - (scroller.scrollHeight - scroller.clientHeight));
      scroller.scrollTop = 0;
    }
    setCall({ squareId: outcome.square.id, offLabel: outcome.offLabel });
    // The label has nothing left to give: stop asking for it.
    if (outcome.offLabel === 'empty') setMood(null);
    if (reduced) {
      reveal();
      return;
    }
    clearTimers();
    setPhase('turning');
    play('rattle');
    timers.current.push(window.setTimeout(reveal, TURN_MS));
  };

  const keep = () => {
    if (!called) return;
    onOpenChange(false);
    useCard
      .getState()
      .setUpNext(board.id, called.id)
      .catch((error: unknown) => notify.error(error));
  };

  const writeOne = () => {
    if (!blank) return;
    onOpenChange(false);
    onOpenSquare(blank.id);
  };

  if (state !== 'ready') {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title="Call a date" description="The caller picks one of the ideas on your card.">
        <div className="flex justify-center py-2">
          <Cage turning={false} />
        </div>
        <p className="t-teaser mt-4">
          {state === 'nothing-written'
            ? 'Nothing to call yet. Write an idea in a blank square first.'
            : blank
              ? 'Every idea is daubed. Write a new one in a blank square.'
              : 'Every idea is daubed.'}
        </p>
        {blank && (
          <button type="button" className="btn btn-printed btn-block mt-5" onClick={writeOne}>
            Write an idea
          </button>
        )}
      </Sheet>
    );
  }

  const sealed = called ? isSealedFor(called, persona) : false;
  const author = called ? personaName(board, called.author) : '';
  const number = called ? callNumber(board.id, called.position) : null;
  const title = called ? (sealed ? (author ? `A sealed one from ${author}` : 'A sealed one') : (called.title ?? '').trim()) : '';
  const hint = called ? (called.teaser ?? '').trim() : '';

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Call a date" description="The caller picks one of the ideas on your card.">
      <div className="flex h-[176px] items-center justify-center">
        {phase === 'called' && number ? (
          <span key={call?.squareId} className={reduced ? 'animate-fade-in' : 'caller-roll'}>
            <CallBall letter={number.letter} number={number.number} size={132} />
          </span>
        ) : phase === 'turning' ? (
          <button type="button" onClick={reveal} aria-label="Skip to the ball" className="rounded-full">
            <Cage turning />
          </button>
        ) : (
          <Cage turning={false} />
        )}
      </div>

      {/* Cut off while the sheet still grows: a computer would show a scroll bar for a blink. */}
      <div ref={underCage} className={cn('caller-under', phase === 'turning' && 'overflow-hidden')} style={{ minHeight: heldHeight }}>
        {phase === 'idle' && (
          <div>
            <button type="button" className="btn btn-printed btn-block mt-3 min-h-[64px] text-[1.75rem]" onClick={start}>
              Call one
            </button>
            {chips.length > 0 && (
              <div className="mt-5" role="group" aria-label="Stick to a label">
                <p className="t-caption text-ink-soft">Or stick to:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {chips.map((label) => (
                    <button key={label} type="button" className="chip" aria-pressed={mood === label} onClick={() => setMood(label)}>
                      {label}
                    </button>
                  ))}
                  <button type="button" className="chip" aria-pressed={!mood} onClick={() => setMood(null)}>
                    Anything
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {phase === 'turning' && (
          <p className="t-caption mt-3 flex min-h-[64px] items-center justify-center self-start text-center italic text-ink-soft">
            Tap the cage to skip.
          </p>
        )}

        {phase !== 'idle' && called && (
          // Made anew for each phase: a button that was pressed and only went unseen would take
          // the keyboard's place with it, out of the sheet.
          <div key={phase} className={cn('flex flex-col', phase === 'called' ? 'animate-fade-in' : 'invisible')}>
            <div ref={resultBox} tabIndex={-1} className="mt-1 text-balance text-center outline-none">
              {call?.offLabel && <p className="t-caption mb-2 italic text-ink-soft">{OFF_LABEL[call.offLabel]}</p>}
              <h3 className="t-title break-words">{title}</h3>
              {hint && <p className="t-teaser mt-2">{hint}</p>}
            </div>
            {/* At the foot of the sheet, so "Call again" stays under the thumb from call to call. */}
            <div className={cn('mt-auto grid gap-2 pt-6', canCallAgain ? 'grid-cols-2' : 'grid-cols-1')}>
              <button type="button" className="btn btn-printed" onClick={keep}>
                It’s a date
              </button>
              {canCallAgain && (
                <button type="button" className="btn btn-outline" onClick={start}>
                  Call again
                </button>
              )}
            </div>
            <div className="mt-1 flex justify-center">
              <button type="button" className="btn btn-plain px-3" onClick={() => onOpenChange(false)}>
                Not tonight
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
