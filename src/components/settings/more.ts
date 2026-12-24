// What the card's one menu offers, and when. Each row is there only when it applies,
// so the list never shows a way that leads nowhere.
import { lineageOf } from '@/lib/cards';
import { skinFor } from '@/lib/skin';
import { otherPersona, personaName, type Board, type Persona } from '@/types';

export interface MoreRow {
  key: string;
  title: string;
  caption: string;
  to: string;
}

/** A card can be followed by the next one from 1 December of its own year. */
export function isNextCardSeason(cardYear: number, at: Date): boolean {
  return at.getTime() >= new Date(cardYear, 11, 1).getTime();
}

/**
 * Next year's card can be started from the newest card this phone can see, once it is
 * the season for it. Never once someone has already started one, even when this phone
 * cannot see it: that would give a surprise away.
 */
export function canMakeNextCard(board: Board, boards: readonly Board[], at: Date): boolean {
  if (board.next_started_at !== null || !isNextCardSeason(board.year, at)) return false;
  const chain = lineageOf(boards, board.id);
  return chain.length > 0 && chain[chain.length - 1].id === board.id;
}

/** Who the card is being prepared for, as far as this phone knows. */
function recipientName(board: Board, persona: Persona | null): string {
  const giver = persona ?? board.given_by;
  return giver ? personaName(board, otherPersona(giver)).trim() : '';
}

export function moreRows({
  board,
  boards,
  persona,
  at,
}: {
  board: Board;
  boards: readonly Board[];
  persona: Persona | null;
  at: Date;
}): MoreRow[] {
  const rows: MoreRow[] = [{ key: 'keepers', title: 'The keepers', caption: 'The dates that happened.', to: '/keepers' }];

  if (skinFor(board) === 'hall') {
    rows.push({ key: 'envelopes', title: 'Envelopes', caption: "What you're playing for.", to: '/envelopes' });
  }

  if (board.released_at === null) {
    const recipient = recipientName(board, persona);
    rows.push({
      key: 'give',
      title: recipient ? `Give it to ${recipient}` : 'Give it',
      caption: "It's still only on this phone.",
      to: '/give',
    });
  } else {
    rows.push({ key: 'invitation', title: 'Invitation', caption: 'Put another phone on the card.', to: '/give' });
  }

  const chain = lineageOf(boards, board.id);
  const index = chain.findIndex((b) => b.id === board.id);
  for (const earlier of chain.slice(0, Math.max(index, 0)).reverse()) {
    rows.push({ key: `kept-${earlier.id}`, title: `The ${earlier.year} card`, caption: 'Kept as it was.', to: `/kept/${earlier.id}` });
  }

  if (canMakeNextCard(board, boards, at)) {
    rows.push({ key: 'deal', title: `Make the ${board.year + 1} card`, caption: "Start on next year's ideas.", to: '/deal' });
  }

  rows.push({ key: 'settings', title: 'Settings', caption: 'Names, sounds and a copy to keep.', to: '/settings' });
  return rows;
}
