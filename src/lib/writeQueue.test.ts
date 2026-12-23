import { describe, expect, it } from 'vitest';
import { WriteQueue } from './writeQueue';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('write queue', () => {
  it('sends one request at a time per key and merges what arrives meanwhile', async () => {
    const sent: Array<[string, Record<string, unknown>]> = [];
    let release: (() => void) | null = null;
    const queue = new WriteQueue<Record<string, unknown>, string>(async (key, patch) => {
      sent.push([key, patch]);
      await new Promise<void>((r) => (release = r));
      return `saved ${Object.keys(patch).join('+')}`;
    });

    const first = queue.push('sq1', { title: 'S' });
    const second = queue.push('sq1', { title: 'St' });
    const third = queue.push('sq1', { teaser: 'bring a flask' });
    await tick();
    expect(sent).toEqual([['sq1', { title: 'S' }]]);
    expect(queue.pending('sq1')).toEqual({ title: 'St', teaser: 'bring a flask' });
    expect(queue.busy).toBe(true);

    release!();
    await expect(first).resolves.toBe('saved title');
    await tick();
    // The title edit made half a second before the teaser edit is not lost.
    expect(sent[1]).toEqual(['sq1', { title: 'St', teaser: 'bring a flask' }]);
    release!();
    await expect(second).resolves.toBe('saved title+teaser');
    await expect(third).resolves.toBe('saved title+teaser');
    await queue.idle();
    expect(queue.busy).toBe(false);
    expect(queue.pending('sq1')).toBeNull();
    expect(sent).toHaveLength(2);
  });

  it('keeps keys independent', async () => {
    const order: string[] = [];
    const queue = new WriteQueue<Record<string, unknown>, void>(async (key) => {
      order.push(`start ${key}`);
      await tick(key === 'slow' ? 30 : 1);
      order.push(`end ${key}`);
    });
    await Promise.all([queue.push('slow', { a: 1 }), queue.push('fast', { a: 1 })]);
    expect(order).toEqual(['start slow', 'start fast', 'end fast', 'end slow']);
  });

  it('reports a failure to the writers it carried and keeps going', async () => {
    let calls = 0;
    const queue = new WriteQueue<Record<string, unknown>, number>(async () => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      return calls;
    });
    const failed = queue.push('sq1', { title: 'x' });
    await expect(failed).rejects.toThrow('offline');
    await expect(queue.push('sq1', { title: 'y' })).resolves.toBe(2);
    await queue.idle();
    expect(queue.busy).toBe(false);
  });

  it('later writes to a field replace earlier unsent ones', async () => {
    const sent: Array<Record<string, unknown>> = [];
    let release: (() => void) | null = null;
    const queue = new WriteQueue<Record<string, unknown>, void>(async (_key, patch) => {
      sent.push(patch);
      await new Promise<void>((r) => (release = r));
    });
    void queue.push('sq1', { vibe_rating: 1 });
    void queue.push('sq1', { vibe_rating: 3 });
    void queue.push('sq1', { vibe_rating: 5 });
    await tick();
    release!();
    await tick();
    release!();
    await queue.idle();
    expect(sent).toEqual([{ vibe_rating: 1 }, { vibe_rating: 5 }]);
  });
});
