// Giving the card.
//
//   still being prepared   what the card holds so far, the giver's line, a rehearsal of
//                          the opening, and the hand-over itself
//   given                  the invitation: a ticket that puts another phone on the card
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Confirm } from '@/components/Confirm';
import { Page } from '@/components/Page';
import { BeforeYouGive } from '@/components/give/BeforeYouGive';
import { Ticket } from '@/components/give/Ticket';
import { WhosePhone } from '@/components/give/WhosePhone';
import { givingFacts } from '@/components/give/facts';
import { LINE_COUNTER_FROM, LINE_MAX } from '@/components/give/line';
import { giftRoles } from '@/components/give/people';
import { canShare, copyText, shareLink } from '@/components/give/share';
import { useHandOver } from '@/components/give/useHandOver';
import { useInvitedCard } from '@/components/give/useInvitedCard';
import { useLine } from '@/components/give/useLine';
import { isBeingPrepared, previousBoard } from '@/lib/cards';
import { isIos } from '@/lib/device';
import { invitationLink } from '@/lib/links';
import { notify } from '@/lib/notify';
import { useCard, useMyPersona, usePrizes, useSquares } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { otherPersona, personaName, type Board, type Persona } from '@/types';
import '@/components/give/give.css';

const PERSONAS: readonly Persona[] = ['a', 'b'];

interface PreparingProps {
  board: Board;
  recipient: Persona;
  /** What came of an earlier "Give it", while that is still worth saying. */
  note: string | null;
  onGive: () => void;
}

function Preparing({ board, recipient, note, onGive }: PreparingProps) {
  const other = personaName(board, recipient);
  const boards = useCard((s) => s.boards);
  const photos = useCard((s) => s.photos);
  const squares = useSquares(board.id);
  const prizes = usePrizes(board.id);
  const lastYear = previousBoard(boards, board);
  const lastYearSquares = useSquares(lastYear?.id);

  const line = useLine(board);
  const lineField = useRef<HTMLTextAreaElement>(null);

  const groups = useMemo(
    () => givingFacts({ line: line.state, squares, prizes, previous: lastYear, previousSquares: lastYearSquares, photos, recipientName: other }),
    [line.state, squares, prizes, lastYear, lastYearSquares, photos, other],
  );

  const goToLine = useCallback(() => {
    const field = lineField.current;
    if (!field) return;
    field.scrollIntoView({ block: 'center' });
    // An iPhone brings the field above its keyboard by itself, unless it is told not to scroll.
    field.focus({ preventScroll: !isIos() });
  }, []);

  return (
    <Page title={`Give it to ${other}`} className="give-paper">
      <BeforeYouGive groups={groups} onLine={goToLine} />

      <hr className="rule my-5" />
      <section>
        <label htmlFor="your-line" className="t-heading block">
          Your line
        </label>
        <textarea
          id="your-line"
          ref={lineField}
          className="field mt-3"
          rows={3}
          maxLength={LINE_MAX}
          value={line.text}
          readOnly={line.typedHere !== null}
          onChange={(e) => line.onChange(e.target.value)}
          onBlur={line.onBlur}
          aria-describedby="your-line-hint"
        />
        <div className="flex items-start justify-between gap-4">
          <p id="your-line-hint" className="field-hint">
            One line in your own words. {other} reads it on the back of last year's card, just before the new one appears.
          </p>
          {line.text.length > LINE_COUNTER_FROM && (
            <p className="field-hint tabular flex-none">
              {LINE_MAX - line.text.length} left
            </p>
          )}
        </div>
        <div role="status">
          {line.waiting && <p className="t-label mt-3 text-hall">Kept on this phone. It goes to the card when there is a connection.</p>}
        </div>
        {line.typedHere && (
          <div className="mt-4 border-2 border-hall px-4 pb-4 pt-3" role="group" aria-labelledby="typed-here">
            <p id="typed-here" className="t-label text-hall">
              The line was changed somewhere else. This one was typed here.
            </p>
            <p className="t-teaser mt-2 [overflow-wrap:anywhere]">“{line.typedHere}”</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
              <button type="button" className="btn btn-printed btn-small" onClick={line.useTyped}>
                Use this one
              </button>
              <button type="button" className="btn btn-plain" onClick={line.keepSaved}>
                Keep the other
              </button>
            </div>
          </div>
        )}
      </section>

      <hr className="rule my-5" />
      <section aria-labelledby="see-heading">
        <h2 id="see-heading" className="t-heading">
          See it first
        </h2>
        <p className="t-body mt-2">Watch what {other} will see. Nothing is saved.</p>
        <Link to="/opening?rehearse=1" className="btn btn-outline btn-block mt-4">
          Rehearse the opening
        </Link>
      </section>

      <hr className="rule my-5" />
      <section aria-labelledby="hand-heading">
        <h2 id="hand-heading" className="t-heading">
          Hand it over
        </h2>
        <p className="t-body mt-2">
          {lastYear
            ? `From then on the card is on ${other}'s phone too, and the ${lastYear.year} card is kept as it is.`
            : `From then on the card is on ${other}'s phone too.`}
        </p>
        <button type="button" className="btn btn-printed btn-block mt-4" onClick={onGive}>
          Give it
        </button>
        <div role="status">{note && <p className="t-body mt-3">{note}</p>}</div>
      </section>
    </Page>
  );
}

interface InvitationProps {
  board: Board;
  persona: Persona | null;
  /** The card was handed over a moment ago, on this screen. */
  justGiven: boolean;
}

function Invitation({ board, persona, justGiven }: InvitationProps) {
  const navigate = useNavigate();
  const gift = giftRoles(board, persona);
  const recipientName = gift ? personaName(board, gift.recipient) : '';

  // Whose phone the link is for. A gift goes to the person it was made for; otherwise
  // the phone that still needs the card is most likely the other person's.
  const [joining, setJoining] = useState<Persona | null>(() => gift?.recipient ?? (persona ? otherPersona(persona) : null));
  const link = invitationLink(window.location.origin, board.couple_code, joining);
  const [shareable] = useState(canShare);

  // Arriving here straight from "Give it": the page was scrolled down to that button,
  // and the confirm sheet is still closing. Start from the top, then say what happened.
  const given = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!justGiven) return;
    window.scrollTo(0, 0);
    const timer = setTimeout(() => {
      window.scrollTo(0, 0);
      given.current?.focus({ preventScroll: true });
    }, 700);
    return () => clearTimeout(timer);
  }, [justGiven]);

  const copy = async () => {
    if (await copyText(link)) notify.done('Link copied');
    else notify.error("Couldn't copy the link. The code on the ticket works too: read it out or type it in.");
  };

  const send = async () => {
    const result = await shareLink({ title: 'Date Bingo', text: `Your ${board.year} card.`, url: link });
    if (result === 'unavailable') await copy();
  };

  // The show can be played on the giver's phone, held by the person it is for.
  const canPlayHere = gift !== null && board.opened_at === null && board.previous_board_id !== null && persona !== gift.recipient;
  const playHere = () => {
    if (!gift) return;
    // The phone that made the card was marked as having seen its opening.
    usePrefs.getState().forgetOpening(board.id);
    // From here until it is taken back, whoever holds this phone is the person the card
    // was made for: the giver's sealed squares stay sealed, after the show as well.
    useCard.getState().lendPhone(gift.recipient);
    // In the place of this page: the phone's own "back" leads to the card, which says who is
    // holding it and has the button to give it back.
    navigate('/opening', { replace: true });
  };

  return (
    // The ticket is the paper on this page: everything else sits straight on the blue.
    <Page title="Invitation" bare>
      {justGiven && gift && (
        <p ref={given} tabIndex={-1} role="status" className="t-greeting mb-5 outline-none">
          Given. Now hand {recipientName} the ticket.
        </p>
      )}

      <p id="joining-label" className="t-label">
        Whose phone is joining?
      </p>
      <div role="group" aria-labelledby="joining-label" className="mt-2 flex flex-wrap gap-2">
        {PERSONAS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={joining === p}
            onClick={() => setJoining(p)}
            className="min-h-[2.75rem] border-2 border-white px-4 font-hall text-[1.0625rem] font-bold leading-none tracking-[0.01em] text-white transition-transform duration-press ease-press active:scale-[0.97] aria-pressed:bg-white aria-pressed:text-ink"
          >
            {personaName(board, p)}
          </button>
        ))}
      </div>

      <Ticket board={board} link={link} className="mx-auto mt-5 max-w-[380px]" />

      <div className="mx-auto mt-6 flex max-w-[380px] flex-col gap-3">
        {shareable && (
          <button type="button" className="btn btn-paper btn-block" onClick={() => void send()}>
            Send the link
          </button>
        )}
        <button type="button" className={`btn btn-block ${shareable ? 'btn-outline' : 'btn-paper'}`} onClick={() => void copy()}>
          Copy the link
        </button>
        <Link to={`/ticket?card=${board.id}${joining ? `&p=${joining}` : ''}`} className="btn btn-outline btn-block">
          Print the ticket
        </Link>
      </div>

      {canPlayHere && (
        <div className="mx-auto mt-6 max-w-[380px] border-t-2 border-white pt-5">
          <button type="button" className="btn btn-outline btn-block" onClick={playHere}>
            Play it on this phone
          </button>
          <p className="t-caption mt-2 text-center italic">Hand {recipientName} this phone.</p>
        </div>
      )}
    </Page>
  );
}

function Give({ board }: { board: Board }) {
  const persona = useMyPersona(board.id);
  const [confirming, setConfirming] = useState(false);
  const { handOver, note, tried, leave } = useHandOver(board);

  const preparing = isBeingPrepared(board);
  const gift = giftRoles(board, persona);
  const other = gift ? personaName(board, gift.recipient) : '';

  const ask = (open: boolean) => {
    setConfirming(open);
    if (!open) leave();
  };

  return (
    <>
      {!preparing ? (
        <Invitation board={board} persona={persona} justGiven={tried} />
      ) : gift ? (
        <Preparing board={board} recipient={gift.recipient} note={confirming ? null : note} onGive={() => ask(true)} />
      ) : (
        // The card was started before this phone said whose it is.
        <Page title="Give it" className="give-paper">
          <WhosePhone board={board} reason="So the card knows who it is from, and who it is for." />
        </Page>
      )}

      {/* Lives outside the two states, so it can close in its own time once the card is given. */}
      <Confirm
        open={confirming && preparing}
        onOpenChange={ask}
        title={`Give the card to ${other}?`}
        body="This cannot be taken back."
        confirmLabel="Give it"
        workingLabel="Giving it"
        note={note}
        onConfirm={handOver}
      />
    </>
  );
}

export default function GiveScreen() {
  const board = useInvitedCard();
  if (!board) return <Navigate to="/" replace />;
  // What is typed and pressed here is about this one card.
  return <Give key={board.id} board={board} />;
}
