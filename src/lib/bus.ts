// A tiny typed event bus. The card store announces what happened ("a square was
// daubed", "a line was finished"); the effects layer (ink, sound, the Bingo moment)
// listens. Keeping them apart means a celebration can never block or break a save.
import type { BingoLine } from './bingo';

export interface CardEvents {
  /** A square was marked done. `by` is "me" for this phone, "them" for the other one. */
  daub: { boardId: string; squareId: string; position: number; by: 'me' | 'them' };
  /** A daub was lifted. */
  lift: { boardId: string; squareId: string; position: number; by: 'me' | 'them' };
  /** One or more lines were finished by the same daub. */
  lines: { boardId: string; lines: BingoLine[]; total: number; by: 'me' | 'them' };
  /** Every square is done. */
  fullHouse: { boardId: string; by: 'me' | 'them' };
  /** A sealed square was opened. */
  unsealed: { boardId: string; squareId: string; by: 'me' | 'them' };
  /** A new idea went to another square, because the one it was written in was taken. */
  ideaMoved: { boardId: string; from: string; to: string };
  /** The caller picked what is up next (or cleared it). */
  upNext: { boardId: string; squareId: string | null; by: 'me' | 'them' };
  /** Things the other person did while this phone was closed. */
  whileAway: { boardId: string; squareIds: string[]; lines: BingoLine[] };
  /** Midnight on New Year's Eve arrived while the app was open. */
  midnight: { year: number };
}

type Handler<T> = (payload: T) => void;

// One set of listeners per event name. The map is loosely typed inside; on() and
// emit() keep the event name and its payload in step for callers.
const handlers = new Map<keyof CardEvents, Set<Handler<never>>>();

export function on<K extends keyof CardEvents>(event: K, handler: Handler<CardEvents[K]>): () => void {
  let set = handlers.get(event);
  if (!set) {
    set = new Set();
    handlers.set(event, set);
  }
  set.add(handler as Handler<never>);
  return () => {
    set.delete(handler as Handler<never>);
  };
}

export function emit<K extends keyof CardEvents>(event: K, payload: CardEvents[K]): void {
  const set = handlers.get(event);
  if (!set) return;
  for (const handler of [...set] as unknown as Array<Handler<CardEvents[K]>>) {
    try {
      handler(payload);
    } catch (error) {
      // A broken listener must not stop the others, or the action that caused the event.
      console.error(`[bus] listener for "${event}" failed`, error);
    }
  }
}
