import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AsideNotices } from '@/components/AsideNotices';
import { InstallCoach } from '@/components/InstallCoach';
import { OfflineBanner } from '@/components/OfflineBanner';
import { WhoIsHolding } from '@/components/WhoIsHolding';
import { Effects } from '@/components/fx/Effects';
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
  // In the last weeks of a year the ball already shows the year to come.
  const year = now().getMonth() >= 10 ? now().getFullYear() + 1 : now().getFullYear();
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-6 p-8 text-center" role="status">
      <Ball size={84} pink sway>
        {yearDigits(year)}
      </Ball>
      <p className="t-label">
        {message}
        {slow && <span className="t-caption mt-2 block animate-fade-in">The signal is weak. Still trying.</span>}
      </p>
    </div>
  );
}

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
  return (
    <div className="on-blue flex min-h-dvh flex-col items-center justify-center gap-5 p-8 text-center">
      <h1 className="t-title">Can't reach the card</h1>
      <p className="t-body max-w-[30ch]">{message ?? 'Check your connection, then try again.'}</p>
      <button type="button" className="btn btn-paper" disabled={trying} onClick={tryAgain}>
        {trying ? 'Trying' : 'Try again'}
      </button>
    </div>
  );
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
  if (!board) return <Splash />;
  if (skinFor(board) === '2026') return <KeptCardScreen />;
  const decision = openingDecision(board, openingSeen, persona);
  if (decision === 'play') return <Navigate to="/opening" replace />;
  if (decision === 'ask-who') return <WhoseGift board={board} />;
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

function Gate() {
  const phase = useCard((s) => s.phase);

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
