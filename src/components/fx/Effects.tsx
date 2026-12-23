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
import { now } from '@/lib/clock';
import { notify } from '@/lib/notify';
import { buzz, play } from '@/lib/sound';
import { personaNow, useActiveBoard, useCard } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { otherPersona, personaName } from '@/types';
import { BingoMoment } from './BingoMoment';
import { MidnightMoment } from './MidnightMoment';
import { attach } from './engine';
import { fx, type FxPoint } from './fx';
import { midnightTick } from './midnight';
import { unsealedMessage, whileAwayMessage } from './moments';
import './fx.css';

/** The pause between ink landing and the call: long enough to see the blot bloom. */
const BEAT_MS = 420;
/** The opening is its own show, with its own ink and its own midnight. */
const OPENING_PATH = '/opening';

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

  const [called, setCalled] = useState<Called | null>(null);
  const [turned, setTurned] = useState<Turned | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Listeners live for as long as the app does; they read what is current through refs.
  const path = useRef(pathname);
  path.current = pathname;
  const activeBoardId = useRef<string | null>(null);
  activeBoardId.current = board?.id ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas ? attach(canvas) : undefined;
  }, []);

  useEffect(() => {
    let key = 0;
    let beat: number | undefined;
    let queued: Queued | null = null;
    let lastDaub: { boardId: string; position: number; point: FxPoint | null } | null = null;

    const call = (next: Queued) => {
      // One daub can finish a line and the whole card: wait a beat, then say it once.
      queued =
        queued && queued.boardId === next.boardId
          ? { ...queued, lines: next.lines.length > 0 ? next.lines : queued.lines, full: queued.full || next.full }
          : next;
      window.clearTimeout(beat);
      beat = window.setTimeout(() => {
        const moment = queued;
        queued = null;
        if (!moment || path.current === OPENING_PATH) return;
        key += 1;
        const { by, ...rest } = moment;
        setCalled({ ...rest, key, daubedBy: by === 'them' ? theirName(moment.boardId) : '' });
      }, BEAT_MS);
    };

    const landedAt = (boardId: string) => (lastDaub && lastDaub.boardId === boardId ? lastDaub : null);

    const onWhileAway = ({ boardId, squareIds, lines }: WhileAway) => {
      if (path.current === OPENING_PATH) return;
      const { squares } = useCard.getState();
      const me = personaNow(useCard.getState(), boardId);
      const titles = squareIds.map((id) => {
        const square = squares.find((s) => s.id === id);
        return square && !square.is_free && !isSealedFor(square, me) ? (square.title ?? '') : '';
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
        if (queued?.boardId === boardId) {
          window.clearTimeout(beat);
          queued = null;
        }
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
      window.clearTimeout(beat);
    };
  }, []);

  // Midnight on New Year's Eve, for a phone that is open and looking as it arrives.
  useEffect(() => {
    let timer: number | undefined;
    let armed: number | null = null;
    let lastCount: number | null = null;
    let key = 0;

    const celebrate = (year: number) => {
      usePrefs.getState().markMidnightSeen(year);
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
      const tick = midnightTick(now(), armed, usePrefs.getState().midnightSeen);
      armed = tick.armed;
      const watching = document.visibilityState === 'visible' && path.current !== OPENING_PATH;
      const count = watching ? tick.countdown : null;
      if (count !== null && count !== lastCount) play('count', { pitch: count <= 3 ? 1.12 : 1 });
      lastCount = count;
      if (tick.fire !== null && watching) {
        celebrate(tick.fire);
        setCountdown(null);
      } else {
        setCountdown(count);
      }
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
