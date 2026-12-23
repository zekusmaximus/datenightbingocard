import { describe, expect, it } from 'vitest';
import { calendarFile, calendarFileName, escapeText, foldLine } from './ics';

const stamp = new Date(Date.UTC(2027, 1, 3, 4, 5, 6));

function lines(file: string | null): string[] {
  expect(file).not.toBeNull();
  return (file ?? '').split('\r\n');
}

describe('calendarFile', () => {
  const file = calendarFile({ uid: 'abc-123', day: '2027-03-06', title: 'Stargazing', description: 'Bring the good thermos', stamp });

  it('is one all-day event that ends the next day', () => {
    expect(lines(file)).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Date Bingo//The caller//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      'UID:abc-123@datebingo',
      'DTSTAMP:20270203T040506Z',
      'DTSTART;VALUE=DATE:20270306',
      'DTEND;VALUE=DATE:20270307',
      'SUMMARY:Stargazing',
      'DESCRIPTION:Bring the good thermos',
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ]);
  });

  it('ends every line with CRLF and has no bare line feeds', () => {
    expect(file).toMatch(/\r\n$/);
    expect((file ?? '').replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('rolls the end over a month, a year and a leap day', () => {
    const end = (day: string) => lines(calendarFile({ uid: 'u', day, title: 't', stamp })).find((l) => l.startsWith('DTEND'));
    expect(end('2027-01-31')).toBe('DTEND;VALUE=DATE:20270201');
    expect(end('2027-12-31')).toBe('DTEND;VALUE=DATE:20280101');
    expect(end('2028-02-28')).toBe('DTEND;VALUE=DATE:20280229');
    expect(end('2028-02-29')).toBe('DTEND;VALUE=DATE:20280301');
  });

  it('leaves the description out when there is no hint', () => {
    for (const description of [undefined, null, '', '   ']) {
      expect(calendarFile({ uid: 'u', day: '2027-03-06', title: 't', description, stamp })).not.toContain('DESCRIPTION');
    }
  });

  it('escapes text', () => {
    const out = lines(calendarFile({ uid: 'u', day: '2027-03-06', title: 'Dinner; dancing, maybe', description: 'Line one\nLine two \\ three', stamp }));
    expect(out).toContain('SUMMARY:Dinner\\; dancing\\, maybe');
    expect(out).toContain('DESCRIPTION:Line one\\nLine two \\\\ three');
  });

  it('keeps the same UID for the same square, and only safe characters in it', () => {
    const a = calendarFile({ uid: '1b2c:3d/4e', day: '2027-03-06', title: 't', stamp });
    const b = calendarFile({ uid: '1b2c:3d/4e', day: '2027-04-01', title: 't', stamp });
    expect(a).toContain('UID:1b2c3d4e@datebingo\r\n');
    expect(b).toContain('UID:1b2c3d4e@datebingo\r\n');
  });

  it('refuses a day that is not a day', () => {
    expect(calendarFile({ uid: 'u', day: '2027-02-30', title: 't', stamp })).toBeNull();
    expect(calendarFile({ uid: 'u', day: 'soon', title: 't', stamp })).toBeNull();
  });

  it('folds long lines at 75 octets and unfolds to the same text', () => {
    const title = 'A very long idea that goes on and on, well past what one line of a calendar file can hold';
    const out = calendarFile({ uid: 'u', day: '2027-03-06', title, stamp }) ?? '';
    const encoder = new TextEncoder();
    for (const line of out.split('\r\n')) expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    expect(out.replace(/\r\n /g, '')).toContain(`SUMMARY:${escapeText(title)}\r\n`);
  });
});

describe('escapeText', () => {
  it('escapes backslashes first, so nothing is escaped twice', () => {
    expect(escapeText('a\\b;c,d')).toBe('a\\\\b\\;c\\,d');
  });

  it('turns every kind of line break into \\n and drops other control characters', () => {
    expect(escapeText('a\r\nb\rc\nd\u0007e\tf')).toBe('a\\nb\\nc\\ndef');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:Stargazing')).toBe('SUMMARY:Stargazing');
    expect(foldLine('x'.repeat(75))).toBe('x'.repeat(75));
  });

  it('continues after a space, counting it', () => {
    expect(foldLine('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
    expect(foldLine('x'.repeat(150))).toBe(`${'x'.repeat(75)}\r\n ${'x'.repeat(74)}\r\n x`);
  });

  it('never splits a character', () => {
    const folded = foldLine(`SUMMARY:${'é'.repeat(60)}${'🎱'.repeat(10)}`);
    const encoder = new TextEncoder();
    for (const part of folded.split('\r\n')) {
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
      expect(part).not.toMatch(/\uFFFD/);
    }
    expect(folded.replace(/\r\n /g, '')).toBe(`SUMMARY:${'é'.repeat(60)}${'🎱'.repeat(10)}`);
  });
});

describe('calendarFileName', () => {
  it('names the file after the day', () => {
    expect(calendarFileName('2027-03-06')).toBe('date-bingo-2027-03-06.ics');
  });
});
