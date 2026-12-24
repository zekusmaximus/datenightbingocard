import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StashedPhoto } from '@/data/photoStash';
import { FIRST_PAUSE_MS, PhotoQueue, type PhotoQueueOptions, type WaitingPhoto } from './photoQueue';

const photo = (id: string, extra: Partial<StashedPhoto> = {}): StashedPhoto => ({
  id,
  boardId: 'b27',
  squareId: 's1',
  full: new Blob(['full']),
  thumb: new Blob(['t']),
  width: 1200,
  height: 1600,
  addedAt: 1,
  ...extra,
});

/** Lets everything that is already settled run on. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function setUp() {
  const answers: Array<{ id: string; ok: () => Promise<void>; fail: (error: unknown) => Promise<void> }> = [];
  const stashed = new Map<string, StashedPhoto>();
  const seen: { list: WaitingPhoto[]; stored: string[]; refused: string[]; mayGo: (p: StashedPhoto) => boolean } = {
    list: [],
    stored: [],
    refused: [],
    mayGo: () => true,
  };
  const options: PhotoQueueOptions<string> = {
    upload: (p) =>
      new Promise((resolve, reject) => {
        answers.push({
          id: `${p.id}@${p.squareId}`,
          ok: async () => {
            resolve(p.id);
            await settle();
          },
          fail: async (error) => {
            reject(error);
            await settle();
          },
        });
      }),
    onStored: (id, shown) => seen.stored.push(`${id} ${shown.url}`),
    onRefused: (_error, shown) => seen.refused.push(shown.id),
    onChange: (list) => (seen.list = list),
    isRefusal: (error) => error === 'never',
    mayGo: (p) => seen.mayGo(p),
    stash: async (p) => void stashed.set(p.id, p),
    unstash: async (id) => void stashed.delete(id),
    makeUrl: (blob) => `blob:${blob.size}`,
  };
  const queue = new PhotoQueue<string>(options);
  const states = () => seen.list.map((p) => `${p.id} ${p.state}`);
  return { queue, answers, stashed, seen, states, options };
}

describe('photos on their way', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('go one at a time, in the order they were chosen, and are let go once stored', async () => {
    const { queue, answers, stashed, seen, states } = setUp();
    await queue.add(photo('one'));
    await queue.add(photo('two'));
    expect(states()).toEqual(['one sending', 'two sending']);
    expect([...stashed.keys()]).toEqual(['one', 'two']);
    expect(answers.map((a) => a.id)).toEqual(['one@s1']);
    await answers[0].ok();
    expect(answers.map((a) => a.id)).toEqual(['one@s1', 'two@s1']);
    await answers[1].ok();
    expect(seen.stored).toEqual(['one blob:4', 'two blob:4']);
    expect(states()).toEqual([]);
    expect(stashed.size).toBe(0);
  });

  it('wait when there is no way through, and go by themselves after a pause that grows', async () => {
    const { queue, answers, stashed, states } = setUp();
    await queue.add(photo('one'));
    await queue.add(photo('two'));
    await answers[0].fail('no signal');
    expect(states()).toEqual(['one waiting', 'two waiting']);
    // The second one was not even tried.
    expect(answers).toHaveLength(1);
    void queue.send();
    expect(answers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(FIRST_PAUSE_MS);
    expect(answers).toHaveLength(2);
    await answers[1].fail('no signal');
    await vi.advanceTimersByTimeAsync(FIRST_PAUSE_MS);
    expect(answers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(FIRST_PAUSE_MS);
    expect(answers).toHaveLength(3);
    expect(stashed.size).toBe(2);
  });

  it('go at once when somebody asks', async () => {
    const { queue, answers, states } = setUp();
    await queue.add(photo('one'));
    await answers[0].fail('no signal');
    void queue.send(true);
    expect(answers).toHaveLength(2);
    expect(states()).toEqual(['one sending']);
    await answers[1].ok();
    expect(states()).toEqual([]);
    // Nothing is left on the clock.
    await vi.advanceTimersByTimeAsync(FIRST_PAUSE_MS * 4);
    expect(answers).toHaveLength(2);
  });

  it('are given up only when the server will never take them', async () => {
    const { queue, answers, stashed, seen } = setUp();
    await queue.add(photo('one'));
    await queue.add(photo('two'));
    await answers[0].fail('never');
    expect(seen.refused).toEqual(['one']);
    expect([...stashed.keys()]).toEqual(['two']);
    await answers[1].ok();
    expect(seen.stored).toEqual(['two blob:4']);
  });

  it('wait for the idea they belong to, and follow it to another square', async () => {
    const { queue, answers, stashed, seen, states } = setUp();
    seen.mayGo = (p) => p.squareId !== 's1';
    await queue.add(photo('one'));
    await settle();
    expect(answers).toHaveLength(0);
    expect(states()).toEqual(['one waiting']);
    queue.move('s1', 's9');
    await settle();
    expect(stashed.get('one')?.squareId).toBe('s9');
    void queue.send();
    expect(answers.map((a) => a.id)).toEqual(['one@s9']);
  });

  it('come back after the app was closed, in front of new ones, and only once', async () => {
    const { queue, answers, states } = setUp();
    queue.restore([photo('old')]);
    queue.restore([photo('old')]);
    expect(states()).toEqual(['old waiting']);
    void queue.send();
    expect(answers.map((a) => a.id)).toEqual(['old@s1']);
  });

  it('go along with an idea that had moved before they were read back', async () => {
    const { queue, answers, stashed } = setUp();
    queue.restore([photo('one'), photo('two', { squareId: 's2' })], (squareId) => (squareId === 's1' ? 's9' : squareId));
    void queue.send();
    expect(answers.map((a) => a.id)).toEqual(['one@s9']);
    await settle();
    // Written down again, or the next start would look for the first one on its old square.
    expect([...stashed].map(([id, { squareId }]) => `${id}@${squareId}`)).toEqual(['one@s9']);
  });

  it('are shown at once, and crossed off only after the phone has written them down', async () => {
    const { answers, seen, options } = setUp();
    const log: string[] = [];
    let written = () => {};
    const slow = new PhotoQueue<string>({
      ...options,
      stash: () =>
        new Promise((resolve) => {
          written = () => {
            log.push('written');
            resolve();
          };
        }),
      unstash: async () => void log.push('crossed off'),
    });
    let safe = false;
    void slow.add(photo('one')).then(() => (safe = true));
    expect(seen.list.map((p) => p.id)).toEqual(['one']);
    await answers[0].ok();
    expect(seen.stored).toEqual(['one blob:4']);
    expect(safe).toBe(false);
    expect(log).toEqual([]);
    written();
    await settle();
    expect(safe).toBe(true);
    expect(log).toEqual(['written', 'crossed off']);
  });

  it('are forgotten quietly when they are let go of while on their way', async () => {
    const { queue, answers, stashed, seen, states } = setUp();
    await queue.add(photo('one'));
    expect(queue.drop((p) => p.id === 'one').map((p) => p.url)).toEqual(['blob:4']);
    expect(queue.drop((p) => p.id === 'one')).toEqual([]);
    await settle();
    await answers[0].ok();
    expect(seen.stored).toEqual([]);
    expect(states()).toEqual([]);
    expect(stashed.size).toBe(0);
  });
});
