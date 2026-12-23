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
