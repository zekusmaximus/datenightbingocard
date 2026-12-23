// One place that answers "what time is it?", so the New Year's Eve behaviour can be
// rehearsed. Opening the app with ?clock=2026-12-31T23:59:40 pretends that is the
// current local time (and keeps ticking from there) for that tab.

let offsetMs = 0;

const STORAGE_KEY = 'datebingo.clock';

function parseLocal(value: string): number | null {
  // A value without a zone is read as local time, which is what "midnight" means here.
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Call once at startup. */
export function initClock(search: string = typeof window === 'undefined' ? '' : window.location.search): void {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(search);
  const fromUrl = params.get('clock');
  try {
    if (fromUrl === 'real' || fromUrl === '') {
      window.sessionStorage.removeItem(STORAGE_KEY);
      offsetMs = 0;
      return;
    }
    if (fromUrl) {
      const target = parseLocal(fromUrl);
      if (target !== null) {
        offsetMs = target - Date.now();
        window.sessionStorage.setItem(STORAGE_KEY, String(offsetMs));
        return;
      }
    }
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    if (saved !== null && Number.isFinite(Number(saved))) offsetMs = Number(saved);
  } catch {
    // Storage can be unavailable (private mode); the real clock is the fallback.
  }
}

/** Current time, honouring a rehearsal clock if one is set. */
export function now(): Date {
  return new Date(Date.now() + offsetMs);
}

export function nowMs(): number {
  return Date.now() + offsetMs;
}

export function isRehearsalClock(): boolean {
  return offsetMs !== 0;
}

/** For tests. */
export function setClockOffset(ms: number): void {
  offsetMs = ms;
}
