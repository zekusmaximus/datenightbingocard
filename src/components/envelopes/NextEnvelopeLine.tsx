// One quiet line under the card: which envelope is next, or that one is ready to open.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { isBeingPrepared } from '@/lib/cards';
import { envelopes } from '@/lib/prizes';
import { useMyPersona, usePrizes } from '@/stores/card';
import type { Board, Square } from '@/types';
import { EnvelopeGlyph } from './EnvelopeArt';
import { nextEnvelopeLine } from './envelopeCopy';

export interface NextEnvelopeLineProps {
  board: Board;
  squares: Square[];
}

export function NextEnvelopeLine({ board, squares }: NextEnvelopeLineProps) {
  const prizes = usePrizes(board.id);
  const persona = useMyPersona(board.id);
  const line = useMemo(
    () => nextEnvelopeLine(envelopes(board, prizes, squares, persona), isBeingPrepared(board), persona),
    [board, prizes, squares, persona],
  );
  if (!line) return null;
  return (
    <Link to="/envelopes" className="t-caption mx-3 flex min-h-[44px] items-center gap-2.5 px-3 text-white">
      <EnvelopeGlyph />
      <span>{line}</span>
    </Link>
  );
}
