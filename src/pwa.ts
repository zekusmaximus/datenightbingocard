// Service worker registration and updates.
//
// A new build takes over as soon as it is installed, and the page then has to load
// again to run it. When that happens is this file's business: never in the middle of the
// opening, never while someone is typing or has a square open. It waits for a moment
// when nothing would be lost (the app in the background, or the card at rest).
//
// The worker also asks open pages whether they handle updates themselves
// (public/sw-takeover.js). Answering here stops it from reloading this page itself; only
// last year's build, which cannot answer, is reloaded from there.
import { Workbox } from 'workbox-window';

const UPDATE_CHECK = 'DATE_BINGO_UPDATE_CHECK';

/** True while loading the page again would interrupt or lose something. */
export function busyNow(doc: Pick<Document, 'visibilityState' | 'activeElement' | 'querySelector'>, pathname: string): boolean {
  // Nobody is looking: the best moment there is.
  if (doc.visibilityState === 'hidden') return false;
  // The opening plays once.
  if (pathname.startsWith('/opening')) return true;
  const el = doc.activeElement as (Element & { isContentEditable?: boolean }) | null;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable === true)) return true;
  // A sheet is open over the card (a square, a confirmation, the caller).
  return doc.querySelector('[role="dialog"], [data-moment]') !== null;
}

let reloadWanted = false;

function reloadWhenNothingIsLost(): void {
  if (reloadWanted) return;
  reloadWanted = true;
  const attempt = () => {
    if (busyNow(document, window.location.pathname)) return;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', attempt);
    window.location.reload();
  };
  const timer = window.setInterval(attempt, 2500);
  document.addEventListener('visibilitychange', attempt);
  attempt();
}

export function initPwa(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    if (event.data?.type === UPDATE_CHECK) {
      event.ports[0]?.postMessage({ handlesUpdates: true });
    }
  });

  // The development server has no worker to register.
  if (import.meta.env.DEV) return;

  const worker = new Workbox('/sw.js', { scope: '/' });
  worker.addEventListener('activated', (event) => {
    // A first install has nothing newer to show; an update does.
    if (event.isUpdate || event.isExternal) reloadWhenNothingIsLost();
  });
  void worker.register({ immediate: true }).catch(() => {
    // No worker (private browsing, an old browser): the app works without one.
  });
}

/**
 * A screen's code is fetched the first time the screen is opened. If a new version was
 * deployed while this page was open, the old file is gone and that fetch fails; loading
 * the page again brings the new version with it. Once per page load, so a real outage
 * cannot turn into a reload loop.
 */
export function reloadOnStaleCode(): void {
  if (typeof window === 'undefined') return;
  const KEY = 'datebingo.reloadedForCode';
  window.addEventListener('vite:preloadError', (event) => {
    let already = false;
    try {
      already = sessionStorage.getItem(KEY) === '1';
      sessionStorage.setItem(KEY, '1');
    } catch {
      // No session storage: still worth one try.
    }
    if (already || !navigator.onLine) return;
    event.preventDefault();
    window.location.reload();
  });
  // A page that has stayed up for a while has earned another try later.
  window.setTimeout(() => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing to clear.
    }
  }, 60_000);
}

/** True when the app runs from the home screen rather than in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

/** iPhone or iPad, including iPadOS that reports itself as a Mac. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}
