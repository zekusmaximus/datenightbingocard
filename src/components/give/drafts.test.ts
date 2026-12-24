import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataError } from '@/data/errors';
import { leftCodes } from '@/lib/links';
import { notify } from '@/lib/notify';
import { beforeOpened, useCard } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import type { Board, Prize } from '@/types';
import {
  draftKey,
  dropDraft,
  dropDrafts,
  insistOnDraft,
  keepDraft,
  outlived,
  parseDrafts,
  sealDraft,
  sendDraft,
  sendDrafts,
  standing,
  startDrafts,
  wordsOf,
} from './drafts';
import { lookAgain } from './lookAgain';
import { copyText } from './share';

// The real store talks to the database. This one holds the card and nothing else.
vi.mock('@/stores/card', async () => {
  const { create } = await import('zustand');
  return { useCard: create(() => ({})), beforeOpened: vi.fn() };
});
vi.mock('@/lib/notify', () => ({ notify: { error: vi.fn(), ask: vi.fn(), settle: vi.fn(), done: vi.fn() } }));
vi.mock('@/lib/links', () => ({ leftCodes: vi.fn(() => null) }));
vi.mock('./lookAgain', () => ({ lookAgain: vi.fn(async () => true) }));
vi.mock('./share', () => ({ copyText: vi.fn(async () => true) }));

const LINE = { boardId: 'b27' };
const ENVELOPE = { boardId: 'b27', rung: 'full' as const };
const offline = new DataError('offline', 'Check your signal and try again.');

const board = (patch: Partial<Board> = {}) => ({ id: 'b27', given_by: 'b', dedication: null, opened_at: null, ...patch }) as Board;
const envelope = (text: string | null, patch: Partial<Prize> = {}) =>
  ({ board_id: 'b27', rung: 'full', giver: null, text, opened_at: null, ...patch }) as Prize;

/** Lets everything that is under way finish. */
const settled = () => vi.advanceTimersByTimeAsync(0);

const patchBoard = vi.fn(async (_id: string, patch: Partial<Board>) => {
  useCard.setState({ boards: [board(patch)] });
});
const sealPrize = vi.fn(async (_id: string, _rung: string, patch: Partial<Prize>, over: string | null) => {
  if (sentence() !== over) return false;
  useCard.setState({ prizes: [envelope(null, patch)] });
  return true;
});
const line = () => useCard.getState().boards[0]?.dedication ?? null;
const sentence = () => useCard.getState().prizes[0]?.text ?? null;

/** The cards have been fetched again, as they are now or as somebody else has left them. */
const fetchCards = async (found: Partial<ReturnType<typeof useCard.getState>> = {}) => {
  await vi.advanceTimersByTimeAsync(10);
  useCard.setState({ ...found, syncedAt: Date.now() });
  await settled();
};

let stop: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  useCard.setState({ phase: 'ready', guest: null, boards: [board()], prizes: [], syncedAt: 0, patchBoard, sealPrize } as never);
  usePrefs.setState({ openedUnsent: {} });
  stop = startDrafts();
});
afterEach(() => {
  stop();
  dropDrafts('b27');
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('how a draft stands against the card', () => {
  const draft = { text: ' For next year. ', over: ['Old.'] };

  it('is its own as long as nobody else has written there', () => {
    expect(standing(draft, 'Old.')).toBe('mine');
    expect(standing(draft, 'For next year.')).toBe('landed');
    expect(standing(draft, 'From the laptop.')).toBe('overtaken');
    expect(standing(draft, null)).toBe('overtaken');
    expect(standing({ text: '', over: [null, 'Old.'] }, 'Old.')).toBe('mine');
    // A choice is made against certain words, not against whatever comes after them.
    expect(standing({ ...draft, instead: 'From the laptop.' }, 'From the laptop.')).toBe('chosen');
    expect(standing({ ...draft, instead: 'From the laptop.' }, 'Changed once more.')).toBe('overtaken');
  });

  it('compares what the card would hold, not the keys that were pressed', () => {
    expect(wordsOf({ text: '  Two\nlines ' })).toBe('Two\nlines');
    expect(wordsOf({ rung: 'full', text: '  Two\nlines ' })).toBe('Two lines');
    expect(wordsOf({ rung: 'full', text: ' \n ' })).toBeNull();
  });

  it('is over once it can never be sent', () => {
    expect(outlived(LINE, [board()], [])).toBe(false);
    expect(outlived(LINE, [], [])).toBe(true);
    expect(outlived(LINE, [board({ opened_at: '2027-01-01T05:00:00Z' })], [])).toBe(true);
    // Opened on this phone, and the server has not heard of it: it still takes the line.
    expect(outlived(LINE, [board({ opened_at: '2027-01-01T05:00:00Z' })], [], { b27: '2027-01-01T05:00:00Z' })).toBe(false);
    // An envelope is written long after the card was opened, until it is opened itself.
    expect(outlived(ENVELOPE, [board({ opened_at: '2027-01-01T05:00:00Z' })], [envelope('A weekend.')])).toBe(false);
    expect(outlived(ENVELOPE, [board()], [envelope('A weekend.', { opened_at: '2027-02-01T05:00:00Z' })])).toBe(true);
  });

  it('comes back as something that has been waiting, and survives a broken note', () => {
    const saved = JSON.stringify({ b27: { boardId: 'b27', text: 'For next year.', over: [null], due: true, waiting: false }, bad: { text: 3 } });
    expect(parseDrafts(saved)).toEqual({ b27: { boardId: 'b27', text: 'For next year.', over: [null], due: true, waiting: true } });
    expect(parseDrafts(null)).toEqual({});
    expect(parseDrafts('{')).toEqual({});
    expect(draftKey(LINE)).not.toBe(draftKey(ENVELOPE));
  });
});

describe('the line', () => {
  it('is sent once the typing rests, and is not kept any longer', async () => {
    keepDraft(LINE, 'For', null);
    keepDraft(LINE, 'For next year.', null);
    expect(patchBoard).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(patchBoard).toHaveBeenCalledOnce();
    expect(line()).toBe('For next year.');
    expect(await sendDrafts('b27')).toBe(true);
    expect(patchBoard).toHaveBeenCalledOnce();
  });

  it('is kept without a signal, and goes out by itself when the cards can be fetched again', async () => {
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'For next year.', null);
    expect(await sendDraft(LINE)).toBe(false);
    expect(line()).toBeNull();
    expect(notify.error).not.toHaveBeenCalled();
    await fetchCards();
    expect(line()).toBe('For next year.');
    expect(await sendDrafts('b27')).toBe(true);
  });

  it('never replaces a line that was written in another browser meanwhile', async () => {
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'From the phone.', null);
    await sendDraft(LINE);
    await fetchCards({ boards: [board({ dedication: 'From the laptop.' })] });
    expect(line()).toBe('From the laptop.');
    expect(await sendDrafts('b27')).toBe(false);
    // Unless the person says so.
    expect(await insistOnDraft(LINE)).toBe(true);
    expect(line()).toBe('From the phone.');
  });

  it('is held against the card as it is now, not against cards that were on their way already', async () => {
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'From the phone.', null);
    await sendDraft(LINE);
    vi.mocked(lookAgain).mockImplementationOnce(async () => {
      useCard.setState({ boards: [board({ dedication: 'From the laptop.' })] });
      return true;
    });
    // These rows were read before the laptop wrote.
    await fetchCards({ boards: [board()] });
    expect(line()).toBe('From the laptop.');
  });

  it('asks the card first when this phone has not heard from it for a while', async () => {
    useCard.setState({ syncedAt: Date.now() });
    keepDraft(LINE, 'For next', null);
    await sendDraft(LINE);
    expect(lookAgain).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 60_000);
    vi.mocked(lookAgain).mockImplementation(async () => {
      useCard.setState({ boards: [board({ dedication: 'From the laptop.' })], syncedAt: Date.now() });
      return true;
    });
    keepDraft(LINE, 'For next year.', 'For next');
    await sendDraft(LINE);
    vi.mocked(lookAgain).mockImplementation(async () => true);
    expect(line()).toBe('From the laptop.');
  });

  it('that was only emptied gives way to one written in another browser', async () => {
    useCard.setState({ boards: [board({ dedication: 'Old.' })] });
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, '', 'Old.');
    await sendDraft(LINE);
    await fetchCards({ boards: [board({ dedication: 'From the laptop.' })] });
    expect(line()).toBe('From the laptop.');
    expect(await sendDrafts('b27')).toBe(true);
  });

  it('typed on while the first part is on its way follows it', async () => {
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    patchBoard.mockImplementationOnce(async (_id, patch) => {
      useCard.setState({ boards: [board(patch)] });
      await answered;
    });
    keepDraft(LINE, 'For', null);
    const first = sendDraft(LINE);
    await vi.waitFor(() => expect(line()).toBe('For'));
    keepDraft(LINE, 'For next year.', null);
    answer();
    expect(await first).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(line()).toBe('For next year.');
    expect(await sendDrafts('b27')).toBe(true);
  });

  const opened = '2027-01-01T05:00:00Z';
  const refused = new DataError('forbidden', 'That part of the card is kept as it was.', { message: 'The card has been opened: its line stays as it was' });
  /** What was asked about a line that came too late, and the two answers there are. */
  const question = () => {
    expect(notify.ask).toHaveBeenCalledOnce();
    const [, message, choices] = vi.mocked(notify.ask).mock.lastCall!;
    return { message, ...choices };
  };

  it('goes out before a card opened on this phone counts as opened', async () => {
    const before = vi.mocked(beforeOpened).mock.lastCall![0];
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'For next year.', null);
    await sendDraft(LINE);
    // The show has been played here, without a signal.
    usePrefs.setState({ openedUnsent: { b27: opened } });
    await fetchCards({ boards: [board({ opened_at: opened })], phase: 'loading' as never });
    useCard.setState({ phase: 'ready' });
    patchBoard.mockRejectedValueOnce(offline);
    // No way through yet: then nor is the card said to be open.
    expect(await before('b27')).toBe(false);
    expect(await before('b27')).toBe(true);
    expect(line()).toBe('For next year.');
    expect(await sendDrafts('b27')).toBe(true);
    // Nothing is waiting: nothing is sent.
    patchBoard.mockClear();
    expect(await before('b27')).toBe(true);
    expect(patchBoard).not.toHaveBeenCalled();
    expect(notify.ask).not.toHaveBeenCalled();
  });

  it('that the card shows already, but nobody has confirmed, goes out before it counts as opened', async () => {
    const before = vi.mocked(beforeOpened).mock.lastCall![0];
    // The store shows the words before they are sent.
    patchBoard.mockImplementationOnce(async (_id, patch) => {
      useCard.setState({ boards: [board(patch)] });
      throw offline;
    });
    keepDraft(LINE, 'For next year.', null);
    await sendDraft(LINE);
    expect(line()).toBe('For next year.');
    patchBoard.mockClear();
    expect(await before('b27')).toBe(true);
    expect(patchBoard).toHaveBeenCalledOnce();
  });

  it.each<[string, DataError | null]>([
    ['is lost', offline],
    ['is turned down', refused],
    ['gets there in time', null],
  ])('that is on its way when the card is opened elsewhere stays until it is known that it %s', async (end, error) => {
    const phone = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      setItem: (key: string, value: string) => phone.set(key, value),
      removeItem: (key: string) => phone.delete(key),
    });
    const words = `This one ${end}.`;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    patchBoard.mockImplementationOnce(async (_id, patch) => {
      // The store shows the words before they are sent, and takes them back if that fails.
      useCard.setState({ boards: [board(patch)] });
      await answered;
      if (!error) return;
      useCard.setState({ boards: [board({ opened_at: opened })] });
      throw error;
    });
    keepDraft(LINE, words, null);
    const sent = sendDraft(LINE);
    await vi.waitFor(() => expect(line()).toBe(words));
    await fetchCards({ boards: [board({ dedication: words, opened_at: opened })] });
    expect([...phone.values()].join()).toContain(words);
    answer();
    expect(await sent).toBe(error === null);
    await fetchCards();
    if (error) expect(question().description).toBe(`“${words}”`);
    else expect(notify.ask).not.toHaveBeenCalled();
  });

  it('that goes ahead of the opening on this phone is not taken for one the card has', async () => {
    const before = vi.mocked(beforeOpened).mock.lastCall![0];
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'For next year.', null);
    await sendDraft(LINE);
    // It is being sent once more, and that has the cards fetched first.
    let seen = (_heard: boolean) => {};
    vi.mocked(lookAgain).mockReturnValueOnce(new Promise((resolve) => (seen = resolve)));
    const sent = sendDraft(LINE);
    await settled();
    // At this moment the card is opened here. The line goes ahead, and gets lost.
    usePrefs.setState({ openedUnsent: { b27: opened } });
    let lose = () => {};
    patchBoard.mockImplementationOnce((_id, patch) => {
      useCard.setState({ boards: [board({ ...patch, opened_at: opened })] });
      return new Promise((_, reject) => (lose = () => reject(offline)));
    });
    const ahead = before('b27');
    await settled();
    seen(true);
    expect(await sent).toBe(false);
    lose();
    expect(await ahead).toBe(false);
    useCard.setState({ boards: [board({ opened_at: opened })] });
    expect(await before('b27')).toBe(true);
    expect(line()).toBe('For next year.');
  });

  it('that was on its way when the app was closed is not taken for one the card has either', async () => {
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'For next year.', null);
    await sendDraft(LINE);
    stop();
    // The card is kept on this phone as it was last shown, with the words. It has been opened elsewhere.
    useCard.setState({ phase: 'starting', boards: [board({ dedication: 'For next year.', opened_at: opened })] });
    stop = startDrafts();
    useCard.setState({ phase: 'ready' });
    await settled();
    await fetchCards({ boards: [board({ opened_at: opened })] });
    expect(question().description).toBe('“For next year.”');
  });

  it('that comes after the card was opened is not lost without a word', async () => {
    patchBoard.mockRejectedValueOnce(refused);
    keepDraft(LINE, 'Too late.', null);
    expect(await sendDraft(LINE)).toBe(false);
    expect(question()).toMatchObject({ message: 'The card was opened before your line got there.', description: '“Too late.”', act: 'Copy it', end: 'Let it go' });
    // It is not sent again, nor asked about again, and the giving does not wait for it.
    patchBoard.mockClear();
    await fetchCards({ boards: [board({ opened_at: opened })] });
    await fetchCards();
    expect(patchBoard).not.toHaveBeenCalled();
    expect(notify.ask).toHaveBeenCalledOnce();
    expect(await sendDrafts('b27')).toBe(true);
    question().onEnd();
    expect(await sendDraft(LINE)).toBe(true);
  });

  it('that came too late can be copied, and stays when that does not work', async () => {
    patchBoard.mockRejectedValueOnce(offline);
    keepDraft(LINE, 'Late as well.', null);
    await sendDraft(LINE);
    // Not while the other person has this phone in their hands.
    await fetchCards({ boards: [board({ opened_at: opened })], guest: 'a' });
    expect(notify.ask).not.toHaveBeenCalled();
    await fetchCards({ guest: null });
    vi.mocked(copyText).mockResolvedValueOnce(false);
    expect(question().onAct?.()).toBe('stay');
    await settled();
    expect(notify.error).toHaveBeenCalledOnce();
    expect(await sendDraft(LINE)).toBe(false);
    question().onAct?.();
    await settled();
    expect(copyText).toHaveBeenLastCalledWith('Late as well.');
    expect(await sendDraft(LINE)).toBe(true);
  });

  it('is sent when the page goes out of sight, without waiting for the typing to rest', async () => {
    keepDraft(LINE, 'For next year.', null);
    window.dispatchEvent(new Event('pagehide'));
    await settled();
    expect(line()).toBe('For next year.');
  });
});

describe('an envelope', () => {
  it('is not sealed before anybody says so, and is no draft while there is nothing new in it', async () => {
    keepDraft(ENVELOPE, 'A weekend away.', null);
    await vi.advanceTimersByTimeAsync(5000);
    await fetchCards();
    expect(sealPrize).not.toHaveBeenCalled();
    expect(await sealDraft(ENVELOPE)).toBe(true);
    expect(sentence()).toBe('A weekend away.');

    keepDraft(ENVELOPE, 'A weekend away', 'A weekend away.');
    expect(await sendDraft(ENVELOPE)).toBe(false);
    keepDraft(ENVELOPE, ' A weekend  away. ', 'A weekend away.');
    expect(await sendDraft(ENVELOPE)).toBe(true);
  });

  it('is sealed later when there was no signal', async () => {
    vi.mocked(lookAgain).mockResolvedValueOnce(false);
    keepDraft(ENVELOPE, 'A weekend away.', null);
    expect(await sealDraft(ENVELOPE)).toBe(false);
    expect(sealPrize).not.toHaveBeenCalled();
    await fetchCards();
    expect(sentence()).toBe('A weekend away.');
  });

  it('never covers one the other phone has sealed, even when this phone had not heard of it', async () => {
    keepDraft(ENVELOPE, 'A weekend away.', null);
    vi.mocked(lookAgain).mockImplementationOnce(async () => {
      useCard.setState({ prizes: [envelope('A dog.')] });
      return true;
    });
    expect(await sealDraft(ENVELOPE)).toBe(false);
    expect(sentence()).toBe('A dog.');
    expect(await insistOnDraft(ENVELOPE)).toBe(true);
    expect(sentence()).toBe('A weekend away.');
  });

  it('does not cover one that gets there while this one is on its way', async () => {
    keepDraft(ENVELOPE, 'A weekend away.', null);
    sealPrize.mockImplementationOnce(async () => {
      useCard.setState({ prizes: [envelope('A dog.')] });
      return false;
    });
    expect(await sealDraft(ENVELOPE)).toBe(false);
    expect(sentence()).toBe('A dog.');
    // Asked, and answered: now it may.
    expect(await insistOnDraft(ENVELOPE)).toBe(true);
    expect(sentence()).toBe('A weekend away.');
  });

  it('that was chosen over theirs without a signal goes in later, but not over a third one', async () => {
    keepDraft(ENVELOPE, 'A weekend away.', null);
    await fetchCards({ prizes: [envelope('A dog.')] });
    vi.mocked(lookAgain).mockResolvedValueOnce(false);
    expect(await insistOnDraft(ENVELOPE)).toBe(false);
    await fetchCards({ prizes: [envelope('Two dogs.')] });
    expect(sentence()).toBe('Two dogs.');
    await fetchCards({ prizes: [envelope('A dog.')] });
    expect(sentence()).toBe('A weekend away.');
  });

  it('can be left as the other person sealed it', async () => {
    keepDraft(ENVELOPE, 'A weekend away.', null);
    await fetchCards({ prizes: [envelope('A dog.')] });
    dropDraft(ENVELOPE);
    await fetchCards();
    expect(sentence()).toBe('A dog.');
    expect(await sendDraft(ENVELOPE)).toBe(true);
  });
});

describe('off the card', () => {
  it('nothing is left on a phone that was taken off it', async () => {
    vi.mocked(leftCodes).mockReturnValue(['u7c3-j849-jedy-m2dd']);
    keepDraft(LINE, 'For next year.', null);
    keepDraft(ENVELOPE, 'A weekend away.', null);
    useCard.setState({ phase: 'welcome', boards: [], prizes: [] });
    await vi.advanceTimersByTimeAsync(5000);
    expect(patchBoard).not.toHaveBeenCalled();
    expect(await sendDraft(LINE)).toBe(true);
    expect(await sendDraft(ENVELOPE)).toBe(true);
  });

  it('a phone that lost its sign-in keeps the words, and sends them once it is back', async () => {
    vi.mocked(leftCodes).mockReturnValue(null);
    keepDraft(LINE, 'For next year.', null);
    useCard.setState({ phase: 'welcome', boards: [], prizes: [] });
    await vi.advanceTimersByTimeAsync(5000);
    expect(patchBoard).not.toHaveBeenCalled();
    await fetchCards({ phase: 'ready', boards: [board()] });
    expect(line()).toBe('For next year.');
  });
});
