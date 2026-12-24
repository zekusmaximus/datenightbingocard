// Which face the square sheet shows for a square, what it is called, and which actions
// go with it. Pure, so the rules read in one place.
import { isBeingPrepared, isSealedByMe, isSealedFor } from '@/lib/cards';
import type { Board, Persona, Square } from '@/types';

export type SheetMode =
  /** Nothing written yet: straight into writing. */
  | 'blank'
  /** An idea this phone may read. */
  | 'idea'
  /** A date that happened. */
  | 'daubed'
  /** Someone's surprise for this phone: foil until it is scratched. */
  | 'sealed'
  /** The free space, before its ink and after. */
  | 'free'
  | 'free-daubed';

export function sheetMode(square: Square, persona: Persona | null): SheetMode {
  if (square.is_free) return square.status === 'completed' ? 'free-daubed' : 'free';
  if (square.status === 'completed') return 'daubed';
  // Before "blank", as on the card itself: foil covers whatever is or is not underneath.
  if (isSealedFor(square, persona)) return 'sealed';
  if (square.status === 'empty') return 'blank';
  return 'idea';
}

export interface SheetActionSet {
  edit: boolean;
  seal: boolean;
  unseal: boolean;
  /** "put" offers "Put it up next"; "take" offers "Not next after all". */
  upNext: 'put' | 'take' | null;
  /** Let the other person scratch this phone's own sealed square, here. */
  handOver: boolean;
  clear: boolean;
  lift: boolean;
}

const NONE: SheetActionSet = { edit: false, seal: false, unseal: false, upNext: null, handOver: false, clear: false, lift: false };

/**
 * What the "more" button offers. A kept card's ideas can no longer be changed, only its
 * memories. And a card that is still being prepared is nothing to hand to the other person.
 */
export function sheetActions(
  square: Square,
  board: Pick<Board, 'archived_at' | 'released_at' | 'up_next_square_id'>,
  persona: Persona | null,
): SheetActionSet {
  const mode = sheetMode(square, persona);
  const kept = board.archived_at !== null;
  const upNext = kept ? null : board.up_next_square_id === square.id ? 'take' : 'put';

  switch (mode) {
    case 'idea': {
      const mine = persona !== null && square.author === persona;
      const sealedByMe = isSealedByMe(square, persona);
      return {
        edit: !kept,
        seal: !kept && mine && !sealedByMe,
        unseal: !kept && sealedByMe,
        upNext,
        handOver: !kept && sealedByMe && !isBeingPrepared(board),
        clear: !kept,
        lift: false,
      };
    }
    // Taking a sealed square off up next gives nothing away, so it stays possible.
    case 'sealed':
      return { ...NONE, upNext };
    case 'daubed':
    case 'free-daubed':
      return { ...NONE, lift: true };
    default:
      return NONE;
  }
}

export function hasActions(actions: SheetActionSet): boolean {
  return actions.edit || actions.seal || actions.unseal || actions.upNext !== null || actions.handOver || actions.clear || actions.lift;
}

/** The sheet's heading. A sealed square never gives its real title away. */
export function sheetTitle(mode: SheetMode, square: Pick<Square, 'title'>, authorName: string): string {
  switch (mode) {
    case 'blank':
      return 'What goes here?';
    case 'sealed':
      return authorName ? `Sealed by ${authorName}` : 'Sealed';
    case 'free':
    case 'free-daubed':
      return 'Free space';
    default:
      return (square.title ?? '').trim() || (mode === 'daubed' ? 'A date you did' : 'An idea');
  }
}

/** Long titles step down a size so the heading does not swallow the sheet. */
export function titleSizeClass(title: string): string {
  if (title.length > 40) return 'text-[1.625rem] leading-[1.06]';
  if (title.length > 22) return 'text-[1.875rem] leading-[1.04]';
  return '';
}
