// A first-party, server-set cookie that remembers which card this browser belongs to.
//
// Why: Safari deletes script-writable storage (localStorage, IndexedDB) for a site that
// has not been visited for seven days, which signs the phone out of its anonymous
// account. Cookies set by the server are not covered by that rule, so the app can ask
// this endpoint for the couple code and quietly rejoin instead of showing an empty app.
//
//   GET    /api/session            -> { code, persona }
//   POST   /api/session  {code, persona?}  -> sets the cookie
//   DELETE /api/session            -> clears it
import { normalizeCode } from './_lib/manifest.js';

const COOKIE = 'datebingo_card';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 400;

type Persona = 'a' | 'b';

function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { ...init, headers });
}

/** Writes are only accepted from the app's own pages. */
function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function readCookie(request: Request): { code: string | null; persona: Persona | null } {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== COOKIE) continue;
    let value: string;
    try {
      value = decodeURIComponent(rest.join('='));
    } catch {
      break;
    }
    const [version, code, persona] = value.split('.');
    if (version !== 'v1') break;
    const valid = normalizeCode(code);
    // A cookie that does not hold a well-formed code holds nothing.
    if (!valid) break;
    return { code: valid, persona: persona === 'a' || persona === 'b' ? persona : null };
  }
  return { code: null, persona: null };
}

function cookieHeader(request: Request, value: string, maxAge: number): string {
  const proto = request.headers.get('x-forwarded-proto') ?? new URL(request.url).protocol.replace(':', '');
  const attrs = [`${COOKIE}=${encodeURIComponent(value)}`, 'Path=/api', `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Lax'];
  if (proto === 'https') attrs.push('Secure');
  return attrs.join('; ');
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      return json(readCookie(request));
    }

    if (request.method === 'POST') {
      if (!isSameOrigin(request)) return json({ error: 'Cross-site requests are not accepted.' }, { status: 403 });
      if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
        return json({ error: 'Send JSON.' }, { status: 415 });
      }
      let body: { code?: unknown; persona?: unknown } | null;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'The body is not valid JSON.' }, { status: 400 });
      }
      const code = typeof body?.code === 'string' ? normalizeCode(body.code) : null;
      if (!code) return json({ error: 'That is not a couple code.' }, { status: 400 });
      const persona = body?.persona === 'a' || body?.persona === 'b' ? body.persona : '-';
      return json(
        { code, persona: persona === '-' ? null : persona },
        { headers: { 'Set-Cookie': cookieHeader(request, `v1.${code}.${persona}`, MAX_AGE_SECONDS) } },
      );
    }

    if (request.method === 'DELETE') {
      if (!isSameOrigin(request)) return json({ error: 'Cross-site requests are not accepted.' }, { status: 403 });
      return json({ code: null, persona: null }, { headers: { 'Set-Cookie': cookieHeader(request, '', 0) } });
    }

    return json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'GET, POST, DELETE' } });
  },
};
