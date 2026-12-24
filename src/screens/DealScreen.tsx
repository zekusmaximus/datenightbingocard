// Making next year's card from this year's.
//
//   who      whose phone this is, if it has not said (the new card needs to know who made it)
//   which    the ideas that have not happened yet, each with a check box, all checked
//   how      a gift for the other person, or made together
//   make     the chosen ideas are dealt over the new card, around the free space
//
// Somebody may have been quicker. Then this says so, unless that card is a surprise.
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Page } from '@/components/Page';
import { TickMark } from '@/components/give/TickMark';
import { WhosePhone } from '@/components/give/WhosePhone';
import { MAX_CARRIED, dealCarry } from '@/components/give/deal';
import { BringItOver } from '@/components/kept/BringItOver';
import { nextCard } from '@/components/kept/kept';
import { isNextCardSeason } from '@/components/settings/more';
import { DataError } from '@/data/errors';
import { numberWord } from '@/lib/cardCopy';
import { nextBoard, openIdeas } from '@/lib/cards';
import { now } from '@/lib/clock';
import { notify } from '@/lib/notify';
import { useActiveBoard, useBoard, useCard, useMyPersona, useSquares } from '@/stores/card';
import { usePrefs } from '@/stores/prefs';
import { otherPersona, personaName, type Board, type CarryItem, type Persona, type Square } from '@/types';
import '@/components/give/give.css';

const FOCUS_RING =
  'peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink';

interface IdeaRowProps {
  square: Square;
  checked: boolean;
  /** Checked a moment ago, by hand. */
  fresh: boolean;
  onToggle: (id: string) => void;
}

function IdeaRow({ square, checked, fresh, onToggle }: IdeaRowProps) {
  const teaser = (square.teaser ?? '').trim();
  return (
    <li>
      <label className="relative flex min-h-[48px] cursor-pointer items-start gap-3 py-2">
        <input type="checkbox" className="peer visually-hidden" checked={checked} onChange={() => onToggle(square.id)} />
        <TickMark on={checked} fresh={fresh} className={`mt-0.5 ${FOCUS_RING}`} />
        <span className="min-w-0 flex-1 pt-[7px]">
          <span className="t-label block break-words">{square.title}</span>
          {teaser && <span className="t-caption mt-0.5 block break-words italic text-ink-soft">{teaser}</span>}
        </span>
      </label>
    </li>
  );
}

interface HowChoiceProps {
  checked: boolean;
  /** Chosen a moment ago, by hand. */
  fresh: boolean;
  onChoose: () => void;
  title: string;
  line: string;
}

function HowChoice({ checked, fresh, onChoose, title, line }: HowChoiceProps) {
  return (
    <label className={`relative flex cursor-pointer items-start gap-3 border-2 border-hall p-3 ${checked ? 'bg-white' : ''}`}>
      <input type="radio" name="how" className="peer visually-hidden" checked={checked} onChange={onChoose} />
      <TickMark on={checked} round fresh={fresh} className={`mt-0.5 ${FOCUS_RING}`} />
      <span className="min-w-0 flex-1">
        <span className="t-heading block break-words">{title}</span>
        <span className="t-caption mt-1 block">{line}</span>
      </span>
    </label>
  );
}

interface DealFormProps {
  source: Board;
  persona: Persona;
  making: boolean;
  onMake: (carry: CarryItem[], asGift: boolean) => void;
}

function DealForm({ source, persona, making, onMake }: DealFormProps) {
  const next = source.year + 1;
  const other = personaName(source, otherPersona(persona));
  const squares = useSquares(source.id);

  const open = useMemo(() => openIdeas(squares), [squares]);
  // A square that is still sealed stays behind: carried over, its words would be
  // printed on the new card for both of them to read.
  const ideas = useMemo(() => open.filter((s) => !(s.is_surprise && !s.revealed_at)), [open]);
  const sealedBehind = open.length - ideas.length;

  // Kept as what was unchecked, so everything starts checked.
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(() => new Set());
  const [fresh, setFresh] = useState<string | null>(null);
  const [asGift, setAsGift] = useState(true);
  const [howChosen, setHowChosen] = useState(false);
  const chooseHow = (gift: boolean) => {
    setAsGift(gift);
    setHowChosen(true);
  };

  const chosen = ideas.filter((s) => !unchecked.has(s.id));
  const tooMany = Math.max(0, chosen.length - MAX_CARRIED);

  const toggle = (id: string) => {
    setFresh(unchecked.has(id) ? id : null);
    setUnchecked((prev) => {
      const set = new Set(prev);
      if (!set.delete(id)) set.add(id);
      return set;
    });
  };
  const checkAll = () => {
    setFresh(null);
    setUnchecked(new Set());
  };
  const uncheckAll = () => {
    setFresh(null);
    setUnchecked(new Set(ideas.map((s) => s.id)));
  };

  const make = () => {
    if (tooMany > 0 || making) return;
    onMake(dealCarry(source.id, chosen.map((s) => s.id)), asGift);
  };

  return (
    <Page
      title={`Make the ${next} card`}
      backTo="/"
      className="give-paper"
      footer={
        <div className="give-paper">
          <div aria-live="polite">
            {tooMany > 0 && (
              <p className="t-caption mb-3">
                More are checked than the card has room for. It takes {MAX_CARRIED}, because the middle square is the free space. Uncheck{' '}
                {numberWord(tooMany)} to go on.
              </p>
            )}
            {ideas.length > 0 && chosen.length === 0 && <p className="t-caption mb-3 italic">Nothing is checked, so the {next} card starts blank.</p>}
          </div>
          <button type="button" className="btn btn-printed btn-block" disabled={tooMany > 0 || making} onClick={make}>
            {making ? 'Making the card' : 'Make the card'}
          </button>
        </div>
      }
    >
      <fieldset disabled={making} className="min-w-0">
        <legend className="visually-hidden">Make the {next} card</legend>

        <section aria-labelledby="which-heading">
          <h2 id="which-heading" className="t-heading">
            Which ideas still sound good?
          </h2>
          {ideas.length > 0 ? (
            <>
              <p className="t-body mt-2">
                They come along to {next}. The rest stay on the {source.year} card, still good, and can be brought over later.
              </p>
              <div className="mt-1 flex gap-5">
                <button type="button" className="btn btn-plain -ml-1" onClick={checkAll} disabled={chosen.length === ideas.length}>
                  Check all
                </button>
                <button type="button" className="btn btn-plain" onClick={uncheckAll} disabled={chosen.length === 0}>
                  Uncheck all
                </button>
              </div>
              <ul className="mt-1 border-y-2 border-hall py-1">
                {ideas.map((square) => (
                  <IdeaRow key={square.id} square={square} checked={!unchecked.has(square.id)} fresh={fresh === square.id} onToggle={toggle} />
                ))}
              </ul>
            </>
          ) : (
            <p className="t-body mt-2">Nothing is waiting to come along. The {next} card starts blank, ready for new ideas.</p>
          )}
          {sealedBehind > 0 && (
            <p className="t-caption mt-3 italic text-ink-soft">
              Sealed squares are not listed. They stay on the {source.year} card, still sealed.
            </p>
          )}
        </section>

        <section aria-labelledby="how-heading" className="mt-6">
          <h2 id="how-heading" className="t-heading">
            Is it a surprise?
          </h2>
          <div role="radiogroup" aria-labelledby="how-heading" className="mt-3 flex flex-col gap-3">
            <HowChoice
              checked={asGift}
              fresh={howChosen}
              onChoose={() => chooseHow(true)}
              title={`A gift for ${other}`}
              line="Only this phone sees it until you give it."
            />
            <HowChoice
              checked={!asGift}
              fresh={howChosen}
              onChoose={() => chooseHow(false)}
              title="We’re making it together"
              line="It is on both phones right away."
            />
          </div>
        </section>
      </fieldset>
    </Page>
  );
}

export default function DealScreen() {
  const navigate = useNavigate();
  const active = useActiveBoard();
  // Fixed when the screen opens. Making the new card moves this phone onto it, and
  // this screen has to stay with the card it was opened for until it is done.
  const [sourceId] = useState(() => active?.id ?? null);
  const source = useBoard(sourceId);
  const boards = useCard((s) => s.boards);
  const persona = useMyPersona(sourceId);
  const [making, setMaking] = useState(false);

  // (While it is being made here, the new card turning up is no news.)
  const next = source && !making ? nextCard(source, nextBoard(boards, source), persona) : 'none';
  const [hushed] = useState(next === 'hushed');

  // No menu leads here once a surprise has been started. Started while this page is open,
  // it changes nothing on it: a page that closes by itself would tell.
  if (!source || hushed) return <Navigate to="/" replace />;

  const title = `Make the ${source.year + 1} card`;
  // A page opened again after the new card came: this phone is about that one by now.
  const isNew = !making && !isNextCardSeason(source.year, now());

  if (next === 'elsewhere') {
    return (
      <Page title={title} backTo="/" bare>
        <BringItOver board={source} onDone={() => navigate('/', { replace: true })} />
      </Page>
    );
  }
  if (next === 'here' || isNew) {
    const year = isNew ? source.year : source.year + 1;
    return (
      <Page title={`Make the ${year} card`} backTo="/" className="give-paper">
        <p className="t-body" role="status">
          The {year} card is already here.
        </p>
        <Link to="/" replace className="btn btn-printed mt-5">
          Open it
        </Link>
      </Page>
    );
  }

  if (!persona) {
    return (
      <Page title={title} backTo="/" className="give-paper">
        <WhosePhone board={source} reason="So the new card knows who is making it." />
      </Page>
    );
  }

  const make = async (carry: CarryItem[], asGift: boolean) => {
    setMaking(true);
    const { startNextYear, refresh } = useCard.getState();
    try {
      const id = await startNextYear(source.id, carry, asGift);
      const { boards: cards, userId } = useCard.getState();
      if (cards.find((b) => b.id === id)?.created_by === userId) {
        navigate('/', { replace: true });
        return;
      }
      // The other person had just made it, or given it: here it is a card that has
      // arrived, with its opening still to come.
      usePrefs.getState().forgetOpening(id);
    } catch (error) {
      if (error instanceof DataError && error.kind === 'being-prepared') {
        // One of them is making it as a surprise, and the server says so. This phone looks
        // again instead of repeating that: what it may know is on the card itself.
        await refresh({ quiet: true });
        const looked = useCard.getState().boards.find((b) => b.id === source.id);
        if (looked && nextCard(looked, null, persona) !== 'elsewhere') {
          notify.error(`Couldn’t make the ${source.year + 1} card. Nothing was changed.`);
        }
      } else notify.error(error);
    }
    setMaking(false);
  };

  return <DealForm source={source} persona={persona} making={making} onMake={(carry, asGift) => void make(carry, asGift)} />;
}
