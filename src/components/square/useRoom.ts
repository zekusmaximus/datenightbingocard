// How many characters a field takes. The 2026 app let people write longer than this one does,
// and such an idea can still be edited here or brought back. Its field has the room those
// words need: held to the usual length, the first key pressed would cut the rest of them off.
import { useRef } from 'react';

export function useRoom(max: number, stored: string | null | undefined): number {
  // Never less than it once was, or a longer text could be shortened but not put right again.
  const room = useRef(max);
  room.current = Math.max(room.current, (stored ?? '').length);
  return room.current;
}
