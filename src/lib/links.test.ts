import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLeft,
  clearPendingInvitation,
  extractCode,
  invitationIn,
  invitationLink,
  leftCodes,
  markLeft,
  normalizeCode,
  pendingInvitation,
  readInvitation,
  spokenCode,
  stripInvitation,
  takeInvitationFromAddress,
} from './links';

const CODE = 'u7c3-j849-jedy-m2dd';

describe('couple codes', () => {
  it('accepts sloppy typing', () => {
    expect(normalizeCode(' U7C3 J849 JEDY M2DD ')).toBe(CODE);
    expect(normalizeCode('u7c3j849jedym2dd')).toBe(CODE);
    expect(normalizeCode('u7c3-j849-jedy-m2dd')).toBe(CODE);
  });

  it('rejects things that are not codes', () => {
    expect(normalizeCode('')).toBeNull();
    expect(normalizeCode(null)).toBeNull();
    expect(normalizeCode('u7c3-j849-jedy')).toBeNull();
    expect(normalizeCode('u7c3-j849-jedy-m2dd-extra')).toBeNull();
  });

  it('finds the code in a pasted link', () => {
    expect(extractCode(`https://example.app/#j=${CODE}&p=a`)).toBe(CODE);
    expect(extractCode(`https://example.app/?join=${CODE}`)).toBe(CODE);
    expect(extractCode(`Here you go: https://example.app/#j=${CODE}`)).toBe(CODE);
    expect(extractCode(CODE.toUpperCase())).toBe(CODE);
    expect(extractCode('https://example.app/')).toBeNull();
  });

  it('reads the code aloud in four groups', () => {
    expect(spokenCode(CODE)).toBe('u7c3 j849 jedy m2dd');
  });
});

describe('invitation links', () => {
  it('round-trips code and person through the fragment', () => {
    const link = invitationLink('https://example.app', CODE, 'a');
    expect(link).toBe(`https://example.app/#j=${CODE}&p=a`);
    const url = new URL(link);
    expect(readInvitation(url)).toEqual({ code: CODE, persona: 'a' });
    expect(readInvitation(new URL(invitationLink('https://example.app', CODE)))).toEqual({ code: CODE, persona: null });
  });

  it('reads the installed app start URL too', () => {
    expect(readInvitation(new URL(`https://example.app/?j=${CODE}`))).toEqual({ code: CODE, persona: null });
    expect(readInvitation(new URL(`https://example.app/?join=${CODE}&p=b`))).toEqual({ code: CODE, persona: 'b' });
    expect(readInvitation(new URL('https://example.app/?clock=real'))).toBeNull();
    expect(readInvitation(new URL('https://example.app/#j=nope'))).toBeNull();
  });

  it('removes the code from the address bar and keeps everything else', () => {
    expect(stripInvitation(`https://example.app/#j=${CODE}&p=a`)).toBe('/');
    expect(stripInvitation(`https://example.app/?j=${CODE}&clock=2026-12-31T23:59:00`)).toBe('/?clock=2026-12-31T23%3A59%3A00');
    expect(stripInvitation('https://example.app/keepers?x=1#top')).toBe('/keepers?x=1#top');
    // The update from last year's app adds a word of its own.
    expect(stripInvitation(`https://example.app/?updated=1#j=${CODE}&p=a`)).toBe('/');
  });
});

/** As much of a browser's storage as these helpers use. */
function storage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

/** A tab at this address. Returns what its address bar reads. */
function tabAt(href: string): () => string {
  const url = new URL(href);
  let shown = href;
  vi.stubGlobal('window', {
    location: { hash: url.hash, search: url.search, href },
    history: { state: null, replaceState: (_state: unknown, _title: string, next: string) => (shown = next) },
  });
  return () => shown;
}

describe('an invitation in waiting', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', storage());
    clearPendingInvitation();
  });
  afterEach(() => {
    clearPendingInvitation();
    vi.unstubAllGlobals();
  });

  it('tells a tapped link from the address the Home Screen app starts at', () => {
    expect(invitationIn(new URL(`https://example.app/#j=${CODE}&p=a`))).toEqual({ code: CODE, persona: 'a', from: 'link' });
    expect(invitationIn(new URL(`https://example.app/?j=${CODE}`))).toEqual({ code: CODE, persona: null, from: 'start' });
    expect(invitationIn(new URL(`https://example.app/?j=aaaa-bbbb-cccc-dddd#j=${CODE}`))).toEqual({ code: CODE, persona: null, from: 'link' });
    expect(invitationIn(new URL('https://example.app/keepers'))).toBeNull();
  });

  it('leaves the address and waits until it is cleared', () => {
    const address = tabAt(`https://example.app/#j=${CODE}&p=a`);
    takeInvitationFromAddress();
    expect(address()).toBe('/');
    expect(pendingInvitation()).toEqual({ code: CODE, persona: 'a', from: 'link' });
    expect(pendingInvitation()).toEqual({ code: CODE, persona: 'a', from: 'link' });
    clearPendingInvitation();
    expect(pendingInvitation()).toBeNull();
  });

  it("takes the update's own word out of the address, with or without an invitation", () => {
    const invited = tabAt(`https://example.app/?updated=1#j=${CODE}&p=a`);
    takeInvitationFromAddress();
    expect(invited()).toBe('/');
    expect(pendingInvitation()).toEqual({ code: CODE, persona: 'a', from: 'link' });
    clearPendingInvitation();
    const plain = tabAt('https://example.app/keepers?updated=1#top');
    takeInvitationFromAddress();
    expect(plain()).toBe('/keepers#top');
    expect(pendingInvitation()).toBeNull();
  });

  it('is still there after the page is loaded again', async () => {
    tabAt(`https://example.app/#j=${CODE}&p=b`);
    takeInvitationFromAddress();
    vi.resetModules();
    const reloaded = await import('./links');
    expect(reloaded.pendingInvitation()).toEqual({ code: CODE, persona: 'b', from: 'link' });
  });

  it('ignores something else stored in its place', () => {
    for (const raw of ['not json', '{}', '{"code":"nope"}', 'null']) {
      sessionStorage.setItem('datebingo.invitation', raw);
      expect(pendingInvitation()).toBeNull();
    }
  });

  it('works without storage, for as long as the page lives', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    const address = tabAt(`https://example.app/#j=${CODE}`);
    takeInvitationFromAddress();
    expect(address()).toBe('/');
    expect(pendingInvitation()?.code).toBe(CODE);
  });
});

describe('a phone taken off the card', () => {
  beforeEach(() => vi.stubGlobal('localStorage', storage()));
  afterEach(() => vi.unstubAllGlobals());

  it('remembers which codes it left, until it is let back on', () => {
    expect(leftCodes()).toBeNull();
    markLeft([CODE, 'aaaa-bbbb-cccc-dddd', CODE]);
    expect(leftCodes()).toEqual([CODE, 'aaaa-bbbb-cccc-dddd']);
    clearLeft();
    expect(leftCodes()).toBeNull();
  });

  it('counts as having left even when it knew no codes', () => {
    markLeft([]);
    expect(leftCodes()).toEqual([]);
  });

  it('is not confused by something else stored in its place', () => {
    localStorage.setItem('datebingo.left', '{"a":1}');
    expect(leftCodes()).toEqual([]);
    localStorage.setItem('datebingo.left', 'not json');
    expect(leftCodes()).toBeNull();
  });
});
