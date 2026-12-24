// The opening: what the person a card was made for sees the first time they open it,
// usually on New Year's Eve with the other one beside them, both looking at one phone.
//
// It looks back at last year on last year's own card, then turns to the new one:
//
//   cover     "{Recipient}." "{Giver} made you something."   Open it
//   card      last year's card, whole; the dates that happened lift off it
//   date      each of those dates as a scene
//   rest      the other ideas gather at the foot: "The rest are still good."
//   back      the card turns over: the giver's own line
//   ball      night; the ball falls and bursts; pink; the year
//   daub      the new card prints; they press and hold the middle square
//   envelope  the first envelope
//
// Their talking is the content, so the show never moves on by itself: a tap anywhere
// (or the button at the foot) goes to the next beat, and "Skip" leaves at any point.
// It is the same show at any hour: only its words go by the clock ("tonight" or "today",
// and "Happy New Year" once it is).
//
// Three ways in:
//   /opening              the real thing. It saves in two places only: when the first
//                         daub lands, and on "Skip" once the show has begun. "Skip" on
//                         the cover only sends this phone to the card.
//   /opening?rehearse=1   the giver watching it first. Saves nothing; goes back after.
//   /opening?replay=1     watching it again later. Ends on the card. It saves the first
//                         daub if that is still to be made, because the show was skipped.
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { leaveCardHere } from '@/components/card/arrival';
import { fx } from '@/components/fx/fx';
import { standing, useDraft, wordsOf } from '@/components/give/drafts';
import { storedLine } from '@/components/give/line';
import { buildScript, type Beat, type Script } from '@/components/opening/beats';
import { useThemeColor, useWakeLock } from '@/components/opening/hooks';
import { LastYearAct } from '@/components/opening/LastYearAct';
import { NewYearAct, type Ground } from '@/components/opening/NewYearAct';
import '@/components/opening/opening.css';
import { ShowChrome, type Tone } from '@/components/opening/ShowChrome';
import { useShowAssets } from '@/components/opening/useShowAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { previousBoard, squaresOf } from '@/lib/cards';
import { now } from '@/lib/clock';
import { toDay, today } from '@/lib/dates';
import { isIos } from '@/lib/device';
import { notify } from '@/lib/notify';
import { skinFor, type Skin } from '@/lib/skin';
import { play, unlockAudio } from '@/lib/sound';
import { useActiveBoard, useCard, useMyPersona, usePrizes, useSquares } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { otherPersona, personaName, type Board, type Persona, type Square } from '@/types';

type Mode = 'real' | 'rehearse' | 'replay';

/** A tap is ignored for this long after a beat lands, so a double tap cannot skip one. */
const TAP_LOCK_MS = 600;

const THEME: Record<Tone, string> = { cream: '#FDF8F6', paper: '#ECEEF1', night: '#15123F', pink: '#FF3D9A', blue: '#1F3FCC' };

/** Which showing this is, or null when there is nothing to show here. */
function modeFor(params: URLSearchParams, board: Board, me: Persona | null): Mode | null {
  if (params.get('rehearse') === '1') return 'rehearse';
  // A card that has not been given is only on its maker's phone. Watching it there,
  // however they got here, must not count as opening it.
  if (board.released_at === null) return 'rehearse';
  const again = params.get('replay') === '1';
  // Opened already. Without having asked to watch it again, being here means the page was
  // reloaded after the first daub: the card is where they were going.
  if (board.opened_at !== null) return again ? 'replay' : null;
  if (board.given_by !== null) {
    // The card screen asks whose phone it is.
    if (me === null) return null;
    // The giver cannot open their own gift, unless they have handed over their phone.
    if (me === board.given_by) return again ? 'replay' : 'rehearse';
  }
  return 'real';
}

/** Everything the show is made from, taken once when "Open it" is pressed. */
interface ShowData {
  script: Script;
  previous: Board | null;
  previousSquares: Square[];
}

/** If anything in the show throws while drawing, it ends instead of leaving a broken screen. */
class Guard extends Component<{ onError: (error: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function isNewYear(beat: Beat): beat is { kind: 'ball' } | { kind: 'daub' } | { kind: 'envelope' } {
  return beat.kind === 'ball' || beat.kind === 'daub' || beat.kind === 'envelope';
}

function Show({ board: onCard, mode, me }: { board: Board; mode: Mode; me: Persona | null }) {
  // The giver's phone may hold a line that has not got to the card yet, for want of a signal.
  // Played on that phone, the show has it all the same, also when it is watched again before
  // the server has heard of the first time.
  const line = useDraft({ boardId: onCard.id });
  const openedHereOnly = usePrefs((s) => onCard.id in s.openedUnsent);
  const board = useMemo(() => {
    const open = onCard.opened_at !== null && !openedHereOnly;
    const unsent = line && !open && standing(line, storedLine(onCard.dedication ?? '')) !== 'overtaken';
    return unsent ? { ...onCard, dedication: wordsOf(line) } : onCard;
  }, [onCard, line, openedHereOnly]);
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const boards = useCard((s) => s.boards);
  const allSquares = useCard((s) => s.squares);
  const allPhotos = useCard((s) => s.photos);
  const photoUrls = useCard((s) => s.photoUrls);
  const prizes = usePrizes(board.id);
  const squares = useSquares(board.id);
  const sound = usePrefs((s) => s.sound);
  // Somebody else may be holding this phone: it was lent for the show, or it is on the
  // card only because it opened the link, which says who the link was for and not who
  // tapped it. Then the cover offers a way out that leaves the gift unopened.
  const guest = useCard((s) => s.guest);
  const fromLink = useCard((s) => s.personaFromLink);
  const holder = guest ?? fromLink;
  const notYou = mode === 'real' && holder !== null && board.given_by === otherPersona(holder) ? personaName(board, holder) : '';

  // The script follows the data until the show starts, then stops listening: a photo
  // added on the other phone halfway through must not reshuffle the beats.
  const gather = useCallback((): ShowData => {
    const previous = previousBoard(boards, board);
    const previousSquares = squaresOf(allSquares, previous?.id);
    const photos = previous ? allPhotos.filter((p) => p.board_id === previous.id) : [];
    return { previous, previousSquares, script: buildScript({ board, previous, previousSquares, photos, prizes, at: now() }) };
  }, [board, boards, allSquares, allPhotos, prizes]);
  const live = useMemo(gather, [gather]);
  const [frozen, setFrozen] = useState<ShowData | null>(null);
  const { script, previous, previousSquares } = frozen ?? live;
  const skin: Skin = previous ? skinFor(previous) : 'hall';

  const photoPaths = useMemo(() => script.scenes.flatMap((scene) => (scene.photo ? [scene.photo.path] : [])), [script]);
  const assets = useShowAssets(photoPaths, photoUrls);

  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  /** Night has come down over last year's paper, which can now be taken away. */
  const [covered, setCovered] = useState(false);
  const [ground, setGround] = useState<Ground>('night');
  const [said, setSaid] = useState('');
  /** The press that is about to become a tap began when the beat could be left. */
  const pressCounts = useRef(false);
  const landedAt = useRef(performance.now());
  const settleTimer = useRef<ReturnType<typeof setTimeout>>();
  const daubed = useRef(false);
  /** This is the first night itself: the card can offer tonight's photo for the free space. */
  const firstNight = useRef(mode === 'real');
  const gone = useRef(false);
  const goRef = useRef<HTMLButtonElement>(null);

  const beat = script.beats[Math.min(index, script.beats.length - 1)];
  const newYear = isNewYear(beat);
  const tone: Tone = newYear ? ground : skin === '2026' ? 'cream' : 'paper';

  useWakeLock();
  useThemeColor(THEME[tone]);
  useEffect(() => {
    // "Link copied", or the offer to watch this again: not across the first thing they see.
    notify.clear();
    return () => {
      clearTimeout(settleTimer.current);
      fx.clear();
    };
  }, []);

  const leave = useCallback(
    (to: 'card' | 'first-night') => {
      if (gone.current) return;
      gone.current = true;
      if (mode === 'rehearse') {
        const idx = (window.history.state as { idx?: unknown } | null)?.idx;
        if (typeof idx === 'number' && idx > 0) navigate(-1);
        else navigate('/give', { replace: true });
        return;
      }
      leaveCardHere();
      navigate(to === 'first-night' && firstNight.current ? '/?first=1' : '/', { replace: true });
    },
    [mode, navigate],
  );

  /** The two things the real show saves besides the daub. */
  const saveOpened = useCallback(() => {
    if (mode !== 'real') return;
    usePrefs.getState().markOpeningSeen(board.id);
    void useCard.getState().markOpened(board.id);
  }, [board.id, mode]);

  const bail = useCallback(
    (error: unknown) => {
      console.error('[opening] the show stopped early', error);
      // Seen first, so the card cannot send this phone straight back here.
      if (mode === 'real') usePrefs.getState().markOpeningSeen(board.id);
      leave('card');
    },
    [board.id, leave, mode],
  );

  const settle = useCallback(() => {
    clearTimeout(settleTimer.current);
    const wait = Math.max(0, TAP_LOCK_MS - (performance.now() - landedAt.current));
    settleTimer.current = setTimeout(() => setReady(true), wait);
  }, []);

  const goTo = useCallback((next: number) => {
    clearTimeout(settleTimer.current);
    landedAt.current = performance.now();
    setReady(false);
    setIndex(next);
  }, []);

  const advance = useCallback(() => {
    if (!ready || gone.current) return;
    if (index >= script.beats.length - 1) leave('first-night');
    else goTo(index + 1);
  }, [goTo, index, leave, ready, script.beats.length]);

  const open = useCallback(() => {
    unlockAudio();
    // Gathered afresh, because the cover may have been waiting here since the afternoon.
    setFrozen(gather());
    goTo(1);
    // The button that was pressed is about to go; the one at the foot takes over.
    requestAnimationFrame(() => goRef.current?.focus({ preventScroll: true }));
  }, [gather, goTo]);

  const onCover = beat.kind === 'cover';
  const skip = useCallback(() => {
    if (mode === 'real' && !daubed.current && !gone.current) {
      notify.offer('The opening stays in Settings.', 'Watch it', () => navigate('/opening?replay=1'));
    }
    // Nothing has been shown yet: the card stays unopened, for this person's other
    // phone and for whoever is really meant to see it. Only this phone moves on.
    if (onCover) {
      if (mode === 'real') usePrefs.getState().markOpeningSeen(board.id);
      leave('card');
      return;
    }
    saveOpened();
    leave(daubed.current ? 'first-night' : 'card');
  }, [board.id, leave, mode, navigate, onCover, saveOpened]);

  /**
   * "Not Ashley?": out, without opening it. A phone that was lent goes back to its owner. On
   * any other it takes back what the link said and nothing more: a tap by mistake, or in
   * fun, must not turn the phone into the giver's, who can read every surprise.
   */
  const notMe = useCallback(() => {
    if (gone.current || holder === null) return;
    gone.current = true;
    if (guest !== null) {
      useCard.getState().takePhoneBack();
      usePrefs.getState().markOpeningSeen(board.id);
      navigate('/give', { replace: true });
      return;
    }
    useCard
      .getState()
      .setPersona(board.id, null)
      .catch((error: unknown) => notify.error(error));
    // Which asks whose phone it is.
    navigate('/', { replace: true });
  }, [board.id, guest, holder, navigate]);

  const onDaub = useCallback(() => {
    daubed.current = true;
    goRef.current?.focus({ preventScroll: true });
    // Whoever the card was made for can still make the first daub while watching again. A
    // giver who watches it leaves nothing behind.
    const theirs = board.given_by === null || me === otherPersona(board.given_by);
    if (mode === 'rehearse' || (mode === 'replay' && !theirs)) return;
    saveOpened();
    const free = useCard.getState().squares.find((s) => s.board_id === board.id && s.is_free);
    if (!free || free.status === 'completed') return;
    // The free space is the day the card was opened, however much later this is.
    const day = mode === 'replay' && board.opened_at ? toDay(new Date(board.opened_at)) : today();
    firstNight.current = day === today();
    useCard
      .getState()
      .daub(free.id, day)
      .catch((error: unknown) => notify.error(error));
  }, [board.given_by, board.id, board.opened_at, me, mode, saveOpened]);

  const toggleSound = useCallback(() => {
    const on = !usePrefs.getState().sound;
    usePrefs.getState().setSound(on);
    if (on) {
      unlockAudio();
      play('tick');
    }
  }, []);

  const onCovered = useCallback(() => setCovered(true), []);

  return (
    <div
      className="fixed inset-0 select-none overflow-hidden [isolation:isolate]"
      style={{ touchAction: 'manipulation', WebkitTouchCallout: 'none' }}
      onPointerDown={() => {
        pressCounts.current = ready;
      }}
      onClick={() => {
        // A thumb still resting on the middle square after the ink has landed lifts sooner
        // or later, and that is not a tap to go on.
        if (!onCover && pressCounts.current) advance();
      }}
    >
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {said}
      </p>

      <Guard onError={bail}>
        {(!newYear || !covered) && (
          <LastYearAct
            script={script}
            previous={previous}
            previousSquares={previousSquares}
            skin={skin}
            beat={beat}
            typeReady={assets.typeReady}
            canOpen={assets.ready}
            soundNote={sound && mode !== 'replay' && isIos()}
            photoUrls={photoUrls}
            pictures={assets.pictures}
            reduced={reduced}
            onOpen={open}
            onSettled={settle}
            onSay={setSaid}
            onFail={bail}
          />
        )}
        {newYear && (
          <NewYearAct
            board={board}
            squares={squares}
            cast={script.cast}
            middleLine={script.lines.middle}
            envelopeLine={script.lines.envelope}
            beat={beat.kind}
            reduced={reduced}
            onCovered={onCovered}
            onGround={setGround}
            onSettled={settle}
            onSay={setSaid}
            onDaub={onDaub}
            onFail={bail}
          />
        )}
      </Guard>

      <ShowChrome
        ref={goRef}
        tone={tone}
        sound={sound}
        onSound={toggleSound}
        leave={onCover && notYou !== '' ? { label: `Not ${notYou}?`, onLeave: notMe } : { label: 'Skip', onLeave: skip }}
        go={onCover ? null : { ready, onGo: advance }}
      />
    </div>
  );
}

export default function OpeningScreen() {
  const board = useActiveBoard();
  const me = useMyPersona(board?.id);
  const [params] = useSearchParams();
  // Decided once: saving "opened" halfway through must not end the show.
  const [mode] = useState<Mode | null>(() => (board ? modeFor(params, board, me) : null));

  // The opening belongs to a hall card; anything else goes home.
  if (!board || !mode || skinFor(board) !== 'hall') return <Navigate to="/" replace />;
  return <Show key={board.id} board={board} mode={mode} me={me} />;
}
