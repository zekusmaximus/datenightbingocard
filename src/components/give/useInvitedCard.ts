// The card an invitation, or its ticket, puts another phone on.
import { useSearchParams } from 'react-router-dom';
import { useActiveBoard, useBoard } from '@/stores/card';
import type { Board } from '@/types';

/**
 * The card on screen, or the one the address names ("?card=<id>"): while next year's is
 * still being prepared, that is this year's. A card that has not been given invites nobody.
 */
export function useInvitedCard(): Board | null {
  const active = useActiveBoard();
  const [params] = useSearchParams();
  const named = useBoard(params.get('card'));
  return named && named.released_at !== null ? named : active;
}
