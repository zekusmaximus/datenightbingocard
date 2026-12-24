// The ticket: how a phone gets onto the card. Shown on the invitation screen, and on
// its own for printing.
//
//   stub   "Admit two", which card, who it is for and from, the New Year's ball
//   - - -  the perforation
//   body   the QR code of the invitation link, the couple code to read out, one instruction
import { Ball } from '@/components/ink/Ball';
import { yearDigits } from '@/lib/cardCopy';
import { spokenCode } from '@/lib/links';
import { cn } from '@/lib/utils';
import { otherPersona, personaName, type Board } from '@/types';
import { QrCode } from './QrCode';
import './ticket.css';

interface TicketProps {
  board: Board;
  /** The invitation link the QR code carries. */
  link: string;
  /**
   * "paper": torn newsprint, for lying on the hall-blue ground.
   * "print": borders and text only, for a white page and for a printer.
   */
  variant?: 'paper' | 'print';
  className?: string;
}

export function Ticket({ board, link, variant = 'paper', className }: TicketProps) {
  const paper = variant === 'paper';
  const giver = board.given_by;
  const digits = yearDigits(board.year);
  const groups = spokenCode(board.couple_code).split(' ');
  // Read out one character at a time, with a pause between the groups.
  const spelled = groups.map((group) => group.split('').join(' ')).join(', ');

  return (
    <article className={cn('ticket text-ink', paper ? 'ticket-paper' : 'ticket-print', className)} aria-label="The ticket">
      <div className={cn('ticket-stub px-5 pb-5 pt-7', paper && 'paper')}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="t-title text-hall" style={{ fontSize: 'clamp(2.625rem, 14.5vw, 3.5rem)', lineHeight: 0.92 }}>
              Admit two
            </h2>
            <p className="t-label mt-2 text-hall">Date Bingo {board.year}</p>
          </div>
          {paper ? (
            <Ball size={54} pink className="mt-0.5">
              {digits}
            </Ball>
          ) : (
            // A ball's shine is a background, and backgrounds are not printed: draw its outline.
            <span
              aria-hidden="true"
              className="t-numeral mt-0.5 flex h-[54px] w-[54px] flex-none items-center justify-center rounded-full border-2 border-hall text-[28px] text-hall"
            >
              {digits}
            </span>
          )}
        </div>
        {giver && (
          <p className="t-names mt-3 break-words">
            For {personaName(board, otherPersona(giver))}, from {personaName(board, giver)}
          </p>
        )}
      </div>

      {/* Laid a pixel over the stub, so no hairline of the ground shows between the two. */}
      <div className={cn('ticket-body relative -mt-px flex flex-col items-center justify-center px-5 pb-8 pt-7 text-center', paper && 'paper')}>
        <div className="ticket-tear" aria-hidden="true" />
        <div className="w-full max-w-[236px] border-2 border-hall bg-white">
          <QrCode value={link} label="QR code of the invitation link" className="block h-auto w-full" />
        </div>
        <p className="mt-4">
          <span className="visually-hidden">Couple code: {spelled}</span>
          <span
            aria-hidden="true"
            className="t-hall tabular flex select-all flex-wrap justify-center gap-x-[0.5em] font-extrabold leading-none text-hall"
            style={{ fontSize: paper ? 'clamp(1.5rem, 7.4vw, 1.875rem)' : '1.625rem' }}
          >
            {/* Two and two, so that a code without the room for one line never leaves one group alone. */}
            {[groups.slice(0, 2), groups.slice(2)].map((pair, i) => (
              <span key={i} className="flex gap-x-[0.5em]">
                {pair.map((group, j) => (
                  <span key={j}>{group}</span>
                ))}
              </span>
            ))}
          </span>
        </p>
        <p className="t-caption mt-3 italic text-ink-soft">Scan it with the phone's camera.</p>
      </div>
    </article>
  );
}
