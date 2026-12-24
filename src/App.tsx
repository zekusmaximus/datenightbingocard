import { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { AsideNotices } from '@/components/AsideNotices';
import { InstallCoach } from '@/components/InstallCoach';
import { OfflineBanner } from '@/components/OfflineBanner';
import { WhoIsHolding } from '@/components/WhoIsHolding';
import { Effects } from '@/components/fx/Effects';
import { startDrafts } from '@/components/give/drafts';
import { Ball } from '@/components/ink/Ball';
import { InkDefs } from '@/components/ink/Blot';
import { Toaster } from '@/components/ui/sonner';
import { startLiveUpdates } from '@/data/live';
import { isSupabaseConfigured } from '@/integrations/supabase/client';
import { yearDigits } from '@/lib/cardCopy';
import { now } from '@/lib/clock';
import { pendingInvitation, takeInvitationFromAddress } from '@/lib/links';
import { openingDecision, skinFor } from '@/lib/skin';
import CardScreen from '@/screens/CardScreen';
import { notify } from '@/lib/notify';
import { useActiveBoard, useCard, useMyPersona } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import type { Board, Persona } from '@/types';

const WelcomeScreen = lazy(() => import('@/screens/WelcomeScreen'));
const OpeningScreen = lazy(() => import('@/screens/OpeningScreen'));
const KeptCardScreen = lazy(() => import('@/screens/KeptCardScreen'));
const KeepersScreen = lazy(() => import('@/screens/KeepersScreen'));
const EnvelopesScreen = lazy(() => import('@/screens/EnvelopesScreen'));
const DealScreen = lazy(() => import('@/screens/DealScreen'));
const GiveScreen = lazy(() => import('@/screens/GiveScreen'));
const SettingsScreen = lazy(() => import('@/screens/SettingsScreen'));
const TicketScreen = lazy(() => import('@/screens/TicketScreen'));

/** How long the splash waits before it says that it has not given up. */
const SAY_TRYING_AFTER_MS = 6000;

/** Shown while the app works out which card this phone belongs to. */
function Splash({ message = 'Finding your card' }: { message?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SAY_TRYING_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center" role="status">
      {/* The year it is, never the one to come: a card for that may still be a secret. */}
      <Ball size={84} pink sway>
        {yearDigits(now().getFullYear())}
      </Ball>
      <p className="t-label">
        {message}
        {slow && <span className="t-caption mt-2 block animate-fade-in font-normal">The signal is weak. Still trying.</span>}
      </p>
    </div>
  );
}

const CHECK_SIGNAL = 'Check your signal and try again.';

/** Full screen and hall blue, for when there is no card to show. */
function CantReach({ body, onTry, trying, back = false }: { body: string; onTry: () => void; trying: boolean; back?: boolean }) {
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-5 p-8 text-center" role="alert">
      <h1 className="t-title">Can’t reach the card</h1>
      <p className="t-body max-w-[30ch]">{body}</p>
      <button type="button" className="btn btn-paper" disabled={trying} onClick={onTry}>
        {trying ? 'Trying' : 'Try again'}
      </button>
      {back && (
        <Link to="/" className="btn btn-plain">
          Back
        </Link>
      )}
    </div>
  );
}

/** The card itself could not be loaded, and this phone has no copy of it. */
function LoadError() {
  const message = useCard((s) => s.errorMessage);
  const [trying, setTrying] = useState(false);
  const tryAgain = () => {
    setTrying(true);
    void useCard
      .getState()
      .start()
      .finally(() => setTrying(false));
  };
  // The heading has said the first half of it already.
  const body = !message || message.endsWith(CHECK_SIGNAL) ? CHECK_SIGNAL : message;
  return <CantReach body={body} onTry={tryAgain} trying={trying} />;
}

/** A connection can look fine and pass nothing. After this long the button can be pressed again. */
const FETCH_LIMIT_MS = 15_000;

/**
 * The page and every file it has asked for so far, once more. Safari takes a file whose
 * download was cut off for broken, across reloads too, until it has been fetched anew.
 */
async function fetchAgain(): Promise<void> {
  const files = [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"], link[rel="preload"], link[rel="stylesheet"]')];
  const answers = [fetch('/', { cache: 'no-store' }), ...files.map(({ href }) => fetch(href))];
  // To the last byte: an answer that breaks off halfway is what may have happened before.
  await Promise.all(answers.map(async (answer) => (await answer).blob()));
}

/** A screen whose code could not be fetched, or that broke while it was being drawn. */
function ScreenError() {
  const { pathname, search } = useLocation();
  const [trying, setTrying] = useState(false);

  // Only loading the page again helps. Not before everything can be had: without a signal
  // the page that is left would be gone too, with nothing to press.
  const tryAgain = useCallback(async () => {
    setTrying(true);
    try {
      await Promise.race([fetchAgain(), new Promise((_, giveUp) => setTimeout(giveUp, FETCH_LIMIT_MS))]);
      window.location.reload();
    } catch {
      setTrying(false);
    }
  }, []);

  // Out of signal when it happened: once it is back, that was probably all.
  useEffect(() => {
    if (navigator.onLine) return;
    const online = () => void tryAgain();
    window.addEventListener('online', online, { once: true });
    return () => window.removeEventListener('online', online);
  }, [tryAgain]);

  // Until a present has been opened, the start page leads straight to its opening again.
  const back = pathname !== '/' && pathname + search !== '/opening';
  return <CantReach body={`This page didn’t open. ${CHECK_SIGNAL}`} onTry={() => void tryAgain()} trying={trying} back={back} />;
}

/** Catches a screen that cannot be shown. Another address is another screen, and gets its own chance. */
class ScreenBoundary extends Component<{ at: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before: { at: string }) {
    if (this.state.failed && before.at !== this.props.at) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? <ScreenError /> : this.props.children;
  }
}

function ConfigMissing() {
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="t-title">This build has no database settings</h1>
      <p className="t-body max-w-[34ch]">
        Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example), then build again.
      </p>
    </div>
  );
}

/**
 * A card that was made as a gift has arrived on a phone that has not said whose it is.
 * The opening is for the person it was made for, so ask before showing anything.
 */
function WhoseGift({ board }: { board: Board }) {
  const choose = async (persona: Persona) => {
    // The giver's own phone goes straight to the card.
    if (persona === board.given_by) usePrefs.getState().markOpeningSeen(board.id);
    try {
      await useCard.getState().setPersona(board.id, persona);
    } catch (error) {
      notify.error(error);
    }
  };
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center">
      <Ball size={72} pink sway />
      <h1 className="t-title">Whose phone is this?</h1>
      <div className="flex w-full max-w-[320px] flex-col gap-3">
        <button type="button" className="btn btn-paper btn-block" onClick={() => void choose('a')}>
          {board.person_a}
        </button>
        <button type="button" className="btn btn-paper btn-block" onClick={() => void choose('b')}>
          {board.person_b}
        </button>
      </div>
    </div>
  );
}

/** The card on the home route: last year's look for a 2026 card, the hall sheet from 2027. */
function Home() {
  const board = useActiveBoard();
  const openingSeen = usePrefs((s) => s.openingSeen);
  const persona = useMyPersona(board?.id);
  const settling = useCard((s) => s.settling);
  if (!board) return <Splash />;
  if (skinFor(board) === '2026') return <KeptCardScreen />;
  const decision = openingDecision(board, openingSeen, persona);
  if (decision === 'play') return <Navigate to="/opening" replace />;
  // Not while the cards are still on their way: the link, or the card itself, may say it.
  if (decision === 'ask-who') return settling ? <Splash message="One moment" /> : <WhoseGift board={board} />;
  return <CardScreen board={board} />;
}

/** Links from the 2026 app pointed at /idea/<square id>, whichever card that square is on. */
function OldIdeaLink() {
  const { id } = useParams();
  const active = useActiveBoard();
  const square = useCard((s) => s.squares.find((candidate) => candidate.id === id));
  if (!square) return <Navigate to="/" replace />;
  return <Navigate to={square.board_id === active?.id ? `/?sq=${square.id}` : `/kept/${square.board_id}?sq=${square.id}`} replace />;
}

function Screens() {
  const phase = useCard((s) => s.phase);

  if (phase === 'starting') return <Splash />;
  if (phase === 'error') return <LoadError />;
  if (phase === 'welcome') {
    return (
      <Suspense fallback={<Splash message="One moment" />}>
        <WelcomeScreen />
      </Suspense>
    );
  }

  return (
    <>
      <Suspense fallback={<Splash message="One moment" />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/opening" element={<OpeningScreen />} />
          <Route path="/kept/:boardId" element={<KeptCardScreen />} />
          <Route path="/keepers" element={<KeepersScreen />} />
          <Route path="/envelopes" element={<EnvelopesScreen />} />
          <Route path="/deal" element={<DealScreen />} />
          <Route path="/give" element={<GiveScreen />} />
          <Route path="/ticket" element={<TicketScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/idea/:id" element={<OldIdeaLink />} />
          <Route path="/memory-book" element={<Navigate to="/keepers" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <WhoIsHolding />
      <OfflineBanner />
      <InstallCoach />
      <AsideNotices />
      <Effects />
    </>
  );
}

function Gate() {
  const phase = useCard((s) => s.phase);
  const { pathname } = useLocation();
  const goingBack = useNavigationType() === 'POP';

  // A screen begins at its top, however far down the one before it was. Going back is left to
  // the browser, which knows the place.
  const shown = useRef(pathname);
  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    if (!goingBack) window.scrollTo(0, 0);
  }, [pathname, goingBack]);

  // Before the first cards arrive: that they have is what sends the words still waiting.
  useEffect(() => startDrafts(), []);

  useEffect(() => {
    void useCard.getState().start();
    // An invitation opened in a tab where the app is already running changes the address
    // and nothing else: no page loads, so nobody would read it.
    const onHashChange = () => {
      takeInvitationFromAddress();
      if (pendingInvitation()) void useCard.getState().start();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (phase === 'ready') startLiveUpdates();
  }, [phase]);

  return (
    <ScreenBoundary at={pathname}>
      <Screens />
    </ScreenBoundary>
  );
}

const App = () => {
  if (!isSupabaseConfigured) return <ConfigMissing />;
  return (
    <BrowserRouter>
      <InkDefs />
      <Gate />
      <Toaster />
    </BrowserRouter>
  );
};

export default App;
