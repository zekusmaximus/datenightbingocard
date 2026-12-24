// Invitation links. The couple code travels in the URL fragment (#j=...), which
// browsers never send to a server, so it stays out of logs. A link can also say which
// of the two people the phone belongs to (&p=a).
//
// The installed app's start URL carries the code as a query (?j=...), because a start
// URL has to survive being stored by the phone's home screen.
import type { Persona } from '@/types';

const CODE_PATTERN = /^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/;

/** Canonical form ("u7c3-j849-jedy-m2dd") of whatever someone typed or pasted, or null. */
export function normalizeCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const raw = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (raw.length !== 16) return null;
  const code = raw.match(/.{4}/g)!.join('-');
  return CODE_PATTERN.test(code) ? code : null;
}

/** Pulls a code out of free text: a bare code, or a whole pasted invitation link. */
export function extractCode(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  const fromLink = /[#?&]j(?:oin)?=([A-Za-z0-9-]{16,19})/.exec(trimmed);
  if (fromLink) return normalizeCode(fromLink[1]);
  return normalizeCode(trimmed);
}

export interface Invitation {
  code: string;
  persona: Persona | null;
}

function parseParams(params: URLSearchParams): Invitation | null {
  const code = normalizeCode(params.get('j') ?? params.get('join'));
  if (!code) return null;
  const p = params.get('p');
  return { code, persona: p === 'a' || p === 'b' ? p : null };
}

/** Reads an invitation from the current URL (fragment first, then query). */
export function readInvitation(location: Pick<Location, 'hash' | 'search'>): Invitation | null {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  return parseParams(new URLSearchParams(hash)) ?? parseParams(new URLSearchParams(location.search));
}

/** What the update from last year's app adds to an address to get it loaded (public/sw-takeover.js). */
const UPDATED = 'updated';

/** The URL without the invitation, so the code does not linger in the address bar or history. */
export function stripInvitation(href: string): string {
  const url = new URL(href);
  for (const key of ['j', 'join', 'p', UPDATED]) url.searchParams.delete(key);
  const hash = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : url.hash);
  if (hash.has('j') || hash.has('join')) url.hash = '';
  return url.pathname + url.search + url.hash;
}

/** A link that signs a phone in and puts it on the card. */
export function invitationLink(origin: string, code: string, persona?: Persona | null): string {
  const params = new URLSearchParams({ j: code });
  if (persona) params.set('p', persona);
  return `${origin}/#${params.toString()}`;
}

/** "u7c3 j849 jedy m2dd": easier to read aloud and to compare between two screens. */
export function spokenCode(code: string): string {
  return code.replaceAll('-', ' ');
}

// ---------------------------------------------------------------- an invitation in waiting
//
// The invitation is taken out of the address before the app draws anything (so the code
// is never in the address bar, the history or a route the app builds later), and kept
// for this tab until a join has gone through. A first try with no signal must not cost
// the person their invitation.

export interface PendingInvitation extends Invitation {
  /** "link": a tapped invitation (#j=). "start": the Home Screen app's own start address (?j=). */
  from: 'link' | 'start';
}

const PENDING_KEY = 'datebingo.invitation';
let waiting: PendingInvitation | null = null;

function readStored(): PendingInvitation | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingInvitation>;
    const code = normalizeCode(parsed.code);
    if (!code) return null;
    return { code, persona: parsed.persona === 'a' || parsed.persona === 'b' ? parsed.persona : null, from: parsed.from === 'start' ? 'start' : 'link' };
  } catch {
    return null;
  }
}

/** Where an invitation in an address came from, or null when the address holds none. */
export function invitationIn(location: Pick<Location, 'hash' | 'search'>): PendingInvitation | null {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash;
  const fromLink = parseParams(new URLSearchParams(hash));
  if (fromLink) return { ...fromLink, from: 'link' };
  const fromStart = parseParams(new URLSearchParams(location.search));
  return fromStart ? { ...fromStart, from: 'start' } : null;
}

/** Call once, before the app renders: moves an invitation from the address into waiting. */
export function takeInvitationFromAddress(): void {
  if (typeof window === 'undefined') return;
  const found = invitationIn(window.location);
  if (found) {
    waiting = found;
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(found));
    } catch {
      // Private browsing without storage: it still waits for as long as the page lives.
    }
  } else if (!new URLSearchParams(window.location.search).has(UPDATED)) return;
  window.history.replaceState(window.history.state, '', stripInvitation(window.location.href));
}

export function pendingInvitation(): PendingInvitation | null {
  if (waiting) return waiting;
  if (typeof sessionStorage === 'undefined') return null;
  waiting = readStored();
  return waiting;
}

export function clearPendingInvitation(): void {
  waiting = null;
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Nothing stored.
  }
}

// ---------------------------------------------------------------- off the card, on purpose
//
// "Take this phone off the card" has to stay true. Two things would otherwise put the
// phone straight back on: the remembering cookie, if it could not be cleared at that
// moment, and a Home Screen app, whose start address carries the code for good. So the
// phone notes which codes it left. An invitation link or a typed code is a new decision
// and clears the note.

const LEFT_KEY = 'datebingo.left';

export function markLeft(codes: readonly string[]): void {
  try {
    localStorage.setItem(LEFT_KEY, JSON.stringify([...new Set(codes)]));
  } catch {
    // Without storage there is nothing to come back from either.
  }
}

/** The codes this phone was taken off, or null if it never was. */
export function leftCodes(): string[] | null {
  try {
    const raw = localStorage.getItem(LEFT_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return null;
  }
}

export function clearLeft(): void {
  try {
    localStorage.removeItem(LEFT_KEY);
  } catch {
    // Nothing stored.
  }
}
