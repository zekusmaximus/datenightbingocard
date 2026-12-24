// "Keep this card on your Home Screen": one suggestion per phone, made once the card
// has been on screen for a while. Safari forgets a site's sign-in after seven days
// without a visit; an app on the Home Screen is not affected.
import { useEffect, useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Ball } from '@/components/ink/Ball';
import { COACH_WAIT_MS, coachKind, joinAwareManifest } from '@/components/join/installCoach';
import { promptInstall, useCanPromptInstall } from '@/components/join/installPrompt';
import { isIos, isStandalone } from '@/pwa';
import { useActiveBoard, useCard } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';

export function InstallCoach() {
  const titleId = useId();
  const phase = useCard((s) => s.phase);
  const board = useActiveBoard();
  const boardId = board?.id ?? null;
  const openingSeen = usePrefs((s) => (boardId ? s.openingSeen[boardId] === true : false));
  const dismissed = usePrefs((s) => s.installCoachDismissed);
  const canPrompt = useCanPromptInstall();
  const { pathname, search } = useLocation();
  const [device] = useState(() => ({ ios: isIos(), standalone: isStandalone() }));

  const ready = phase === 'ready';
  const code = ready && board ? board.couple_code : null;

  // On an iPhone the installed app starts with empty storage. This manifest carries the
  // couple code, for a browser that reads it at the moment of adding. Safari does not: it
  // keeps the one it read as the page loaded. There the cookie behind /api/session has to
  // bring the card back.
  useEffect(() => {
    if (!device.ios || device.standalone || !code) return;
    const link = document.getElementById('app-manifest');
    const plain = link?.getAttribute('href');
    if (!link || !plain) return;
    link.setAttribute('href', joinAwareManifest(code));
    return () => link.setAttribute('href', plain);
  }, [device, code]);

  // Twenty seconds from the first time the card is on screen, wherever they go meanwhile.
  const cardShowing = ready && board !== null && openingSeen && pathname === '/';
  const [cardSeen, setCardSeen] = useState(false);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (cardShowing) setCardSeen(true);
  }, [cardShowing]);
  useEffect(() => {
    if (!cardSeen || dismissed || device.standalone) return;
    const timer = window.setTimeout(() => setWaited(true), COACH_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [cardSeen, dismissed, device]);

  const kind = coachKind({
    ready,
    hasCard: board !== null,
    openingSeen,
    dismissed,
    standalone: device.standalone,
    ios: device.ios,
    canPrompt,
    pathname,
    search,
    waited,
  });
  if (!kind) return null;

  const dismiss = () => usePrefs.getState().dismissInstallCoach();
  const install = async () => {
    // Either answer settles it: the suggestion is made once per phone.
    dismiss();
    try {
      await promptInstall();
    } catch {
      // The browser withdrew its offer. Its own menu can still install the app.
    }
  };

  return (
    <aside
      aria-labelledby={titleId}
      className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3"
      style={{ paddingBottom: 'calc(0.75rem + var(--safe-bottom))' }}
    >
      <div role="status" className="paper pointer-events-auto mx-auto max-w-[436px] animate-fade-in border-2 border-hall px-4 pb-2 pt-3">
        <div className="flex items-start gap-3">
          {/* The app's icon, drawn small: the ball on hall blue. */}
          <span aria-hidden="true" className="flex h-12 w-12 flex-none items-center justify-center bg-hall">
            <Ball size={28} pink />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="t-label">
              Keep this card on your Home Screen
            </h2>
            <p className="t-caption mt-1">
              {kind === 'ios' && "In Safari's menu tap Share, then Add to Home Screen. "}
              The card stays signed in there.
            </p>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-end gap-3">
          {kind === 'prompt' && (
            <button type="button" className="btn btn-plain text-[1.0625rem]" onClick={dismiss}>
              Not now
            </button>
          )}
          <button type="button" className="btn btn-printed btn-small min-h-11" onClick={kind === 'ios' ? dismiss : () => void install()}>
            {kind === 'ios' ? 'Got it' : 'Install'}
          </button>
        </div>
      </div>
    </aside>
  );
}
