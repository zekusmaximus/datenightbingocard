import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** False when the build was made without the two Supabase settings (see .env.example). */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

/**
 * A connection can look fine and pass nothing (a lift, a train, hotel wifi before the
 * sign-in page). Left alone, such a request never ends and the app waits on it for
 * ever; given a limit, it fails like any other lost connection and the app falls back
 * to what it has. Uploads get longer: a photo on a slow line is slow, not stuck.
 */
const REQUEST_LIMIT_MS = 15_000;
const UPLOAD_LIMIT_MS = 120_000;

async function fetchWithLimit(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init.method ?? 'GET').toUpperCase();
  // Asking for the links to the photos is a POST to the same place, and the card waits for it.
  const upload =
    url.includes('/storage/v1/object') && !url.includes('/storage/v1/object/sign') && method !== 'GET' && method !== 'HEAD' && method !== 'DELETE';
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('The server took too long to answer.', 'TimeoutError')),
    upload ? UPLOAD_LIMIT_MS : REQUEST_LIMIT_MS,
  );
  const outer = init.signal;
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason);
    else outer.addEventListener('abort', () => controller.abort(outer.reason), { once: true });
  }
  const answer = await fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
  return isRenewal(url) && (answer.status === 429 || answer.status >= 500) ? new Response(null, { status: 503 }) : answer;
}

/**
 * The sign-in is renewed every hour. supabase-js tries again later when the server cannot
 * be reached, which to it means an answer of 502, 503 or 504. Any other error it takes for a
 * no and throws the sign-in away, and with it the phone's place on the card. A server that
 * is busy or having a bad minute has not said no.
 */
function isRenewal(url: string): boolean {
  return url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token');
}

/**
 * Where the sign-in is kept on this phone. This is supabase-js's own default, spelled
 * out so that signing out can clear it even when the server cannot be told (and so that
 * phones signed in by the 2026 app stay signed in).
 */
export const AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://127.0.0.1:54321').hostname.split('.')[0]}-auth-token`;

// Import the client like this:
// import { supabase } from "@/integrations/supabase/client";
export const supabase = createClient<Database>(
  SUPABASE_URL || 'http://127.0.0.1:54321',
  SUPABASE_PUBLISHABLE_KEY || 'missing-key',
  {
    auth: {
      storage: localStorage,
      storageKey: AUTH_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
      // The app reads invitation links from the URL itself; nothing in it is an auth callback.
      detectSessionInUrl: false,
    },
    global: { fetch: fetchWithLimit },
  },
);
