// The effects layer, mounted once in App: the canvas the ink is drawn on, and the
// moments the card earns (a daub from the other phone, a line called, a full house,
// the year turning). It only listens: nothing here can block or break a save.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Ball } from '@/components/ink/Ball';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { completedPositions, isBlackout, type BingoLine } from '@/lib/bingo';
import { emit, on, type CardEvents } from '@/lib/bus';
import { coupleNames } from '@/lib/cardCopy';
import { isSealedFor, squaresOf } from '@/lib/cards';
import { isRehearsalClock, now } from '@/lib/clock';
import { notify } from '@/lib/notify';
import { openingDecision } from '@/lib/skin';
import { buzz, play } from '@/lib/sound';
import { personaNow, useActiveBoard, useCard, useMyPersona } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { otherPersona, personaName } from '@/types';
import { BingoMoment } from './BingoMoment';
import { MidnightMoment } from './MidnightMoment';
import { attach } from './engine';
import { fx, type FxPoint } from './fx';
import { midnightTick, type Where } from './midnight';
import { elsewhereMessage, unsealedMessage, whileAwayMessage } from './moments';
import './fx.css';

/** The pause between ink landing and the call: long enough to see the blot bloom. */
const BEAT_MS = 420;
/** The opening is its own show, with its own ink and its own midnight. */
const OPENING_PATH = '/opening';
/** Another year's card, on a page of its own. */
const KEPT_PATH = /^\/kept\/([^/]+)/;

/** The year this phone is there for (see midnight.ts), for an app that is closed and opened again that night. */
const EVE_KEY = 'datebingo.eve';

function readEve(): number | null {
  try {
    return Number(localStorage.getItem(EVE_KEY)) || null;
  } catch {
    return null;
  }
}

function writeEve(year: number | null): void {
  try {
    if (year === null) localStorage.removeItem(EVE_KEY);
    else localStorage.setItem(EVE_KEY, String(year));
  } catch {
    // It still holds for as long as this page lives.
  }
}

type WhileAway = CardEvents['whileAway'];

// The store reports what happened while the phone was closed in the same breath as it
// says the card is ready, before this component has had a chance to mount. Listen from
// the moment the module loads and hand over whatever arrived early.
let whileAwayListener: ((event: WhileAway) => void) | null = null;
const whileAwayEarly: WhileAway[] = [];
on('whileAway', (event) => {
  if (whileAwayListener) whileAwayListener(event);
  else whileAwayEarly.push(event);
});

interface Called {
  key: number;
  boardId: string;
  lines: BingoLine[];
  full: boolean;
  daubedBy: string;
  /** False when the lines came from several daubs made while this phone was closed. */
  together: boolean;
  origin: FxPoint | null;
  position: number | null;
}

interface Turned {
  key: number;
  year: number;
  origin: FxPoint | null;
}

/** `someone`: it happened while this phone was closed, and there is no telling whose daub it was. */
type Queued = Omit<Called, 'key' | 'daubedBy'> & { by: 'me' | 'them' | 'someone' };

/** The other person's name on a card, when this phone has said which of the two it is. */
function theirName(boardId: string): string {
  const state = useCard.getState();
  const board = state.boards.find((b) => b.id === boardId);
  const me = personaNow(state, boardId);
  return board && me ? personaName(board, otherPersona(me)) : '';
}

/** Where a square's tile is on screen, and whether anything (a sheet) is lying over it. */
function findTile(position: number): { point: FxPoint; uncovered: boolean } | null {
  const tile = document.querySelector<HTMLElement>(`[data-position="${position}"]`);
  if (!tile) return null;
  const box = tile.getBoundingClientRect();
  const point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  if (point.x < 0 || point.y < 0 || point.x > window.innerWidth || point.y > window.innerHeight) return null;
  const top = document.elementFromPoint(point.x, point.y);
  return { point, uncovered: top !== null && tile.contains(top) };
}

export function Effects() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ballRef = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const { pathname } = useLocation();
  const board = useActiveBoard();
  const persona = useMyPersona(board?.id);
  const openingSeen = usePrefs((s) => s.openingSeen);

  const [called, setCalled] = useState<Called | null>(null);
  const [turned, setTurned] = useState<Turned | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Listeners live for as long as the app does; they read what is current through refs.
  const path = useRef(pathname);
  path.current = pathname;
  const activeBoardId = useRef<string | null>(null);
  activeBoardId.current = board?.id ?? null;
  /** The card on screen: another year's on its own page, and otherwise the one the app is about. */
  const shownBoardId = useRef<string | null>(null);
  shownBoardId.current = KEPT_PATH.exec(pathname)?.[1] ?? board?.id ?? null;
  /** The opening is playing, or the home page is just about to hand over to it. */
  const inOpening = useRef(false);
  inOpening.current =
    pathname === OPENING_PATH || (pathname === '/' && board !== null && openingDecision(board, openingSeen, persona) !== 'no');

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas ? attach(canvas) : undefined;
  }, []);

  useEffect(() => {
    let key = 0;
    /** What is about to be said, card by card. */
    const queued = new Map<string, { moment: Queued; beat: number }>();
    let lastDaub: { boardId: string; position: number; point: FxPoint | null } | null = null;

    const forget = (boardId: string) => {
      window.clearTimeout(queued.get(boardId)?.beat);
      queued.delete(boardId);
    };

    const call = (next: Queued) => {
      // One daub can finish a line and the whole card: wait a beat, then say it once.
      const { boardId } = next;
      const earlier = queued.get(boardId)?.moment;
      const moment = earlier ? { ...earlier, lines: next.lines.length > 0 ? next.lines : earlier.lines, full: earlier.full || next.full } : next;
      forget(boardId);
      const beat = window.setTimeout(() => {
        queued.delete(boardId);
        if (path.current === OPENING_PATH) return;
        const { by, ...rest } = moment;
        const them = by === 'them' ? theirName(boardId) : '';
        if (boardId === shownBoardId.current) {
          key += 1;
          setCalled({ ...rest, key, daubedBy: them });
          return;
        }
        const other = useCard.getState().boards.find((b) => b.id === boardId);
        if (other) notify.info(elsewhereMessage(by === 'me' ? 'You' : them, other.year, rest.lines, rest.full));
      }, BEAT_MS);
      queued.set(boardId, { moment, beat });
    };

    const landedAt = (boardId: string) => (lastDaub && lastDaub.boardId === boardId ? lastDaub : null);

    const onWhileAway = ({ boardId, squareIds, lines }: WhileAway) => {
      // The home page may be about to hand over to the opening, which shows last year's
      // dates itself. A notice about one of them would lie across its cover.
      if (inOpening.current) return;
      const { squares } = useCard.getState();
      const me = personaNow(useCard.getState(), boardId);
      const titles = squareIds.flatMap((id) => {
        const square = squares.find((s) => s.id === id);
        // The free space gets its ink when the card is opened. That is no date they went on.
        if (square?.is_free) return [];
        return [square && !isSealedFor(square, me) ? (square.title ?? '') : ''];
      });
      const message = whileAwayMessage(titles);
      if (message !== '') notify.info(message);
      if (lines.length > 0) {
        const full = isBlackout(completedPositions(squaresOf(squares, boardId)));
        // Not credited: on an iPhone the browser and the Home Screen app keep separate
        // notes of what they have seen, so this may well be this person's own daub.
        call({ boardId, lines, full, by: 'someone', together: squareIds.length < 2, origin: null, position: null });
      }
    };

    const unsubscribe = [
      on('daub', ({ boardId, position, by }) => {
        if (path.current === OPENING_PATH) return;
        // This phone's own daub already made its sound where the finger was.
        if (by === 'them') play('thock');
        const tile = boardId === activeBoardId.current ? findTile(position) : null;
        lastDaub = { boardId, position, point: tile?.point ?? null };
        if (tile?.uncovered) fx.burst(tile.point, { count: 10, power: 0.85 });
      }),
      on('lift', ({ boardId }) => {
        // The daub was taken back: there is nothing to call any more.
        forget(boardId);
        setCalled((current) => (current?.boardId === boardId ? null : current));
      }),
      on('lines', ({ boardId, lines, by }) => {
        const landed = landedAt(boardId);
        call({ boardId, lines, full: false, by, together: true, origin: landed?.point ?? null, position: landed?.position ?? null });
      }),
      on('fullHouse', ({ boardId, by }) => {
        const landed = landedAt(boardId);
        call({ boardId, lines: [], full: true, by, together: true, origin: landed?.point ?? null, position: landed?.position ?? null });
      }),
      on('unsealed', ({ boardId, squareId, by }) => {
        if (by !== 'them' || path.current === OPENING_PATH) return;
        // Only worth saying to the person who sealed it. Foil that was meant for this
        // person was scratched off by them, on another screen of theirs.
        const state = useCard.getState();
        const square = state.squares.find((s) => s.id === squareId);
        if (!square || square.author !== personaNow(state, boardId)) return;
        play('pop');
        notify.info(unsealedMessage(theirName(boardId)));
      }),
    ];

    whileAwayListener = onWhileAway;
    // Deferred so that a development double-mount cannot swallow the early reports.
    const early = window.setTimeout(() => whileAwayEarly.splice(0).forEach(onWhileAway), 0);

    return () => {
      unsubscribe.forEach((off) => off());
      whileAwayListener = null;
      window.clearTimeout(early);
      for (const boardId of [...queued.keys()]) forget(boardId);
    };
  }, []);

  // Midnight on New Year's Eve, for a phone that was looked at that day and is on screen
  // as it arrives, or picked up soon after.
  useEffect(() => {
    // A rehearsal (?clock=...) leaves nothing behind: the real night is still to come.
    const rehearsing = isRehearsalClock();
    let rehearsed: Record<string, true> = {};
    const markSeen = (year: number) => {
      if (rehearsing) rehearsed = { ...rehearsed, [String(year)]: true };
      else usePrefs.getState().markMidnightSeen(year);
    };

    let timer: number | undefined;
    let armed = rehearsing ? null : readEve();
    let lastCount: number | null = null;
    let key = 0;

    const celebrate = (year: number) => {
      markSeen(year);
      emit('midnight', { year });
      const ball = ballRef.current?.getBoundingClientRect();
      const origin = ball ? { x: ball.left + ball.width / 2, y: ball.top + ball.height / 2 } : null;
      play('midnight');
      buzz([40, 50, 40, 50, 160]);
      // The ball bursts; then the sky goes up for longer than the greeting stays.
      fx.burst(origin ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }, { count: 32, power: 1.8 });
      fx.fireworks({ durationMs: 8000 });
      key += 1;
      setCalled(null);
      setTurned({ key, year, origin });
    };

    const look = () => {
      window.clearTimeout(timer);
      const where: Where = document.visibilityState !== 'visible' ? 'away' : inOpening.current ? 'opening' : 'here';
      const tick = midnightTick(now(), armed, rehearsing ? rehearsed : usePrefs.getState().midnightSeen, where);
      if (tick.armed !== armed && !rehearsing) writeEve(tick.armed);
      armed = tick.armed;
      const count = tick.countdown;
      if (count !== null && count !== lastCount) play('count', { pitch: count <= 3 ? 1.12 : 1 });
      lastCount = count;
      setCountdown(count);
      if (tick.fire !== null) celebrate(tick.fire);
      if (tick.had !== null) markSeen(tick.had);
      timer = window.setTimeout(look, tick.nextCheckMs);
    };

    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="fx-layer pointer-events-none fixed inset-0 h-full w-full"
        style={{ zIndex: 70 }}
        aria-hidden="true"
      />

      {/* Always in the page, so that what appears inside it is read out. */}
      <div role="status">
        {called && (
          <BingoMoment
            key={called.key}
            boardId={called.boardId}
            lines={called.lines}
            full={called.full}
            daubedBy={called.daubedBy}
            together={called.together}
            origin={called.origin}
            position={called.position}
            reduced={reduced}
            onDone={() => setCalled((current) => (current?.key === called.key ? null : current))}
          />
        )}
        {turned && (
          <MidnightMoment
            key={turned.key}
            year={turned.year}
            names={board ? coupleNames(board) : ''}
            origin={turned.origin}
            reduced={reduced}
            onDone={() => setTurned((current) => (current?.key === turned.key ? null : current))}
          />
        )}
      </div>

      {/* The last seconds of the year, counted on a ball that is about to burst. */}
      {countdown !== null && !turned && (
        <div
          className="fx-layer pointer-events-none fixed inset-x-0 flex justify-center animate-fade-in"
          style={{ zIndex: 60, bottom: 'calc(var(--safe-bottom) + 28px)' }}
          aria-hidden="true"
        >
          <span ref={ballRef} className="inline-flex">
            <span key={countdown} className="fx-beat">
              <Ball size={88} pink>
                {countdown}
              </Ball>
            </span>
          </span>
        </div>
      )}
    </>
  );
}
