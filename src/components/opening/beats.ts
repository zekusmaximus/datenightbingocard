// The opening's script: who it speaks to, what last year's card has to show, and the
// list of beats that follows. Pure, so the whole show can be checked without a browser,
// and written against "the card before this one", so next December it plays from the
// 2027 card as it does from the 2026 one.
import { coupleNames, numberWord } from '@/lib/cardCopy';
import { keptDates, openIdeas, photosOf } from '@/lib/cards';
import { monthName } from '@/lib/dates';
import { tonightOrToday } from '@/lib/tonight';
import { otherPersona, personaName, type Board, type Photo, type Prize, type Square } from '@/types';
import { pickWords, trimWords } from './words';

export interface Cast {
  /** Who the show speaks to: the person the card was made for, or both of them. */
  recipient: string;
  /** Who made the card as a gift. Null when they made it together. */
  giver: string | null;
}

export interface ScenePhoto {
  /** Storage path of the photo at full size: the snapshot is the scene. */
  path: string;
  width: number | null;
  height: number | null;
}

/** One date that happened, as the scene it gets. */
export interface DateScene {
  squareId: string;
  position: number;
  title: string;
  /** "January". Month only, never the day: the 2026 app stored the day the box was ticked, which can be a day out. */
  month: string | null;
  /** Their own words, already trimmed. Shown in quotes. */
  words: string | null;
  /** Said plainly, without quotes, when they left no words of their own. */
  aside: string | null;
  photo: ScenePhoto | null;
}

export type Beat =
  /** Two lines and "Open it". */
  | { kind: 'cover' }
  /** Last year's card, whole; then the dates that happened lift off it. */
  | { kind: 'card' }
  /** One date that happened. */
  | { kind: 'date'; scene: number }
  /** The ideas that did not happen gather at the foot. */
  | { kind: 'rest' }
  /** The card turns over: the giver's line. */
  | { kind: 'back' }
  /** Night, the ball, the flood, the year. */
  | { kind: 'ball' }
  /** The new card prints and waits for the first daub. */
  | { kind: 'daub' }
  /** The first envelope. */
  | { kind: 'envelope' };

export type BeatKind = Beat['kind'];

export interface BackLine {
  text: string;
  /** The giver's name when the line is theirs; null for the line the show supplies. */
  signedBy: string | null;
}

export interface Lines {
  cover: readonly [string, string];
  /** "Your 2026 card." */
  lastCard: string;
  /** What the card beat ends on: "These four came true.", or the line for a quiet year. */
  afterCard: string;
  rest: string;
  back: BackLine;
  /** "The middle square is tonight.": what the new card asks for. */
  middle: string;
  /** Null when there is no envelope to show. */
  envelope: string | null;
}

export interface Script {
  cast: Cast;
  beats: Beat[];
  scenes: DateScene[];
  /** Positions on last year's card where a date happened, oldest date first. */
  kept: number[];
  /** Positions of last year's ideas that have not happened. */
  rest: number[];
  /** Nothing was daubed last year. */
  quiet: boolean;
  lines: Lines;
}

export interface ShowInput {
  board: Board;
  /** The card before this one, when this phone can see it. */
  previous: Board | null;
  /** Last year's squares. */
  previousSquares: readonly Square[];
  /** Photos of last year's card (others are ignored). */
  photos: readonly Photo[];
  /** This card's envelopes. */
  prizes: readonly Prize[];
  /** When it is being played: "tonight" is only said in the evening. */
  at: Date;
}

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

export function castOf(board: Pick<Board, 'person_a' | 'person_b' | 'given_by'>): Cast {
  const giver = board.given_by ? tidy(personaName(board, board.given_by)) : '';
  const recipient = board.given_by ? tidy(personaName(board, otherPersona(board.given_by))) : '';
  // A gift needs both names to be spoken; without them the show speaks to the pair.
  if (!giver || !recipient) return { recipient: coupleNames(board), giver: null };
  return { recipient, giver };
}

/**
 * "These four came true." Says what happened and points at it (the squares are lifting
 * off the card as it is read); it never sets them against what the card held.
 */
export function cameTrueLine(count: number): string {
  if (count === 1) return 'This one came true.';
  return `These ${numberWord(count)} came true.`;
}

/** The giver's own line for the back of the card, or the show's when there is none. `quiet`: no date happened last year. */
export function backLineOf(board: Pick<Board, 'dedication' | 'year'>, cast: Cast, quiet = false): BackLine {
  // The show adds the quotation marks; a pair typed around the whole line would double them.
  const typed = (board.dedication ?? '').trim();
  const wrapped = /^["“”]([^"“”]*)["“”]$/.exec(typed);
  const words = (wrapped ? wrapped[1] : typed).trim();
  if (cast.giver && words) return { text: words, signedBy: cast.giver };
  return { text: quiet ? `Here comes ${board.year}.` : `More of these in ${board.year}.`, signedBy: null };
}

/** The first envelope is shown when it has something in it and has not been opened. */
export function envelopeLineOf(board: Pick<Board, 'id' | 'year' | 'person_a' | 'person_b'>, prizes: readonly Prize[]): string | null {
  const first = prizes.find((p) => p.board_id === board.id && p.rung === 'first');
  if (!first || first.opened_at || tidy(first.text) === '') return null;
  const from = first.giver ? tidy(personaName(board, first.giver)) : '';
  return `${from ? `From ${from}.` : 'From both of you.'} It opens on your first date of ${board.year}.`;
}

/**
 * The new card as it was when it was handed over: nothing daubed, every surprise still
 * sealed. The show prints this whenever it is watched, so a replay in July looks the
 * way New Year's Eve did.
 */
export function cardAsGiven(squares: readonly Square[]): Square[] {
  return squares.map((square) => {
    const daubed = square.status === 'completed';
    const scratched = square.is_surprise && square.revealed_at !== null;
    if (!daubed && !scratched) return square;
    return {
      ...square,
      status: daubed ? (square.is_free || tidy(square.title) !== '' ? 'filled' : 'empty') : square.status,
      completed_at: daubed ? null : square.completed_at,
      revealed_at: square.is_surprise ? null : square.revealed_at,
    };
  });
}

function sceneOf(square: Square, photos: readonly Photo[]): DateScene {
  const words = pickWords(square);
  const photo = photosOf(photos, square.id)[0];
  return {
    squareId: square.id,
    position: square.position,
    title: tidy(square.title) || (square.is_free ? 'Free space' : 'A date'),
    month: monthName(square.completed_at) || null,
    words: words ? trimWords(words) : null,
    aside: !words && square.is_free ? 'The night the card was opened.' : null,
    photo: photo ? { path: photo.storage_path, width: photo.width, height: photo.height } : null,
  };
}

export function buildScript({ board, previous, previousSquares, photos, prizes, at }: ShowInput): Script {
  const cast = castOf(board);
  const when = tonightOrToday(at);
  const lastYear = previous && previousSquares.length > 0 ? previous : null;
  const keptSquares = lastYear ? keptDates(previousSquares) : [];
  const scenes = keptSquares.map((square) => sceneOf(square, photos));
  const rest = lastYear ? openIdeas(previousSquares).map((s) => s.position) : [];
  const quiet = keptSquares.length === 0;
  const envelope = envelopeLineOf(board, prizes);

  const beats: Beat[] = [{ kind: 'cover' }];
  if (lastYear) {
    beats.push({ kind: 'card' });
    scenes.forEach((_, scene) => beats.push({ kind: 'date', scene }));
    // "The rest" needs both halves: something that happened, and something that did not.
    if (!quiet && rest.length > 0) beats.push({ kind: 'rest' });
    beats.push({ kind: 'back' });
  }
  beats.push({ kind: 'ball' }, { kind: 'daub' });
  if (envelope) beats.push({ kind: 'envelope' });

  return {
    cast,
    beats,
    scenes,
    kept: keptSquares.map((s) => s.position),
    rest,
    quiet,
    lines: {
      cover: cast.giver
        ? [`${cast.recipient}.`, `${cast.giver} made you something.`]
        : [`${cast.recipient}.`, `Your ${board.year} card is ready.`],
      lastCard: lastYear ? `Your ${lastYear.year} card.` : '',
      afterCard: quiet ? `A quiet year on the card. This one starts ${when}.` : cameTrueLine(keptSquares.length),
      rest: 'The rest are still good.',
      back: backLineOf(board, cast, quiet),
      middle: `The middle square is ${when}.`,
      envelope,
    },
  };
}
