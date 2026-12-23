// Reading the couple-code field on the welcome screen. People type the code, paste the
// code, or paste the whole invitation link; all three have to end up as the same thing.
import { extractCode, spokenCode, type Invitation } from '@/lib/links';

const CODE_LENGTH = 16;

/**
 * What the field shows for what was typed or pasted. A whole code or an invitation
 * link becomes the code in four groups ("u7c3 j849 jedy m2dd"), the way the other
 * phone prints it; a code still being typed is grouped as it grows. Anything else
 * (half a link, a stray sentence) is left alone so the person can see what they pasted.
 */
export function formatCodeField(text: string): string {
  const code = extractCode(text);
  if (code) return spokenCode(code);
  if (/[^A-Za-z0-9\s-]/.test(text)) return text;
  const typed = text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, CODE_LENGTH);
  return typed.replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * An invitation as text. A pasted link can also say whose phone this is (&p=a), which
 * saves asking; a bare code cannot.
 */
export function readInvitationText(text: string): Invitation | null {
  const code = extractCode(text);
  if (!code) return null;
  const who = /[#?&]p=([ab])(?![A-Za-z0-9])/.exec(text)?.[1];
  return { code, persona: who === 'a' || who === 'b' ? who : null };
}

/** Why the field cannot be used as it stands, and what to do about it. */
export function codeProblem(text: string): string {
  if (text.trim() === '') return 'Type the code first, or paste the link your partner sent.';
  return "A couple code has four groups of four. Check it against your partner's phone.";
}
