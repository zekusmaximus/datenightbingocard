// Envelopes: what the two of them play for. Five envelopes, one sentence in each,
// written by its giver and kept from the other person until its pattern is on the card.
import { useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import { EnvelopeRow } from '@/components/envelopes/EnvelopeRow';
import { envelopeView } from '@/components/envelopes/envelopeCopy';
import { Page } from '@/components/Page';
import { envelopes } from '@/lib/prizes';
import { useActiveBoard, useMyPersona, usePrizes, useSquares } from '@/stores/card';
import '@/components/envelopes/envelopes.css';

export default function EnvelopesScreen() {
  const board = useActiveBoard();
  const squares = useSquares(board?.id);
  const prizes = usePrizes(board?.id);
  const persona = useMyPersona(board?.id);
  const list = useMemo(() => (board ? envelopes(board, prizes, squares, persona) : []), [board, prizes, squares, persona]);

  if (!board) return <Navigate to="/" replace />;

  // One glint on the page: the first envelope still in foil.
  const glinting = list.find((e) => envelopeView(e, persona).foil)?.rung;

  return (
    <Page title="Envelopes">
      <p className="t-body">Five envelopes, one sentence in each. A pattern on the card opens one.</p>
      {persona === null && <p className="t-body mt-3 italic">Tell this phone whose it is to write or read envelopes.</p>}
      <ol className="envelope-list mt-5">
        {list.map((envelope) => (
          <EnvelopeRow key={envelope.rung} board={board} envelope={envelope} persona={persona} glint={envelope.rung === glinting} />
        ))}
      </ol>
    </Page>
  );
}
