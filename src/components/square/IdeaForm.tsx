// Writing an idea. A blank square opens straight onto this form, and "Edit the idea"
// comes back to it. There is no save button: every field saves as it is typed. A new
// idea is kept on this phone until the form is left (see SheetSaver); the other phone
// only learns that someone is writing here.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IdeaCaller, type CalledIdea } from '@/components/caller/IdeaCaller';
import { isSealedByMe, previousBoard, writingHere } from '@/lib/cards';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { useCard } from '@/stores/card';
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

  // What is typed lives here while the form is open; the card catches up behind it.
  const [title, setTitle] = useState(square.title ?? '');
  const [teaser, setTeaser] = useState(square.teaser ?? '');
  const [plan, setPlan] = useState(square.description ?? '');
  const [labels, setLabels] = useState(square.tags);
  const [sealed, setSealed] = useState(isSealedByMe(square, persona));
  const [planOpen, setPlanOpen] = useState(focus === 'plan' || (square.description ?? '').trim() !== '' || square.tags.length > 0);
  const [planJustOpened, setPlanJustOpened] = useState(false);
  const [bringing, setBringing] = useState(false);
  const hadTitle = useRef((square.title ?? '').trim() !== '');

  const titleBox = useRef<HTMLInputElement>(null);
  const teaserBox = useRef<HTMLInputElement>(null);
  const planBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = focus === 'title' ? titleBox.current : focus === 'teaser' ? teaserBox.current : focus === 'plan' ? planBox.current : null;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focus]);

  const otherName = persona ? personaName(board, otherPersona(persona)) : '';
  const canSeal = persona !== null && (fresh || square.author === persona);

  // The other person, if they are writing in this same blank square right now.
  const [alsoWriting] = useState(() => (fresh ? writingHere(square, persona, Date.now()) : null));
  const claimedAt = useRef(0);
  /** Lets the other phone see that this square is being written in, and nothing more. */
  const claim = () => {
    if (!fresh || !persona || Date.now() - claimedAt.current < CLAIM_EVERY_MS) return;
    claimedAt.current = Date.now();
    useCard.getState().claimSquare(square.id, persona);
  };
  useEffect(
    () => () => {
      // Left without a word: the square is free again.
      if (claimedAt.current > 0 && !hadTitle.current) useCard.getState().claimSquare(square.id, null);
    },
    [square.id],
  );

  /**
   * Every change to the title goes through here, because the title decides what the
   * square is: with words it is an idea (and has an author), without them it is blank.
   */
  const writeTitle = (next: string, also: SquarePatch = {}) => {
    setTitle(next);
    const clean = cleanText(next, TITLE_MAX);
    const patch: SquarePatch = { ...also, title: clean };
    if (clean !== null) claim();
    if (clean !== null && !hadTitle.current) {
      if (persona) patch.author = persona;
      if (sealed && persona) {
        patch.is_surprise = true;
        patch.revealed_at = null;
      }
      // From its first letter the square is an idea on this phone's card.
      saver.save(patch, true);
    } else if (clean === null && hadTitle.current) {
      patch.is_surprise = false;
      patch.carried_from = null;
      saver.save(patch, true);
      if (board.up_next_square_id === square.id) {
        useCard
          .getState()
          .setUpNext(board.id, null)
          .catch((error: unknown) => notify.error(error));
      }
    } else {
      saver.save(patch, Object.keys(also).length > 0);
    }
    hadTitle.current = clean !== null;
  };

  const fillFromDeck = (idea: CalledIdea) => {
    const filled = fromCalledIdea(idea);
    setTeaser(filled.teaser ?? '');
    setLabels(filled.tags);
    if (filled.tags.length > 0) setPlanOpen(true);
    writeTitle(filled.title ?? '', { teaser: filled.teaser, tags: filled.tags, carried_from: null });
  };

  const fillFromLastYear = (idea: Square) => {
    const filled = fromLastYear(idea);
    setTeaser(filled.teaser ?? '');
    setPlan(filled.description ?? '');
    setLabels(filled.tags);
    setPlanOpen(filled.description !== null || filled.tags.length > 0);
    writeTitle(filled.title ?? '', {
      teaser: filled.teaser,
      description: filled.description,
      tags: filled.tags,
      carried_from: filled.carried_from,
    });
    setBringing(false);
  };

  const toggleSeal = () => {
    const next = !sealed;
    setSealed(next);
    // A seal with no words under it stays on this phone until there is something to seal.
    if (!hadTitle.current || !persona) return;
    saver.save(next ? { is_surprise: true, revealed_at: null, author: persona } : { is_surprise: false }, true);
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
          maxLength={TITLE_MAX}
          required
          placeholder="A night at the drive-in"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="sentences"
          onChange={(e) => writeTitle(singleLine(e.target.value))}
          onBlur={saver.flush}
          onKeyDown={leaveOnEnter}
        />
        <Count length={title.length} max={TITLE_MAX} />
      </div>

      {fresh && (
        <div className="mt-1 flex flex-col items-start">
          <IdeaCaller onPick={fillFromDeck} exclude={titlesOnCard} />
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
          maxLength={TEASER_MAX}
          placeholder="Bring the good thermos"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="sentences"
          onChange={(e) => {
            const next = singleLine(e.target.value);
            setTeaser(next);
            saver.save({ teaser: cleanText(next, TEASER_MAX) });
          }}
          onBlur={saver.flush}
          onKeyDown={leaveOnEnter}
        />
        <Count length={teaser.length} max={TEASER_MAX} />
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
              maxLength={PLAN_MAX}
              placeholder="Where, when, what to bring."
              autoCapitalize="sentences"
              autoFocus={planJustOpened}
              onChange={(e) => {
                setPlan(e.target.value);
                saver.save({ description: cleanText(e.target.value, PLAN_MAX) });
              }}
              onBlur={saver.flush}
            />
            <Count length={plan.length} max={PLAN_MAX} />
          </div>
          <div className="mt-4">
            <IdeaLabels
              id={labelsId}
              labels={labels}
              onChange={(next) => {
                setLabels(next);
                saver.save({ tags: next }, true);
              }}
            />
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

      {fresh && <p className="t-caption mt-6 text-ink-soft">Did something that wasn't on the card? Write it here and daub it.</p>}

      {!fresh && onBack && (
        <button type="button" className="btn btn-outline btn-block mt-6" onClick={onBack}>
          Back to the idea
        </button>
      )}

      {previous && <IdeaBringBack open={bringing} onOpenChange={setBringing} year={previous.year} ideas={stillGood} onPick={fillFromLastYear} />}
    </div>
  );
}
