// Everything the app asks of the server. Screens and stores never call Supabase
// directly; they call these, and get DataErrors with plain words back when something fails.
import { AUTH_STORAGE_KEY, supabase } from '@/integrations/supabase/client';
import type { Board, BoardPatch, CarryItem, Member, Persona, Photo, Prize, PrizePatch, PrizeRung, Square, SquarePatch } from '@/types';
import { DataError, toDataError } from './errors';

export const PHOTO_BUCKET = 'date_bingo_photos';
/** Signed photo links are refreshed whenever the app loads; a week covers long-open tabs. */
const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7;

// ---------------------------------------------------------------- session

/**
 * Who this phone is signed in as, or null when it has no sign-in. Throws "offline" when
 * there is one but it has run out and cannot be renewed just now: that is not the same
 * as being signed out, and must not be treated as a reason to start over.
 */
export async function currentUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  if (error) {
    const e = toDataError(error, "Couldn't check whether this phone is signed in.");
    if (e.kind === 'offline') throw e;
    // The server no longer accepts this sign-in; the client has already let go of it.
  }
  return null;
}

/**
 * Every request below is made as this phone. Without a live sign-in the client would
 * quietly fall back to the public key and the server would answer as if to a stranger:
 * empty lists, and saves that change nothing. So each one checks first.
 */
async function asThisPhone(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw new DataError('signed-out', 'This phone lost its sign-in. Close the app and open it again to get back on the card.');
  return id;
}

/** Each phone is its own anonymous account; the couple code links it to a card. */
export async function signInThisPhone(): Promise<string> {
  const existing = await currentUserId();
  if (existing) return existing;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) throw toDataError(error, "Couldn't sign this phone in. Try again in a moment.");
  return data.user.id;
}

// ---------------------------------------------------------------- reading

export interface CardData {
  boards: Board[];
  squares: Square[];
  photos: Photo[];
  members: Member[];
  prizes: Prize[];
  /** False when the database has not had the 2027 migration applied. */
  schemaReady: boolean;
}

/**
 * Everything this phone can see: every year's card it is on, with squares, photo
 * records and members. Small by nature (25 squares a year), so it is always fetched whole.
 */
export async function fetchCards(): Promise<CardData> {
  await asThisPhone();
  // Puts this phone on any card that has been handed over since it last looked.
  let schemaReady = true;
  const sync = await supabase.rpc('sync_my_cards');
  if (sync.error) {
    const e = toDataError(sync.error, "Couldn't load your card.");
    if (e.kind === 'schema-outdated') schemaReady = false;
    else throw e;
  }

  const [boards, squares, photos, members, prizes] = await Promise.all([
    supabase.from('boards').select('*').order('year', { ascending: true }),
    supabase.from('squares').select('*').order('position', { ascending: true }),
    supabase.from('photos').select('*').order('uploaded_at', { ascending: true }),
    supabase.from('board_members').select('*'),
    supabase.from('prizes').select('*'),
  ]);
  for (const result of [boards, squares, photos, members]) {
    if (result.error) throw toDataError(result.error, "Couldn't load your card.");
  }
  // The envelopes table arrives with the 2027 migration; without it the card still loads.
  if (prizes.error) {
    const e = toDataError(prizes.error, "Couldn't load your card.");
    if (e.kind === 'offline') throw e;
    schemaReady = false;
  }

  return {
    boards: (boards.data ?? []) as unknown as Board[],
    squares: (squares.data ?? []) as unknown as Square[],
    photos: (photos.data ?? []) as unknown as Photo[],
    members: (members.data ?? []) as unknown as Member[],
    prizes: (prizes.data ?? []) as unknown as Prize[],
    schemaReady,
  };
}

/** Signed links for photo files, keyed by storage path. Missing files are left out. */
export async function signPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error) throw toDataError(error, "Couldn't load your photos.");
  const urls: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl;
  }
  return urls;
}

// ---------------------------------------------------------------- cards

export interface NewCardInput {
  personA: string;
  personB: string;
  year: number;
}

export async function createCard(input: NewCardInput): Promise<string> {
  await signInThisPhone();
  const { data, error } = await supabase.rpc('create_board_with_squares', {
    p_person_a: input.personA,
    p_person_b: input.personB,
    p_year: input.year,
    p_free_space: true,
  });
  if (error || !data) throw toDataError(error, "Couldn't start the card. Try again in a moment.");
  return data;
}

/** Squares as the server has them right now: what edits that waited are checked against. */
export async function fetchSquares(ids: string[]): Promise<Square[]> {
  if (ids.length === 0) return [];
  await asThisPhone();
  const { data, error } = await supabase.from('squares').select('*').in('id', ids);
  if (error) throw toDataError(error, "Couldn't reach the card.");
  return (data ?? []) as unknown as Square[];
}

/** Puts this phone on the card the code belongs to, and on the couple's other years. */
export async function joinCard(code: string): Promise<string> {
  await signInThisPhone();
  const { data, error } = await supabase.rpc('join_board_by_code', { p_couple_code: code, p_all_years: true });
  if (error || !data) throw toDataError(error, "Couldn't join the card. Try again in a moment.");
  return data;
}

export async function startNextYear(boardId: string, carry: CarryItem[], asGift: boolean): Promise<string> {
  await asThisPhone();
  const { data, error } = await supabase.rpc('start_next_year', {
    p_board_id: boardId,
    p_carry: carry as unknown as never,
    p_as_gift: asGift,
  });
  if (error || !data) throw toDataError(error, "Couldn't start next year's card. Try again in a moment.");
  return data;
}

/**
 * Brings a gift that is still being prepared onto this phone. Only for a phone that
 * says it belongs to the person preparing it (see claim_prepared_card in the migration).
 */
export async function claimPreparedCard(previousBoardId: string): Promise<string> {
  await asThisPhone();
  const { data, error } = await supabase.rpc('claim_prepared_card', { p_board_id: previousBoardId });
  if (error || !data) throw toDataError(error, "Couldn't bring the card over. Open it on the phone you started it on.");
  return data;
}

/** Hands a prepared card over: it appears on every phone from last year's card. */
export async function giveCard(boardId: string): Promise<string> {
  await asThisPhone();
  const { data, error } = await supabase.rpc('give_board', { p_board_id: boardId });
  if (error || !data) throw toDataError(error, "Couldn't hand the card over. Try again in a moment.");
  return data;
}

export async function markCardOpened(boardId: string): Promise<void> {
  await asThisPhone();
  const { error } = await supabase.rpc('mark_board_opened', { p_board_id: boardId });
  if (error) throw toDataError(error, "Couldn't save that the card was opened.");
}

export async function setMyPersona(boardId: string, persona: Persona): Promise<void> {
  await asThisPhone();
  const { error } = await supabase.rpc('set_my_persona', { p_board_id: boardId, p_persona: persona });
  if (error) throw toDataError(error, "Couldn't save whose phone this is.");
}

export async function regenerateCode(boardId: string): Promise<string> {
  await asThisPhone();
  const { data, error } = await supabase.rpc('regenerate_couple_code', { p_board_id: boardId });
  if (error || !data) throw toDataError(error, "Couldn't make a new code. Try again in a moment.");
  return data;
}

export async function updateBoard(boardId: string, patch: BoardPatch): Promise<Board> {
  await asThisPhone();
  const { data, error } = await supabase.from('boards').update(patch).eq('id', boardId).select('*').single();
  if (error || !data) throw toDataError(error, "Couldn't save that. Check your connection and try again.");
  return data as unknown as Board;
}

// ---------------------------------------------------------------- squares

export async function updateSquare(squareId: string, patch: SquarePatch): Promise<Square> {
  await asThisPhone();
  const { data, error } = await supabase.from('squares').update(patch).eq('id', squareId).select('*').single();
  if (error || !data) throw toDataError(error, "Couldn't save that. Check your connection and try again.");
  return data as unknown as Square;
}

// ---------------------------------------------------------------- envelopes

/** Writes or changes one envelope of a card. */
export async function savePrize(boardId: string, rung: PrizeRung, patch: PrizePatch): Promise<Prize> {
  await asThisPhone();
  const { data, error } = await supabase
    .from('prizes')
    .upsert({ board_id: boardId, rung, ...patch }, { onConflict: 'board_id,rung' })
    .select('*')
    .single();
  if (error || !data) throw toDataError(error, "Couldn't save the envelope. Check your connection and try again.");
  return data as unknown as Prize;
}

// ---------------------------------------------------------------- photos

export interface PhotoUpload {
  boardId: string;
  squareId: string;
  full: Blob;
  thumb: Blob | null;
  width: number | null;
  height: number | null;
}

/** Stores the photo file (and its thumbnail), then the record that points at them. */
export async function uploadPhoto(input: PhotoUpload): Promise<Photo> {
  const userId = await asThisPhone();
  const id = crypto.randomUUID();
  const path = `${input.boardId}/${input.squareId}/${id}`;
  const thumbPath = input.thumb ? `${path}_t` : null;
  const bucket = supabase.storage.from(PHOTO_BUCKET);

  const upload = await bucket.upload(path, input.full, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (upload.error) {
    const e = toDataError(upload.error, "The photo didn't upload. Try again.");
    throw e.kind === 'unknown' ? new DataError('photo-refused', "The photo didn't upload. Try again.", upload.error) : e;
  }
  if (input.thumb && thumbPath) {
    const thumbUpload = await bucket.upload(thumbPath, input.thumb, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (thumbUpload.error) {
      await bucket.remove([path]);
      throw toDataError(thumbUpload.error, "The photo didn't upload. Try again.");
    }
  }

  const { data, error } = await supabase
    .from('photos')
    .insert({
      board_id: input.boardId,
      square_id: input.squareId,
      storage_path: path,
      thumb_path: thumbPath,
      mime: 'image/jpeg',
      bytes: input.full.size + (input.thumb?.size ?? 0),
      width: input.width,
      height: input.height,
      uploaded_by: userId,
    })
    .select('*')
    .single();
  if (error || !data) {
    const failure = toDataError(error, "The photo didn't upload. Try again.");
    // Take the files back only when the record was definitely refused. If the answer
    // was lost on the way, the record may well exist: files without a record are only
    // unused space, but a record without files is a blank print that counts as one of
    // the three, and on a kept card can never be removed.
    if (failure.kind !== 'offline') await bucket.remove(thumbPath ? [path, thumbPath] : [path]);
    throw failure;
  }
  return data as unknown as Photo;
}

export async function deletePhoto(photo: Photo): Promise<void> {
  await asThisPhone();
  // Record first: a record without a file shows as a broken picture, a file without a
  // record is only unused space.
  const { error } = await supabase.from('photos').delete().eq('id', photo.id);
  if (error) throw toDataError(error, "Couldn't remove the photo. Try again.");
  const paths = photo.thumb_path ? [photo.storage_path, photo.thumb_path] : [photo.storage_path];
  await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  // Removals are not announced to other phones (see the migration, "Live sync"), so
  // touch the square the photo was on: that change is, and the other phone looks again.
  await supabase.from('squares').update({ updated_at: new Date().toISOString() }).eq('id', photo.square_id);
}

// ---------------------------------------------------------------- whole-card operations

/**
 * Clears a card back to blank squares: ideas, dates, notes and photos all go.
 * The free space stays a free space. Past years cannot be reset from the app.
 */
export async function resetCard(boardId: string): Promise<void> {
  await asThisPhone();
  const { data: photos, error: photoError } = await supabase.from('photos').select('*').eq('board_id', boardId);
  if (photoError) throw toDataError(photoError, "Couldn't reset the card. Nothing was changed.");
  const rows = (photos ?? []) as unknown as Photo[];
  if (rows.length > 0) {
    const paths = rows.flatMap((p) => (p.thumb_path ? [p.storage_path, p.thumb_path] : [p.storage_path]));
    const { error: deleteError } = await supabase.from('photos').delete().eq('board_id', boardId);
    if (deleteError) throw toDataError(deleteError, "Couldn't reset the card. Nothing was changed.");
    await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  }

  const blank = {
    teaser: null,
    description: null,
    tags: [],
    completed_at: null,
    date_notes: null,
    vibe_rating: null,
    is_surprise: false,
    revealed_at: null,
    author: null,
    planned_for: null,
    line_a: null,
    line_b: null,
    carried_from: null,
  };
  const clearBoard = await supabase.from('boards').update({ up_next_square_id: null, up_next_at: null }).eq('id', boardId);
  if (clearBoard.error) throw toDataError(clearBoard.error, "Couldn't reset the card.");
  const ideas = await supabase
    .from('squares')
    .update({ ...blank, title: null, status: 'empty' })
    .eq('board_id', boardId)
    .eq('is_free', false);
  if (ideas.error) throw toDataError(ideas.error, "Couldn't reset the card.");
  const free = await supabase
    .from('squares')
    .update({ ...blank, title: 'Free space', status: 'filled' })
    .eq('board_id', boardId)
    .eq('is_free', true);
  if (free.error) throw toDataError(free.error, "Couldn't reset the card.");
}

/** Everything about the couple's cards as plain data, for a backup file. */
export async function exportCards(): Promise<{
  exportedAt: string;
  boards: Board[];
  squares: Square[];
  photos: Photo[];
  prizes: Prize[];
}> {
  const data = await fetchCards();
  return {
    exportedAt: new Date().toISOString(),
    boards: data.boards,
    squares: data.squares,
    photos: data.photos,
    prizes: data.prizes,
  };
}

// ---------------------------------------------------------------- remembering the card across lost sessions

export interface RememberedCard {
  code: string | null;
  persona: Persona | null;
}

const NOTHING_REMEMBERED: RememberedCard = { code: null, persona: null };

/**
 * Asks the server which card this browser belongs to (a first-party cookie it set
 * earlier). This is how a phone gets its card back after the browser has cleared the
 * site's storage. Never throws: no cookie, no connection and no endpoint all mean
 * "nothing remembered".
 */
export async function recallCard(): Promise<RememberedCard> {
  try {
    const res = await fetch('/api/session', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return NOTHING_REMEMBERED;
    const body = (await res.json()) as Partial<RememberedCard>;
    return {
      code: typeof body.code === 'string' ? body.code : null,
      persona: body.persona === 'a' || body.persona === 'b' ? body.persona : null,
    };
  } catch {
    return NOTHING_REMEMBERED;
  }
}

/** Best effort; a failure only means the next recovery needs the code typed in. */
export async function rememberCard(code: string, persona: Persona | null): Promise<void> {
  try {
    const res = await fetch('/api/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, persona }),
    });
    // Read the answer to the end so the connection is released straight away.
    await res.text();
  } catch {
    // Nothing to do.
  }
}

/** Clears the remembering cookie. False when the server could not be told. */
export async function forgetCard(): Promise<boolean> {
  try {
    const res = await fetch('/api/session', { method: 'DELETE', credentials: 'same-origin' });
    await res.text();
    return res.ok;
  } catch {
    return false;
  }
}

/** Forgets the sign-in on this phone, whether or not the server can be told about it. */
export async function signOutThisPhone(): Promise<void> {
  await forgetCard();
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // The part that matters is below.
  }
  // With no connection the client keeps the sign-in and only reports an error.
  for (const suffix of ['', '-code-verifier', '-user']) localStorage.removeItem(AUTH_STORAGE_KEY + suffix);
}
