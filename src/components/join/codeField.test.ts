import { describe, expect, it } from 'vitest';
import { extractCode } from '@/lib/links';
import { codeProblem, formatCodeField, readInvitationText } from './codeField';

const CODE = 'u7c3-j849-jedy-m2dd';
const SPOKEN = 'u7c3 j849 jedy m2dd';

describe('formatCodeField', () => {
  it('groups a code in fours as it is typed', () => {
    expect(formatCodeField('')).toBe('');
    expect(formatCodeField('u')).toBe('u');
    expect(formatCodeField('u7c3')).toBe('u7c3');
    expect(formatCodeField('u7c3j')).toBe('u7c3 j');
    expect(formatCodeField('u7c3 j849 jedy m')).toBe('u7c3 j849 jedy m');
    expect(formatCodeField('u7c3j849jedym2dd')).toBe(SPOKEN);
  });

  it('lets a backspace take the space with it', () => {
    // "u7c3 j" with the j deleted leaves a trailing space, which must not stick.
    expect(formatCodeField('u7c3 ')).toBe('u7c3');
  });

  it('tidies capitals, hyphens and spaces typed by hand', () => {
    expect(formatCodeField('U7C3-J849')).toBe('u7c3 j849');
    expect(formatCodeField('  u7c3   j8')).toBe('u7c3 j8');
  });

  it('never grows past sixteen characters', () => {
    expect(formatCodeField('u7c3j849jedym2ddzzzz')).toBe(SPOKEN);
  });

  it('turns a pasted code or invitation link into the code', () => {
    expect(formatCodeField(CODE)).toBe(SPOKEN);
    expect(formatCodeField(` ${CODE.toUpperCase()} `)).toBe(SPOKEN);
    expect(formatCodeField(`https://example.app/#j=${CODE}&p=a`)).toBe(SPOKEN);
    expect(formatCodeField(`Here you go: https://example.app/?j=${CODE}`)).toBe(SPOKEN);
  });

  it('leaves anything else as it was pasted', () => {
    expect(formatCodeField('https://example.app/')).toBe('https://example.app/');
    expect(formatCodeField('https://example.app/#j=u7c3-j849')).toBe('https://example.app/#j=u7c3-j849');
    expect(formatCodeField("it's on my phone")).toBe("it's on my phone");
  });

  it('always shows something the join button can read back', () => {
    for (const typed of ['u7c3j849jedym2dd', CODE, `https://example.app/#j=${CODE}`]) {
      expect(extractCode(formatCodeField(typed))).toBe(CODE);
    }
  });
});

describe('readInvitationText', () => {
  it('reads whose phone it is from a link', () => {
    expect(readInvitationText(`https://example.app/#j=${CODE}&p=a`)).toEqual({ code: CODE, persona: 'a' });
    expect(readInvitationText(`https://example.app/?p=b&j=${CODE}`)).toEqual({ code: CODE, persona: 'b' });
  });

  it('has no persona for a bare code or a link without one', () => {
    expect(readInvitationText(SPOKEN)).toEqual({ code: CODE, persona: null });
    expect(readInvitationText(`https://example.app/#j=${CODE}`)).toEqual({ code: CODE, persona: null });
    expect(readInvitationText(`https://example.app/#j=${CODE}&p=c`)).toEqual({ code: CODE, persona: null });
    expect(readInvitationText(`https://example.app/#j=${CODE}&p=abc`)).toEqual({ code: CODE, persona: null });
  });

  it('is null when there is no code', () => {
    expect(readInvitationText('')).toBeNull();
    expect(readInvitationText('https://example.app/#p=a')).toBeNull();
  });
});

describe('codeProblem', () => {
  it('asks for a code when the field is empty', () => {
    expect(codeProblem('  ')).toBe('Type the code first, or paste the link your partner sent.');
  });

  it('says what a code looks like when it is not whole', () => {
    expect(codeProblem('u7c3 j849')).toBe("A couple code has four groups of four. Check it against your partner’s phone.");
  });
});
