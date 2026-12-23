// Ordered, merged writes.
//
// Typing into a form produces a burst of small saves for the same row. Sent as they
// come, two requests can pass each other on a bad connection and the older value wins;
// sent one field at a time through a single debounce, the earlier field is dropped (the
// 2026 app lost a title this way if the teaser was edited within half a second).
//
// A WriteQueue keeps one request in flight per key. Patches that arrive meanwhile are
// merged, newest value per field, and sent as one request when the current one returns.

export type Patch = Record<string, unknown>;

interface Waiter<R> {
  resolve: (value: R) => void;
  reject: (error: unknown) => void;
}

interface Slot<P, R> {
  inFlight: boolean;
  queued: P | null;
  waiters: Array<Waiter<R>>;
}

export class WriteQueue<P extends Patch, R> {
  private slots = new Map<string, Slot<P, R>>();

  constructor(private readonly send: (key: string, patch: P) => Promise<R>) {}

  /** Resolves with the server's answer to the request that carried this patch. */
  push(key: string, patch: P): Promise<R> {
    let slot = this.slots.get(key);
    if (!slot) {
      slot = { inFlight: false, queued: null, waiters: [] };
      this.slots.set(key, slot);
    }
    slot.queued = { ...(slot.queued ?? {}), ...patch } as P;
    const promise = new Promise<R>((resolve, reject) => slot!.waiters.push({ resolve, reject }));
    if (!slot.inFlight) void this.flush(key, slot);
    return promise;
  }

  /** Fields waiting to be sent or still on their way, per key: the phone's newest word. */
  pending(key: string): P | null {
    const slot = this.slots.get(key);
    if (!slot) return null;
    const merged = { ...(this.sending.get(key) ?? {}), ...(slot.queued ?? {}) } as P;
    return Object.keys(merged).length > 0 ? merged : null;
  }

  /** True while anything is unsent or in flight. */
  get busy(): boolean {
    for (const slot of this.slots.values()) {
      if (slot.inFlight || slot.queued) return true;
    }
    return false;
  }

  /** Resolves when every queued write has been answered (or has failed). */
  async idle(): Promise<void> {
    while (this.busy) {
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  private sending = new Map<string, P>();

  private async flush(key: string, slot: Slot<P, R>): Promise<void> {
    while (slot.queued) {
      const patch = slot.queued;
      const waiters = slot.waiters;
      slot.queued = null;
      slot.waiters = [];
      slot.inFlight = true;
      this.sending.set(key, patch);
      try {
        const result = await this.send(key, patch);
        for (const w of waiters) w.resolve(result);
      } catch (error) {
        for (const w of waiters) w.reject(error);
      } finally {
        this.sending.delete(key);
        slot.inFlight = false;
      }
    }
    if (!slot.queued && !slot.inFlight) this.slots.delete(key);
  }
}
