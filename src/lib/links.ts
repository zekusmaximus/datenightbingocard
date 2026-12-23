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

/** The URL without the invitation, so the code does not linger in the address bar or history. */
export function stripInvitation(href: string): string {
  const url = new URL(href);
  for (const key of ['j', 'join', 'p']) url.searchParams.delete(key);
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
