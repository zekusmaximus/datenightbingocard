// Writing an idea. A blank square opens straight onto this form, and "Edit the idea"
// comes back to it. There is no save button: every field saves as it is typed. A new
// idea is kept on this phone until the form is left (see SheetSaver); the other phone
// only learns that someone is writing here.
//
// The fields show what the card holds, except for the one being typed in. So a form that
// has been open for a while never puts old words back over what the other phone has
// written since.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IdeaCaller, type CalledIdea } from '@/components/caller/IdeaCaller';
import { isBeingPrepared, isSealedByMe, previousBoard, writingHere } from '@/lib/cards';
import { isIos } from '@/lib/device';
import { hasWords, isBlank } from '@/lib/outbox';
import { cn } from '@/lib/utils';
import { isBeingWritten, useCard } from '@/stores/card';
import { otherPersona, personaName, type Board, type Persona, type Square, type SquarePatch } from '@/types';
import { IdeaBringBack } from './IdeaBringBack';
import { IdeaLabels } from './IdeaLabels';
import {
  PLAN_MAX,
  TEASER_MAX,
  TITLE_MAX,
  cleanText,
  fromCalledIdea,
  fromLastYear,
  ideasToBringBack,
  nearlyFull,
  singleLine,
} from './IdeaWords';
import type { SquareSaver } from './SheetSaver';
import { useRoom } from './useRoom';

export type IdeaField = 'title' | 'teaser' | 'plan';

interface IdeaFormProps {
  board: Board;
  square: Square;
  persona: Persona | null;
  saver: SquareSaver;
  /** A blank square being written, rather than an idea being edited: the helpers show. */
  fresh: boolean;
  /** The field that takes the cursor when the form appears. */
  focus?: IdeaField | null;
  /** Leaves the form for the read view. Given only when an idea is being edited. */
  onBack?: () => void;
}

/** How often to say again that this square is still being written in. */
const CLAIM_EVERY_MS = 4 * 60 * 1000;

function leaveOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') e.currentTarget.blur();
}

function Count({ length, max }: { length: number; max: number }) {
  const text = nearlyFull(length, max);
  return text ? <p className="field-hint text-right">{text}</p> : null;
}

/** A square-cornered switch. On, its track turns to foil: this is what the other person will see. */
function SealSwitch({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={cn('relative block h-7 w-[52px] flex-none border-2 border-hall', on ? 'foil' : 'bg-white')}>
      <span
        className={cn(
          'absolute left-0 top-[3px] block h-[18px] w-[18px] bg-hall transition-transform duration-press ease-press',
          on ? 'translate-x-[27px]' : 'translate-x-[3px]',
        )}
      />
    </span>
  );
}

export function IdeaForm({ board, square, persona, saver, fresh, focus = null, onBack }: IdeaFormProps) {
  const titleId = useId();
  const teaserId = useId();
  const planId = useId();
  const labelsId = useId();
  const sealHintId = useId();

  const boards = useCard((s) => s.boards);
  const squares = useCard((s) => s.squares);
  const previous = previousBoard(boards, board);
  const previousId = previous?.id ?? null;
  const stillGood = useMemo(
    () => (fresh ? ideasToBringBack(squares, previousId, board.id, persona) : []),
    [fresh, squares, previousId, board.id, persona],
  );
  const titlesOnCard = useMemo(
    () =>
      squares
        .filter((s) => s.board_id === board.id && s.id !== square.id)
        .map((s) => (s.title ?? '').trim())
        .filter((t) => t !== ''),
    [squares, board.id, square.id],
  );

  /** What is in a field that is being typed in. Every other field shows the card. */
  const [typed, setTyped] = useState<Partial<Record<IdeaField, string>>>({});
  const title = typed.title ?? square.title ?? '';
  const teaser = typed.teaser ?? square.teaser ?? '';
  const plan = typed.plan ?? square.description ?? '';
  const titleRoom = useRoom(TITLE_MAX, square.title);
  const teaserRoom = useRoom(TEASER_MAX, square.teaser);
  const planRoom = useRoom(PLAN_MAX, square.description);
  const labels = square.tags;
  // An idea on the card is sealed or it is not. On a new one the switch may be on before
  // there is a word to seal.
  const [sealNew, setSealNew] = useState(isSealedByMe(square, persona));
  const sealed = fresh ? sealNew : isSealedByMe(square, persona);
  const [planOpen, setPlanOpen] = useState(focus === 'plan');
  if (!planOpen && (plan.trim() !== '' || labels.length > 0)) setPlanOpen(true);
  const [planJustOpened, setPlanJustOpened] = useState(false);
  const [bringing, setBringing] = useState(false);

  const type = (field: IdeaField, text: string) => setTyped((t) => ({ ...t, [field]: text }));
  /** The field is done with: what was typed is saved, and it follows the card again. */
  const leave = (field: IdeaField) => {
    saver.flush();
    setTyped((t) => ({ ...t, [field]: undefined }));
  };
  useEffect(() => {
    // So is every field when the app is put away, for however long.
    const whenHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      saver.flush();
      setTyped({});
    };
    document.addEventListener('visibilitychange', whenHidden);
    return () => document.removeEventListener('visibilitychange', whenHidden);
  }, [saver]);

  const titleBox = useRef<HTMLInputElement>(null);
  const teaserBox = useRef<HTMLInputElement>(null);
  const planBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = focus === 'title' ? titleBox.current : focus === 'teaser' ? teaserBox.current : focus === 'plan' ? planBox.current : null;
    if (!el) return;
    // The title is at the top, in view already. Further down, an iPhone has to be allowed
    // to bring the field up from under its keyboard.
    el.focus({ preventScroll: focus === 'title' || !isIos() });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focus]);

  const otherName = persona ? personaName(board, otherPersona(persona)) : '';
  const canSeal = persona !== null && (fresh || square.author === persona);

  // The other person, if they are writing in this same blank square. Once there are words
  // on this phone the square carries its name instead, and what was last known stands.
  const [alsoWriting, setAlsoWriting] = useState<Persona | null>(null);
  const writing = writingHere(square, persona, Date.now());
  if (fresh && writing !== alsoWriting && !isBeingWritten(square.id)) setAlsoWriting(writing);

  const claimedAt = useRef(0);
  /** Lets the other phone see that this square is being written in, and nothing more. */
  const claim = () => {
    if (Date.now() - claimedAt.current < CLAIM_EVERY_MS) return;
    claimedAt.current = Date.now();
    useCard.getState().claimSquare(square.id, true);
  };
  useEffect(
    () => () => {
      if (claimedAt.current === 0) return;
      // Left without an idea: the square is free again.
      const now = useCard.getState().squares.find((s) => s.id === square.id);
      if (isBlank(now?.title)) useCard.getState().claimSquare(square.id, false);
    },
    [square.id],
  );

  /**
   * Saves a change. With a new idea, whose it is and whether it is sealed go along with
   * the first word of it, whichever field that is in: a hint that reached the card
   * without its seal would lie open there.
   */
  const save = (change: SquarePatch, now = false, seal = sealed) => {
    if (!fresh) {
      saver.save(change, now);
      return;
    }
    const idea = { title, teaser, description: plan, tags: labels, ...change };
    const written = hasWords(idea);
    // The first word is written down at once: from then on this is an idea of its own,
    // and nothing the other phone puts in this square is mixed up with it.
    const first = written && !isBeingWritten(square.id);
    if (written) claim();
    const owner: SquarePatch =
      seal && written && persona
        ? { is_surprise: true, revealed_at: null, author: persona }
        : { is_surprise: false, author: isBlank(idea.title) ? null : persona };
    saver.save({ ...change, ...owner }, now || first);
  };

  /** The title of an idea on the card, as it was when the field was tapped. */
  const titleBefore = useRef(square.title);
  const writeTitle = (next: string) => {
    type('title', next);
    const clean = cleanText(next, titleRoom);
    // An idea is what its title says. While that is being retyped the card keeps the old
    // one: without any the square would be blank, and lose its seal and its place up next.
    if (clean === null && !fresh) save({ title: titleBefore.current }, true);
    // On a new one the last letter gone leaves the square blank, whatever filled it in.
    else if (clean === null) save({ title: null, carried_from: null }, true);
    // And the first letter makes it an idea on this phone's card at once.
    else save({ title: clean }, isBlank(square.title));
  };

  const fillIn = (idea: SquarePatch) => {
    setTyped({});
    save(idea, true);
    saver.flush();
  };

  const toggleSeal = () => {
    const next = !sealed;
    if (!fresh) {
      save(next ? { is_surprise: true, revealed_at: null, author: persona } : { is_surprise: false }, true);
      return;
    }
    setSealNew(next);
    if (hasWords({ title, teaser, description: plan, tags: labels })) save({}, true, next);
  };

  const sealBlock = canSeal && (
    <div className={fresh ? 'mb-3 border-b-2 border-hall pb-2.5' : 'mt-4 border-t-2 border-hall pt-2'}>
      <button
        type="button"
        role="switch"
        aria-checked={sealed}
        aria-describedby={sealHintId}
        onClick={toggleSeal}
        className="flex min-h-[48px] w-full items-center justify-between gap-4 text-left"
      >
        <span className="t-label text-hall">Seal it as a surprise for {otherName}</span>
        <SealSwitch on={sealed} />
      </button>
      <p id={sealHintId} className="t-caption text-ink-soft">
        {sealed || !fresh ? `${otherName} sees foil and your hint until they scratch it.` : `${otherName} sees nothing of this until you close it.`}
      </p>
    </div>
  );

  return (
    <div className="animate-fade-in pt-1">
      {alsoWriting && (
        <p role="status" className="t-caption mb-3 italic">
          {personaName(board, alsoWriting)} is writing in this square too.
        </p>
      )}
      {/* On a new idea the seal comes first: who it is for is part of writing it. */}
      {fresh && sealBlock}
      <div>
        <label className="field-label" htmlFor={titleId}>
          The date
        </label>
        <input
          id={titleId}
          ref={titleBox}
          className="field scroll-mb-6 scroll-mt-28"
          value={title}
          maxLength={titleRoom}
          required
          placeholder="A night at the drive-in"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="sentences"
          onFocus={() => (titleBefore.current = square.title)}
          onChange={(e) => writeTitle(singleLine(e.target.value))}
          onBlur={() => leave('title')}
          onKeyDown={leaveOnEnter}
        />
        <Count length={title.length} max={titleRoom} />
        {!fresh && title.trim() === '' && <p className="field-hint">It keeps its old title until there is a new one.</p>}
      </div>

      {fresh && (
        <div className="mt-1 flex flex-col items-start">
          <IdeaCaller onPick={(idea: CalledIdea) => fillIn(fromCalledIdea(idea))} exclude={titlesOnCard} />
          {previous && stillGood.length > 0 && (
            <button type="button" className="btn btn-plain -ml-1" onClick={() => setBringing(true)}>
              Bring one back from {previous.year}
            </button>
          )}
        </div>
      )}

      <div className="mt-4">
        <label className="field-label" htmlFor={teaserId}>
          A hint
        </label>
        <input
          id={teaserId}
          ref={teaserBox}
          className="field scroll-mb-6 scroll-mt-28"
          value={teaser}
          maxLength={teaserRoom}
          placeholder="Bring the good thermos"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="sentences"
          onChange={(e) => {
            const next = singleLine(e.target.value);
            type('teaser', next);
            save({ teaser: cleanText(next, teaserRoom) });
          }}
          onBlur={() => leave('teaser')}
          onKeyDown={leaveOnEnter}
        />
        <Count length={teaser.length} max={teaserRoom} />
        <p className="field-hint">A line to look forward to. On a sealed square it is all they see.</p>
      </div>

      {planOpen ? (
        <>
          <div className="mt-4">
            <label className="field-label" htmlFor={planId}>
              The plan
            </label>
            <textarea
              id={planId}
              ref={planBox}
              className="field scroll-mb-6 scroll-mt-28"
              rows={4}
              value={plan}
              maxLength={planRoom}
              placeholder="Where, when, what to bring."
              autoCapitalize="sentences"
              autoFocus={planJustOpened}
              onChange={(e) => {
                type('plan', e.target.value);
                save({ description: cleanText(e.target.value, planRoom) });
              }}
              onBlur={() => leave('plan')}
            />
            <Count length={plan.length} max={planRoom} />
          </div>
          <div className="mt-4">
            <IdeaLabels id={labelsId} labels={labels} onChange={(next) => save({ tags: next }, true)} />
          </div>
        </>
      ) : (
        <button
          type="button"
          className="btn btn-plain -ml-1 mt-1"
          onClick={() => {
            setPlanJustOpened(true);
            setPlanOpen(true);
          }}
        >
          Add the plan
        </button>
      )}

      {!fresh && sealBlock}

      {fresh && !isBeingPrepared(board) && (
        <p className="t-caption mt-6 text-ink-soft">Did something that wasn’t on the card? Write it here and daub it.</p>
      )}

      {!fresh && onBack && (
        <button type="button" className="btn btn-outline btn-block mt-6" onClick={onBack}>
          Back to the idea
        </button>
      )}

      {previous && (
        <IdeaBringBack
          open={bringing}
          onOpenChange={setBringing}
          year={previous.year}
          ideas={stillGood}
          onPick={(idea) => {
            fillIn(fromLastYear(idea));
            setBringing(false);
          }}
        />
      )}
    </div>
  );
}
