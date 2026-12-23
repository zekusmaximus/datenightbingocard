// Service worker registration and updates.
//
// A new build reloads the page as soon as its worker takes over (registerType
// "autoUpdate"). The worker also asks open pages whether they handle updates
// themselves (public/sw-takeover.js); answering here stops it from reloading this page
// a second time.
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK = 'DATE_BINGO_UPDATE_CHECK';

export function initPwa(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    if (event.data?.type === UPDATE_CHECK) {
      event.ports[0]?.postMessage({ handlesUpdates: true });
    }
  });

  registerSW({ immediate: true });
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
