// The app's own vocabulary. Rows come from Supabase; these types narrow the loose
// columns (status, persona, size) to the values the app actually uses.

/** Which of the two people: "a" is boards.person_a, "b" is boards.person_b. */
export type Persona = 'a' | 'b';

export type SquareStatus = 'empty' | 'filled' | 'completed';

export interface Board {
  id: string;
  couple_code: string;
  board_title: string;
  year: number;
  person_a: string;
  person_b: string;
  created_at: string;
  updated_at: string;
  /** Last year's card, if this one continues it. */
  previous_board_id: string | null;
  created_by: string | null;
  /** When the card was handed over. Null while one person is still preparing it as a gift. */
  released_at: string | null;
  /** Who prepared it as a gift, if anyone. */
  given_by: Persona | null;
  /** One line from the giver, shown when the card is first opened. */
  dedication: string | null;
  /** When the person it was made for first opened it. */
  opened_at: string | null;
  /** Set when next year's card is handed over: the card is kept and can only gain memories. */
  archived_at: string | null;
  /** Set when someone has started next year's card from this one (it may still be a surprise). */
  next_started_at: string | null;
  /** Which of the two started it as a gift. Their other phones may bring the unfinished card over. */
  next_started_by: Persona | null;
  /** The square the caller picked: what is up next. */
  up_next_square_id: string | null;
  up_next_at: string | null;
}

export interface Square {
  id: string;
  board_id: string;
  /** 0..24, row by row. */
  position: number;
  title: string | null;
  /** A short hint. On a sealed square it is all the other person sees. */
  teaser: string | null;
  description: string | null;
  tags: string[];
  status: SquareStatus;
  /** The calendar day of the date, YYYY-MM-DD, in the phone's own time zone. */
  completed_at: string | null;
  /** Shared notes (the 2026 field; still shown where it has content). */
  date_notes: string | null;
  /** 1 to 5. */
  vibe_rating: number | null;
  updated_at: string;
  /** The free space in the middle: the night the card was opened. */
  is_free: boolean;
  /** Written as a surprise for the other person; behind foil until revealed_at is set. */
  is_surprise: boolean;
  revealed_at: string | null;
  /** Who wrote the idea. */
  author: Persona | null;
  created_by: string | null;
  /** A day the two of them pencilled in for this date. */
  planned_for: string | null;
  /** One line about the date from each of them. */
  line_a: string | null;
  line_b: string | null;
  /** The square on an earlier card this idea was carried over from. */
  carried_from: string | null;
}

export interface Photo {
  id: string;
  board_id: string;
  square_id: string;
  storage_path: string;
  thumb_path: string | null;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  uploaded_at: string;
  uploaded_by: string | null;
}

export interface Member {
  board_id: string;
  user_id: string;
  persona: Persona | null;
  joined_at: string | null;
}

/** Fields of a square that people edit. */
export type SquarePatch = Partial<
  Pick<
    Square,
    | 'title'
    | 'teaser'
    | 'description'
    | 'tags'
    | 'status'
    | 'completed_at'
    | 'date_notes'
    | 'vibe_rating'
    | 'is_surprise'
    | 'revealed_at'
    | 'author'
    | 'planned_for'
    | 'line_a'
    | 'line_b'
    | 'carried_from'
  >
>;

export type BoardPatch = Partial<
  Pick<Board, 'board_title' | 'person_a' | 'person_b' | 'dedication' | 'up_next_square_id' | 'up_next_at'>
>;

/** An idea chosen to come along to next year's card, and where it lands. */
export interface CarryItem {
  square_id: string;
  position: number;
}

export function otherPersona(persona: Persona): Persona {
  return persona === 'a' ? 'b' : 'a';
}

export function personaName(board: Pick<Board, 'person_a' | 'person_b'>, persona: Persona | null | undefined): string {
  if (persona === 'a') return board.person_a;
  if (persona === 'b') return board.person_b;
  return '';
}

/** The five envelopes, from the easiest pattern to the hardest. */
export type PrizeRung = 'first' | 'three' | 'line' | 'two' | 'full';

export interface Prize {
  board_id: string;
  rung: PrizeRung;
  /** Who wrote it; null when they wrote it together. */
  giver: Persona | null;
  /** One sentence: what the winner gets. */
  text: string | null;
  sealed_at: string | null;
  opened_at: string | null;
  /** The day they actually did it. */
  done_on: string | null;
  updated_at: string;
}

export type PrizePatch = Partial<Pick<Prize, 'giver' | 'text' | 'sealed_at' | 'opened_at' | 'done_on'>>;
