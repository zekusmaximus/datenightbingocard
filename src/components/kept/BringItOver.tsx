// This phone says it belongs to the person who started next year's card as a gift, but
// the card is not on it: they started it in another browser, on another phone, or this
// one forgot its sign-in. The other person's phones never see this.
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { useCard } from '@/stores/card';
import type { Board } from '@/types';

interface BringItOverProps {
  /** The card the new one was made from. */
  board: Board;
  /** The new card is on this phone now. */
  onDone?: () => void;
  className?: string;
}

export function BringItOver({ board, onDone, className }: BringItOverProps) {
  const [working, setWorking] = useState(false);
  const bring = async () => {
    if (working) return;
    setWorking(true);
    try {
      await useCard.getState().claimPrepared(board.id);
      onDone?.();
    } catch (error) {
      notify.error(error);
      setWorking(false);
    }
  };
  return (
    <section className={cn('text-white', className)} aria-label={`The ${board.year + 1} card`}>
      <h2 className="t-heading">You started the {board.year + 1} card somewhere else.</h2>
      <p className="t-body mt-1">Another browser, another phone, or this one before it forgot. It can come here too.</p>
      <button type="button" className="btn btn-paper mt-3" onClick={() => void bring()} disabled={working}>
        {working ? 'Bringing it over' : 'Bring it to this phone'}
      </button>
    </section>
  );
}
