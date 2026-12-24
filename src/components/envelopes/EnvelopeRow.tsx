// One envelope on the envelopes page: the envelope itself with its name printed on
// it, how it opens, and whatever this phone may do with it (write it, rewrite it,
// hold to open it, say the thing inside has been done).
import { useRef, useState } from 'react';
import { fx } from '@/components/fx/fx';
import { standing, useDraft } from '@/components/give/drafts';
import { HoldToDaub } from '@/components/square/HoldToDaub';
import { now } from '@/lib/clock';
import { formatDay, today } from '@/lib/dates';
import { notify } from '@/lib/notify';
import type { Envelope } from '@/lib/prizes';
import { play } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { useCard } from '@/stores/card';
import { otherPersona, personaName, type Board, type Persona, type PrizePatch } from '@/types';
import { EnvelopeArt } from './EnvelopeArt';
import { EnvelopeForm } from './EnvelopeForm';
import { cleanSentence, envelopeView, fromLine, mayWrite, statusLine, takenLine } from './envelopeCopy';

interface EnvelopeRowProps {
  board: Board;
  envelope: Envelope;
  persona: Persona | null;
  /** Let this one's foil glint. */
  glint?: boolean;
}

export function EnvelopeRow({ board, envelope, persona, glint = false }: EnvelopeRowProps) {
  const { rung, giver } = envelope;
  const written = cleanSentence(envelope.prize?.text ?? '') || null;

  // A sentence being written on this phone, and how it stands against the one inside.
  const kept = useDraft({ boardId: board.id, rung });
  const draft = envelope.state !== 'opened' && mayWrite(envelope, persona) ? kept : null;
  const stands = draft && standing(draft, written);
  // Another sentence is in there by now. It stays unseen, also while this one is on its way to replace it.
  const taken = stands === 'overtaken' || stands === 'chosen';
  // Whoever sealed an envelope is not written on it. If it belongs to both, and was empty
  // or said something else a moment ago, it was the other person.
  const sealer = taken && giver === null && persona && !draft?.waiting ? personaName(board, otherPersona(persona)) : null;

  const view = envelopeView(envelope, persona, taken);
  const status = taken ? takenLine(sealer) : statusLine(view, envelope, personaName(board, giver));

  const [rewriting, setRewriting] = useState(false);
  const writing = view.kind === 'write' || taken || stands === 'mine' || (view.kind === 'kept' && rewriting);

  const ring = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openedJustNow = useRef(Number.NEGATIVE_INFINITY);

  const save = (patch: PrizePatch) => useCard.getState().savePrize(board.id, rung, patch);

  const open = async () => {
    openedJustNow.current = performance.now();
    play('pop');
    const box = ring.current?.getBoundingClientRect();
    if (box) fx.burst({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    const saving = save({ opened_at: now().toISOString() });
    // The ring goes away with the seal; put focus on the envelope so it is not dropped on the floor.
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    try {
      await saving;
    } catch (error) {
      notify.error(error);
    }
  };

  const setDone = async (day: string | null) => {
    try {
      await save({ done_on: day });
    } catch (error) {
      notify.error(error);
    }
  };
  const markDone = async () => {
    // "We did this" lands where the ring was: a thumb still lifting from the hold must not press it.
    if (performance.now() - openedJustNow.current < 800) return;
    const day = today();
    await setDone(day);
    if (useCard.getState().prizes.some((p) => p.board_id === board.id && p.rung === rung && p.done_on === day)) {
      notify.undo(`Done on ${formatDay(day)}.`, () => void setDone(null));
    }
  };

  return (
    <li className="border-t-2 border-hall pb-6 pt-3" data-envelope={rung} data-kind={view.kind}>
      <EnvelopeArt foil={view.foil} flapUp={view.flapUp} glint={glint}>
        <h2 ref={heading} tabIndex={-1} className="t-heading focus:outline-none">
          {envelope.name}
        </h2>
        {view.text && (
          <p
            key={view.kind === 'opened' ? 'opened' : 'sealed'}
            className={cn(
              't-teaser mt-2 animate-fade-in [overflow-wrap:anywhere]',
              // What was waited for is the biggest thing on its envelope, and comes as the foil goes.
              view.kind === 'opened' && 'text-[1.625rem] leading-[1.25] [animation-delay:220ms] motion-reduce:[animation-delay:0ms]',
            )}
          >
            “{view.text}”
          </p>
        )}
        <p className={cn('t-caption italic', view.kind === 'opened' ? 'mt-2' : 'mt-1', !view.foil && 'text-ink-soft')}>{fromLine(board, giver)}</p>
      </EnvelopeArt>

      <div className="mt-3 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="t-label text-hall" role="status">
            {status}
          </p>
          {!view.won && <p className={cn('t-caption text-ink-soft', status && 'mt-1')}>{envelope.rule}</p>}
        </div>
        {view.kind === 'ready' && (
          <div ref={ring} className="flex-none">
            <HoldToDaub onDaub={() => void open()} label="Hold to open" size={96} confirmBody="The envelope opens on both phones." />
          </div>
        )}
      </div>

      {writing && (
        <EnvelopeForm
          boardId={board.id}
          rung={rung}
          shared={giver === null}
          written={written}
          taken={taken}
          theirs={sealer !== null}
          waiting={draft !== null && draft.due && draft.waiting && stands !== 'overtaken'}
          onDone={() => setRewriting(false)}
        />
      )}

      {view.kind === 'kept' && !writing && (
        <button type="button" className="btn btn-plain -ml-1 mt-1" onClick={() => setRewriting(true)}>
          Rewrite it
        </button>
      )}

      {view.kind === 'opened' &&
        (envelope.prize?.done_on ? (
          <p className="t-caption mt-1 text-ink-soft">Done on {formatDay(envelope.prize.done_on)}.</p>
        ) : (
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="t-label text-hall">Done it?</p>
            <button type="button" className="btn btn-outline btn-small min-h-[44px]" onClick={() => void markDone()}>
              We did this
            </button>
          </div>
        ))}
    </li>
  );
}
