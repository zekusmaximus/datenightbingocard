// Finding one's way around the couple's cards: which years belong together, which
// card to show, and who this phone is. Pure functions over what the server returned.
import type { Board, Member, Persona, Photo, Square } from '@/types';

/** The chain of years a card belongs to, oldest first. */
export function lineageOf(boards: readonly Board[], boardId: string): Board[] {
  const byId = new Map(boards.map((b) => [b.id, b]));
  const start = byId.get(boardId);
  if (!start) return [];

  // Walk back to the first year this phone can see...
  let root = start;
  const seen = new Set<string>([root.id]);
  while (root.previous_board_id) {
    const previous = byId.get(root.previous_board_id);
    if (!previous || seen.has(previous.id)) break;
    seen.add(previous.id);
    root = previous;
  }
  // ...then forward through each successor.
  const chain = [root];
  const used = new Set<string>([root.id]);
  for (;;) {
    const tail = chain[chain.length - 1];
    const next = boards.find((b) => b.previous_board_id === tail.id && !used.has(b.id));
    if (!next) break;
    used.add(next.id);
    chain.push(next);
  }
  return chain;
}

/** All chains, each oldest first. */
export function lineages(boards: readonly Board[]): Board[][] {
  const assigned = new Set<string>();
  const result: Board[][] = [];
  for (const board of boards) {
    if (assigned.has(board.id)) continue;
    const chain = lineageOf(boards, board.id);
    for (const b of chain) assigned.add(b.id);
    result.push(chain);
  }
  return result;
}

function writtenCount(squares: readonly Square[], boardIds: ReadonlySet<string>): number {
  let n = 0;
  for (const s of squares) {
    if (!boardIds.has(s.board_id) || s.is_free) continue;
    if (s.status !== 'empty' || (s.title ?? '').trim() !== '') n += 1;
  }
  return n;
}

/**
 * The couple's real cards. A phone can also be on a stray card someone started by
 * mistake when the app looked empty; the chain with the most written on it wins, with
 * the newer one breaking ties.
 */
export function mainLineage(boards: readonly Board[], squares: readonly Square[]): Board[] {
  const all = lineages(boards);
  if (all.length === 0) return [];
  let best = all[0];
  let bestScore = -1;
  let bestCreated = '';
  for (const chain of all) {
    const ids = new Set(chain.map((b) => b.id));
    // Their words decide: the cards with the most written on them are the couple's real
    // ones. Years only break a tie (so a stray card that somebody started a next year
    // from never outranks the card with their dates on it).
    const score = writtenCount(squares, ids) * 1000 + (chain.length - 1);
    const created = chain[chain.length - 1].created_at;
    if (score > bestScore || (score === bestScore && created > bestCreated)) {
      best = chain;
      bestScore = score;
      bestCreated = created;
    }
  }
  return best;
}

/** The card to open on: the remembered one if it is still there, otherwise the newest year. */
export function pickActiveBoard(
  boards: readonly Board[],
  squares: readonly Square[],
  rememberedId: string | null,
): Board | null {
  const chain = mainLineage(boards, squares);
  if (chain.length === 0) return null;
  const remembered = rememberedId ? chain.find((b) => b.id === rememberedId) : undefined;
  return remembered ?? chain[chain.length - 1];
}

/** "Card no. 2": how many years the couple has been playing, counting this card. */
export function cardNumber(boards: readonly Board[], board: Board): number {
  const chain = lineageOf(boards, board.id);
  const index = chain.findIndex((b) => b.id === board.id);
  return index < 0 ? 1 : index + 1;
}

export function previousBoard(boards: readonly Board[], board: Board | null | undefined): Board | null {
  if (!board?.previous_board_id) return null;
  return boards.find((b) => b.id === board.previous_board_id) ?? null;
}

export function nextBoard(boards: readonly Board[], board: Board | null | undefined): Board | null {
  if (!board) return null;
  return boards.find((b) => b.previous_board_id === board.id) ?? null;
}

/**
 * The card whose code may be read out or sent: this one, or while it is still being
 * prepared the last one before it that both of them have. A code leads straight onto its
 * card, so the code of a gift nobody has been given yet would give all of it away.
 */
export function cardToJoin(boards: readonly Board[], board: Board): Board | null {
  const chain = lineageOf(boards, board.id);
  const upToHere = chain.slice(0, chain.findIndex((b) => b.id === board.id) + 1);
  return upToHere.reverse().find((b) => b.released_at !== null) ?? null;
}

/** True while one person is still preparing the card as a gift. */
export function isBeingPrepared(board: Pick<Board, 'released_at'> | null | undefined): boolean {
  return Boolean(board) && board!.released_at === null;
}

export function squaresOf(squares: readonly Square[], boardId: string | null | undefined): Square[] {
  if (!boardId) return [];
  return squares.filter((s) => s.board_id === boardId).sort((a, b) => a.position - b.position);
}

export function photosOf(photos: readonly Photo[], squareId: string | null | undefined): Photo[] {
  if (!squareId) return [];
  return photos.filter((p) => p.square_id === squareId).sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at));
}

/** Which of the two people this phone says it is, on this card. */
export function personaOn(members: readonly Member[], userId: string | null, boardId: string | null | undefined): Persona | null {
  if (!userId || !boardId) return null;
  return members.find((m) => m.board_id === boardId && m.user_id === userId)?.persona ?? null;
}

/** Whether the square's words should stay hidden from this phone. */
export function isSealedFor(square: Square, persona: Persona | null): boolean {
  if (!square.is_surprise || square.revealed_at) return false;
  // Until a phone has said whose it is, everything sealed stays sealed there.
  return persona === null || square.author !== persona;
}

/** A sealed square as its own author sees it: readable, with a foil corner. */
export function isSealedByMe(square: Square, persona: Persona | null): boolean {
  return square.is_surprise && !square.revealed_at && persona !== null && square.author === persona;
}

/** Dates that happened, oldest first. Undated ones go last, in card order. */
export function keptDates(squares: readonly Square[]): Square[] {
  return squares
    .filter((s) => s.status === 'completed')
    .sort((a, b) => {
      if (a.completed_at && b.completed_at) return a.completed_at.localeCompare(b.completed_at) || a.position - b.position;
      if (a.completed_at) return -1;
      if (b.completed_at) return 1;
      return a.position - b.position;
    });
}

/** Ideas that were written down and have not happened yet. */
export function openIdeas(squares: readonly Square[]): Square[] {
  return squares.filter((s) => s.status === 'filled' && !s.is_free && (s.title ?? '').trim() !== '');
}

/** How long "Jeff is writing" stands without another word from that phone. */
export const WRITING_MS = 10 * 60 * 1000;

/**
 * Who else is writing in this blank square right now, if anyone. While a new idea is
 * being written the other phone is told only that much, never the words: it may be a
 * surprise, and nobody knows until the seal is on or the form is closed. A claim that
 * is not renewed wears off.
 */
export function writingHere(square: Square, me: Persona | null, nowMs: number): Persona | null {
  if (square.status !== 'empty' || square.is_free || me === null) return null;
  if (square.author === null || square.author === me) return null;
  return nowMs - Date.parse(square.updated_at) < WRITING_MS ? square.author : null;
}

export function blankSquares(squares: readonly Square[]): Square[] {
  return squares.filter((s) => s.status === 'empty' && !s.is_free);
}

/** Total bytes of photos stored for a card. */
export function storageUsed(photos: readonly Photo[], boardId: string): number {
  return photos.filter((p) => p.board_id === boardId).reduce((sum, p) => sum + p.bytes, 0);
}

/** 250 MB of photos per card. */
export const STORAGE_LIMIT_BYTES = 250 * 1024 * 1024;
export const MAX_PHOTOS_PER_SQUARE = 3;
