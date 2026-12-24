// The ticket on its own, on a white page, at the size it is printed (about 9cm by 14cm).
// Nothing happens by itself here: "Print" opens the phone's print sheet when it is tapped.
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ClockStrip } from '@/components/ClockStrip';
import { Ticket } from '@/components/give/Ticket';
import { useInvitedCard } from '@/components/give/useInvitedCard';
import { invitationLink } from '@/lib/links';
import type { Persona } from '@/types';

export default function TicketScreen() {
  const board = useInvitedCard();
  const [params] = useSearchParams();
  if (!board) return <Navigate to="/" replace />;
  // A ticket leads straight onto its card: none for one that has not been given.
  if (board.released_at === null) return <Navigate to="/give" replace />;

  // Whose phone the ticket is for, chosen on the invitation screen.
  const p = params.get('p');
  const joining: Persona | null = p === 'a' || p === 'b' ? p : null;
  const link = invitationLink(window.location.origin, board.couple_code, joining);

  return (
    <div className="min-h-dvh bg-white text-ink">
      <ClockStrip />
      <div className="app-column">
        <header className="no-print safe-top">
          <div className="flex h-14 items-center justify-between gap-3 px-4">
            <Link to={`/give?card=${board.id}`} className="btn btn-plain">
              Back
            </Link>
            <button type="button" className="btn btn-printed btn-small" onClick={() => window.print()}>
              Print
            </button>
          </div>
        </header>
        <main className="flex justify-center px-4 pb-10 pt-3">
          <h1 className="visually-hidden">The ticket for the {board.year} card</h1>
          <Ticket board={board} link={link} variant="print" className="ticket-sheet" />
        </main>
      </div>
    </div>
  );
}
