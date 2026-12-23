// Drawing from the built-in deck of ideas: never one that is already on the card, and
// never the same one twice until every other has had its turn.
import type { CalledIdea } from './IdeaCaller';
import type { Random } from './pick';

const key = (title: string) => title.trim().toLowerCase();

export interface Draw {
  idea: CalledIdea;
  /** Titles shown so far in this run through the deck, including this one. */
  seen: string[];
}

export function drawIdea(
  ideas: readonly CalledIdea[],
  { exclude = [], seen = [], random }: { exclude?: readonly string[]; seen?: readonly string[]; random: Random },
): Draw | null {
  const taken = new Set(exclude.map(key));
  const allowed = ideas.filter((idea) => !taken.has(key(idea.title)));
  if (allowed.length === 0) return null;

  const shown = new Set(seen.map(key));
  let pool = allowed.filter((idea) => !shown.has(key(idea.title)));
  let nextSeen = [...seen];
  if (pool.length === 0) {
    // The deck is spent: shuffle and start again, but not with the idea just shown.
    const last = seen.length > 0 ? key(seen[seen.length - 1]) : null;
    const others = allowed.filter((idea) => key(idea.title) !== last);
    pool = others.length > 0 ? others : allowed;
    nextSeen = [];
  }
  const index = Math.min(Math.floor(Math.max(random(), 0) * pool.length), pool.length - 1);
  const idea = pool[index];
  return { idea, seen: [...nextSeen, idea.title] };
}
