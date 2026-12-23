// One envelope on the envelopes page: the envelope itself with its name printed on
// it, how it opens, and whatever this phone may do with it (write it, rewrite it,
// hold to open it, say the thing inside has been done).
import { useId, useRef, useState, type FormEvent } from 'react';
import { fx } from '@/components/fx/fx';
import { HoldToDaub } from '@/components/square/HoldToDaub';
import { now } from '@/lib/clock';
import { formatDay, today } from '@/lib/dates';
import { notify } from '@/lib/notify';
import type { Envelope } from '@/lib/prizes';
import { play } from '@/lib/sound';
import { useCard } from '@/stores/card';
import type { Board, Persona, PrizePatch } from '@/types';
import { EnvelopeArt } from './EnvelopeArt';
import { SENTENCE_MAX, cleanSentence, envelopeView, fromLine, hiddenLine, placeholderFor, statusLine } from './envelopeCopy';

interface EnvelopeRowProps {
  board: Board;
  envelope: Envelope;
  persona: Persona | null;
  /** Let this one's foil glint. */
  glint?: boolean;
}

export function EnvelopeRow({ board, envelope, persona, glint = false }: EnvelopeRowProps) {
  const view = envelopeView(envelope, persona);
  const status = statusLine(view, envelope);
  const shared = envelope.giver === null;

  const [draft, setDraft] = useState('');
  const [rewriting, setRewriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const ring = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openedJustNow = useRef(Number.NEGATIVE_INFINITY);
  const fieldId = useId();
  const hintId = useId();

  const editing = view.kind === 'write' || (view.kind === 'kept' && rewriting);
  const sentence = cleanSentence(draft);

  const save = (patch: PrizePatch) => useCard.getState().savePrize(board.id, envelope.rung, patch);

  const seal = async (event: FormEvent) => {
    event.preventDefault();
    if (!sentence || busy) return;
    const wasRewriting = rewriting;
    setBusy(true);
    setRewriting(false);
    try {
      await save({ giver: envelope.giver, text: sentence, sealed_at: now().toISOString() });
      setDraft('');
    } catch (error) {
      // The store has put the old envelope back; the words typed are still in the field.
      setRewriting(wasRewriting);
      notify.error(error);
    } finally {
      setBusy(false);
    }
  };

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
    if (useCard.getState().prizes.some((p) => p.board_id === board.id && p.rung === envelope.rung && p.done_on === day)) {
      notify.undo(`Done on ${formatDay(day)}.`, () => void setDone(null));
    }
  };

  return (
    <li className="border-t-2 border-hall pb-6 pt-3" data-envelope={envelope.rung} data-kind={view.kind}>
      <EnvelopeArt foil={view.foil} flapUp={view.flapUp} glint={glint}>
        <h2 ref={heading} tabIndex={-1} className="t-heading focus:outline-none">
          {envelope.name}
        </h2>
        {view.text && (
          <p key={view.kind === 'opened' ? 'opened' : 'sealed'} className="t-teaser mt-2 animate-fade-in [overflow-wrap:anywhere]">
            “{view.text}”
          </p>
        )}
        <p className={view.foil ? 't-caption mt-1 italic' : 't-caption mt-1 italic text-ink-soft'}>
          {view.kind === 'hidden' ? hiddenLine(board, envelope) : fromLine(board, envelope.giver)}
        </p>
      </EnvelopeArt>

      {view.kind === 'ready' ? (
        <div className="mt-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="t-label text-hall" role="status">
              {status}
            </p>
            <p className="t-caption mt-1 text-ink-soft">{envelope.rule}</p>
          </div>
          <div ref={ring} className="flex-none">
            <HoldToDaub onDaub={() => void open()} label="Hold to open" size={96} confirmBody="The envelope opens on both phones." />
          </div>
        </div>
      ) : (
        <>
          {status && (
            <p className="t-label mt-3 text-hall" role="status">
              {status}
            </p>
          )}
          {view.kind !== 'opened' && <p className={status ? 't-caption mt-1 text-ink-soft' : 't-caption mt-3 text-ink-soft'}>{envelope.rule}</p>}
        </>
      )}

      {editing && (
        <form onSubmit={seal} className="mt-4">
          <label htmlFor={fieldId} className="field-label">
            What's inside?
          </label>
          <textarea
            id={fieldId}
            className="field"
            rows={2}
            maxLength={SENTENCE_MAX}
            placeholder={placeholderFor(envelope.rung, shared)}
            aria-describedby={hintId}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <p id={hintId} className="field-hint">
            {shared ? 'One sentence, written together.' : 'One sentence. Only this phone can read it until the envelope opens.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
            <button type="submit" className="btn btn-printed" disabled={!sentence || busy}>
              Seal it
            </button>
            {rewriting && (
              <button type="button" className="btn btn-plain" onClick={() => setRewriting(false)}>
                Keep it as it was
              </button>
            )}
          </div>
        </form>
      )}

      {view.kind === 'kept' && !rewriting && (
        <button
          type="button"
          className="btn btn-plain mt-1"
          onClick={() => {
            setDraft(view.text ?? '');
            setRewriting(true);
          }}
        >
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
