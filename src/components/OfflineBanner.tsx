// A slim strip of newsprint pinned to the top of the app, only when the card and the
// server are out of step: no connection, edits waiting to be sent, or a database that
// is behind. Nothing at all when everything is fine.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { offlineNotices } from '@/components/join/offlineNotice';
import { useCard } from '@/stores/card';

/** How long "Couldn't send them yet" stays before the strip goes back to what is waiting. */
const STUCK_MS = 6000;

export function OfflineBanner() {
  const offline = useCard((s) => s.offline);
  const unsent = useCard((s) => s.unsent);
  const schemaReady = useCard((s) => s.schemaReady);
  const { pathname } = useLocation();
  const [sending, setSending] = useState(false);
  // "Send now" was tried and the edits are still here.
  const [stuck, setStuck] = useState(false);
  const strip = useRef<HTMLDivElement>(null);

  const lines = offlineNotices({ offline, unsent, schemaReady });
  // The opening is a show. The strip waits for the card.
  const visible = lines.length > 0 && pathname !== '/opening';

  // The strip sits over the page, so the page is told to start lower rather than lose
  // its masthead: every screen pads its top by --safe-top, and while the strip is up
  // that includes the strip's own height.
  useLayoutEffect(() => {
    const el = strip.current;
    if (!visible || !el) return;
    const root = document.documentElement;
    const reserve = () => root.style.setProperty('--safe-top', `calc(env(safe-area-inset-top, 0px) + ${el.offsetHeight}px)`);
    reserve();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reserve);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--safe-top');
    };
  }, [visible]);

  useEffect(() => {
    if (!stuck) return;
    const timer = window.setTimeout(() => setStuck(false), STUCK_MS);
    return () => window.clearTimeout(timer);
  }, [stuck]);

  if (!visible) return null;

  const sendNow = async () => {
    if (sending) return;
    setSending(true);
    setStuck(false);
    try {
      await useCard.getState().flushOutbox();
      await useCard.getState().refresh({ quiet: true });
    } catch {
      // Neither call is expected to throw; if one does, the edits are still waiting.
    } finally {
      setSending(false);
      // Said here, in the strip, and not in a notice: a notice would land on top of the
      // strip and cover the button it is about.
      if (useCard.getState().unsent > 0) setStuck(true);
    }
  };

  return (
    <div className="no-print pointer-events-none fixed inset-x-0 top-0 z-40">
      {/* The status bar's clock and battery are white: keep hall blue behind them. */}
      <div aria-hidden="true" className="bg-hall" style={{ height: 'env(safe-area-inset-top, 0px)' }} />
      <div ref={strip} role="status" className="paper app-column pointer-events-auto animate-fade-in border-b-2 border-hall px-4">
        {lines.map((line) => (
          <div key={line.key} className="flex min-h-[2.375rem] items-center justify-between gap-3 py-1.5">
            <p className="t-caption min-w-0">
              {line.canSend && stuck ? "Couldn't send them yet. Check your signal and try again." : line.text}
            </p>
            {line.canSend && (
              // Negative margins keep the strip slim while the button stays a full-size target.
              <button
                type="button"
                className="btn btn-plain -my-2 min-w-[4.25rem] flex-none text-[1.0625rem]"
                disabled={sending}
                onClick={() => void sendNow()}
              >
                {sending ? 'Sending' : 'Send now'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
