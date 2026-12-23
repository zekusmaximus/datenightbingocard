import { describe, expect, it } from 'vitest';
import { extractCode, invitationLink, normalizeCode, readInvitation, spokenCode, stripInvitation } from './links';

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
  });
});
