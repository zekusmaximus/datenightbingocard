-- =====================================================================
-- Date Bingo, 2027 edition
--
-- Additive. No table, column, row or stored photo that exists today is
-- dropped, rewritten or deleted. The only removals are two permissive
-- INSERT policies whose job is done by the functions below; a third is
-- replaced by a stricter one of the same name.
--
-- The 2026 app keeps working against this schema, so a phone that still
-- has last year's build cached is not broken while it updates.
--
-- Safe to run more than once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cards (boards): one per year, linked into a chain
-- ---------------------------------------------------------------------
alter table public.boards
  add column if not exists previous_board_id uuid references public.boards(id) on delete set null,
  add column if not exists created_by uuid,
  add column if not exists released_at timestamptz,
  add column if not exists given_by text,
  add column if not exists dedication text,
  add column if not exists opened_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists next_started_at timestamptz,
  add column if not exists next_started_by text,
  add column if not exists up_next_square_id uuid,
  add column if not exists up_next_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'boards_given_by_check') then
    alter table public.boards
      add constraint boards_given_by_check check (given_by is null or given_by in ('a', 'b'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'boards_dedication_length') then
    alter table public.boards
      add constraint boards_dedication_length check (dedication is null or char_length(dedication) <= 400);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'boards_next_started_by_check') then
    alter table public.boards
      add constraint boards_next_started_by_check check (next_started_by is null or next_started_by in ('a', 'b'));
  end if;
  -- Generous ceilings (the app's own are far lower): nobody fills the database with one field.
  if not exists (select 1 from pg_constraint where conname = 'boards_text_lengths') then
    alter table public.boards
      add constraint boards_text_lengths check (
        char_length(board_title) <= 120 and char_length(person_a) <= 60 and char_length(person_b) <= 60
      );
  end if;
end $$;

comment on column public.boards.previous_board_id is 'Last year''s card. A card has at most one successor.';
comment on column public.boards.released_at is 'When the card was handed over. Until then only the person preparing it can see it.';
comment on column public.boards.given_by is 'Which of the two prepared the card as a gift (a or b); null when they started it together.';
comment on column public.boards.dedication is 'One line from the giver, shown when the card is opened for the first time.';
comment on column public.boards.opened_at is 'When the other person first opened the card.';
comment on column public.boards.archived_at is 'Set when next year''s card is handed over. A kept card can gain memories but its ideas and photos can no longer be removed.';
comment on column public.boards.next_started_at is 'Set when someone starts next year''s card from this one. Phones use it to stop offering to start another; it says nothing about what is on the new card.';
comment on column public.boards.next_started_by is 'Which of the two started next year''s card as a gift (a or b). Lets that person''s other phones bring the unfinished card over (claim_prepared_card); the other person''s phones show nothing.';
comment on column public.boards.up_next_square_id is 'The date the caller picked: the square that is up next.';

-- Cards that existed before this migration were always visible to both people.
-- (created_by is new, so it is null exactly on those rows; a card being prepared in
-- secret always has it set and is left alone if this file runs again.)
update public.boards
set released_at = created_at
where released_at is null and created_by is null;

-- At most one "next year" per card, so two phones tapping at once cannot fork the chain.
create unique index if not exists boards_previous_board_id_key
  on public.boards (previous_board_id)
  where previous_board_id is not null;

drop trigger if exists update_boards_updated_at on public.boards;
create trigger update_boards_updated_at
before update on public.boards
for each row
execute function public.update_updated_at_column();

-- ---------------------------------------------------------------------
-- 2. Members: which of the two people is holding this phone
-- ---------------------------------------------------------------------
alter table public.board_members
  add column if not exists persona text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'board_members_persona_check') then
    alter table public.board_members
      add constraint board_members_persona_check check (persona is null or persona in ('a', 'b'));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Squares: surprises, plans, provenance
-- ---------------------------------------------------------------------
alter table public.squares
  add column if not exists is_free boolean not null default false,
  add column if not exists is_surprise boolean not null default false,
  add column if not exists revealed_at timestamptz,
  add column if not exists author text,
  add column if not exists created_by uuid,
  add column if not exists planned_for date,
  add column if not exists line_a text,
  add column if not exists line_b text,
  add column if not exists carried_from uuid references public.squares(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'squares_author_check') then
    alter table public.squares
      add constraint squares_author_check check (author is null or author in ('a', 'b'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'boards_up_next_square_id_fkey') then
    alter table public.boards
      add constraint boards_up_next_square_id_fkey
      foreign key (up_next_square_id) references public.squares(id) on delete set null;
  end if;
  -- Generous ceilings (the app's own are far lower): nobody fills the database with one field.
  if not exists (select 1 from pg_constraint where conname = 'squares_text_lengths') then
    alter table public.squares
      add constraint squares_text_lengths check (
        char_length(coalesce(title, '')) <= 200
        and char_length(coalesce(teaser, '')) <= 400
        and char_length(coalesce(description, '')) <= 4000
        and char_length(coalesce(date_notes, '')) <= 8000
        and char_length(coalesce(line_a, '')) <= 1000
        and char_length(coalesce(line_b, '')) <= 1000
        and coalesce(cardinality(tags), 0) <= 12
        and char_length(array_to_string(tags, '')) <= 600
      );
  end if;
end $$;

comment on column public.squares.is_free is 'The free space in the middle: the night the card was opened.';
comment on column public.squares.is_surprise is 'Written by one person as a surprise for the other; hidden behind foil until revealed_at is set.';
comment on column public.squares.line_a is 'One line about the date from person A; line_b is person B''s.';
comment on column public.squares.carried_from is 'The square on an earlier card this idea was carried over from.';

-- ---------------------------------------------------------------------
-- 4. Photos: thumbnails, dimensions, captions
-- ---------------------------------------------------------------------
alter table public.photos
  add column if not exists thumb_path text,
  add column if not exists width int,
  add column if not exists height int,
  add column if not exists uploaded_by uuid;

-- ---------------------------------------------------------------------
-- 5. Close two holes in the 2026 policies
-- ---------------------------------------------------------------------
-- Anyone signed in could add themselves to any card whose id they knew (ids appear in
-- photo URLs), and could insert cards directly. Both go through functions now.
drop policy if exists "Users can insert themselves as board members" on public.board_members;
drop policy if exists "Anyone can insert boards" on public.boards;

-- A photo belongs to a square on the same card. (Before, a photo row on one card could
-- point at a square on another.)
drop policy if exists "Users can insert photos for their boards" on public.photos;
create policy "Users can insert photos for their boards"
on public.photos for insert
with check (
  public.is_board_member(board_id)
  and exists (select 1 from public.squares s where s.id = square_id and s.board_id = photos.board_id)
);

-- Members may rename the card and the two people, write the dedication and set what
-- is up next. The couple code, the year, the link to last year and the hand-over only
-- change through functions.
revoke update on public.boards from anon, authenticated;
grant update (board_title, person_a, person_b, dedication, up_next_square_id, up_next_at)
  on public.boards to authenticated;

-- Neither app empties a table, adds triggers or declares foreign keys. Row-level
-- security does not apply to TRUNCATE, so the right to do it is taken away.
revoke truncate, trigger, references on public.boards, public.board_members, public.squares, public.photos
  from anon, authenticated;

-- ---------------------------------------------------------------------
-- 5b. Envelopes: what the two of them play for
-- ---------------------------------------------------------------------
-- Five rungs, one envelope each. An envelope holds one sentence written by its giver
-- (or by both, when giver is null) and is opened when its pattern is on the card.
create table if not exists public.prizes (
  board_id uuid not null references public.boards(id) on delete cascade,
  rung text not null check (rung in ('first', 'three', 'line', 'two', 'full')),
  giver text check (giver is null or giver in ('a', 'b')),
  text text check (text is null or char_length(text) <= 280),
  sealed_at timestamptz,
  opened_at timestamptz,
  done_on date,
  updated_at timestamptz not null default now(),
  primary key (board_id, rung)
);

alter table public.prizes enable row level security;

drop policy if exists "Members can view prizes" on public.prizes;
create policy "Members can view prizes"
on public.prizes for select
using (public.is_board_member(board_id));

drop policy if exists "Members can add prizes" on public.prizes;
create policy "Members can add prizes"
on public.prizes for insert
with check (public.is_board_member(board_id));

drop policy if exists "Members can update prizes" on public.prizes;
create policy "Members can update prizes"
on public.prizes for update
using (public.is_board_member(board_id))
with check (public.is_board_member(board_id));

-- Said outright rather than left to the project's default privileges.
grant select, insert, update on public.prizes to authenticated;
revoke truncate, trigger, references on public.prizes from anon, authenticated;

drop trigger if exists update_prizes_updated_at on public.prizes;
create trigger update_prizes_updated_at
before update on public.prizes
for each row
execute function public.update_updated_at_column();

-- ---------------------------------------------------------------------
-- 5c. A kept card stays kept
-- ---------------------------------------------------------------------
-- Once next year's card has been handed over, last year's card is a keepsake: dates
-- can still be marked done late and memories added, but its ideas cannot be rewritten
-- or blanked and its photos cannot be deleted. This also stops the 2026 app's
-- "Reset Board" (and any future bug) from wiping a year that is over.
create or replace function public.is_board_archived(p_board_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.boards where id = p_board_id and archived_at is not null);
$$;

create or replace function public.guard_kept_square()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_board_archived(old.board_id) then
    if tg_op = 'DELETE' then
      raise exception 'This card is kept: its squares cannot be removed' using errcode = '42501';
    end if;
    if new.board_id is distinct from old.board_id
       or new.position is distinct from old.position
       or new.title is distinct from old.title
       or new.teaser is distinct from old.teaser
       or new.description is distinct from old.description
       or new.tags is distinct from old.tags
       or new.is_free is distinct from old.is_free then
      raise exception 'This card is kept: its ideas can no longer be changed' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_kept_square on public.squares;
create trigger guard_kept_square
before update or delete on public.squares
for each row
execute function public.guard_kept_square();

-- The apps change one square at a time. One statement that changes many squares of a
-- kept card is a wipe (a stale or broken client), whatever columns it touches.
create or replace function public.guard_kept_bulk()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rows int;
begin
  select count(*) into v_rows from old_rows o where public.is_board_archived(o.board_id);
  if v_rows > 1 then
    raise exception 'This card is kept: its squares change one at a time' using errcode = '42501';
  end if;
  return null;
end;
$$;

drop trigger if exists guard_kept_bulk on public.squares;
create trigger guard_kept_bulk
after update on public.squares
referencing old table as old_rows
for each statement
execute function public.guard_kept_bulk();

-- What was in an envelope when it was opened stays in it once the card is kept.
create or replace function public.guard_kept_prize()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.opened_at is not null and public.is_board_archived(old.board_id) then
    if new.text is distinct from old.text
       or new.giver is distinct from old.giver
       or new.opened_at is distinct from old.opened_at
       or new.board_id is distinct from old.board_id
       or new.rung is distinct from old.rung then
      raise exception 'This card is kept: an opened envelope stays as it was' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_kept_prize on public.prizes;
create trigger guard_kept_prize
before update on public.prizes
for each row
execute function public.guard_kept_prize();

-- The line the giver wrote is part of the moment the card was opened: after that it stays.
create or replace function public.guard_opened_line()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.opened_at is not null and new.dedication is distinct from old.dedication then
    raise exception 'The card has been opened: its line stays as it was' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_opened_line on public.boards;
create trigger guard_opened_line
before update on public.boards
for each row
execute function public.guard_opened_line();

create or replace function public.guard_kept_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_board_archived(old.board_id) then
    raise exception 'This card is kept: its photos cannot be removed' using errcode = '42501';
  end if;
  return old;
end;
$$;

drop trigger if exists guard_kept_photo on public.photos;
create trigger guard_kept_photo
before delete on public.photos
for each row
execute function public.guard_kept_photo();

-- The stored files of a kept card cannot be deleted either. Restrictive: it narrows
-- the existing "Board members can delete photos" policy rather than replacing it.
create or replace function public.photo_path_is_kept(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  return public.is_board_archived(v_folder::uuid);
end;
$$;

drop policy if exists "Kept cards keep their photos" on storage.objects;
create policy "Kept cards keep their photos"
on storage.objects as restrictive for delete
using (bucket_id <> 'date_bingo_photos' or not public.photo_path_is_kept(name));

-- ---------------------------------------------------------------------
-- 6. Functions
-- ---------------------------------------------------------------------

-- Couple codes are the key to a card, so they come from the server's strong random
-- source (gen_random_uuid) rather than random().
create or replace function public.generate_couple_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789'; -- 31 characters, no look-alikes
  bytes bytea := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
  result text := '';
  picked int := 0;
  i int := 0;
  b int;
begin
  while picked < 16 loop
    -- Bytes 6 and 8 of a UUID hold fixed version bits; skip them.
    if (i % 16) not in (6, 8) then
      b := get_byte(bytes, i);
      -- 248 = 8 x 31. Dropping the tail keeps every character equally likely.
      if b < 248 then
        result := result || substr(alphabet, (b % 31) + 1, 1);
        picked := picked + 1;
        if picked in (4, 8, 12) then
          result := result || '-';
        end if;
      end if;
    end if;
    i := i + 1;
    if i >= 32 then
      bytes := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
      i := 0;
    end if;
  end loop;
  return result;
end;
$$;

create or replace function public.new_unique_couple_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  candidate text;
begin
  loop
    candidate := public.generate_couple_code();
    exit when not exists (select 1 from public.boards where couple_code = candidate);
  end loop;
  return candidate;
end;
$$;

-- Every card in the same chain of years as the given card.
create or replace function public.board_lineage(p_board_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with recursive up as (
    select b.id, b.previous_board_id from public.boards b where b.id = p_board_id
    union
    select b.id, b.previous_board_id from public.boards b join up on b.id = up.previous_board_id
  ),
  down as (
    select id from up
    union
    select b.id from public.boards b join down d on b.previous_board_id = d.id
  )
  select id from down;
$$;

-- The 25 squares of a new card. With a free space, the middle square is ready to be
-- daubed on the night the card is opened.
create or replace function public.deal_squares(p_board_id uuid, p_free_space boolean, p_created_by uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.squares (board_id, position, is_free, title, status, created_by)
  select
    p_board_id,
    g,
    p_free_space and g = 12,
    case when p_free_space and g = 12 then 'Free space' end,
    case when p_free_space and g = 12 then 'filled' else 'empty' end,
    p_created_by
  from generate_series(0, 24) g;
$$;

-- Start a card. The signature grew optional arguments; the 2026 app's three-argument
-- call still resolves to it and gets a card exactly like before.
drop function if exists public.create_board_with_squares(text, text, text);

create or replace function public.create_board_with_squares(
  p_person_a text default 'Ashley',
  p_person_b text default 'Jeff',
  p_board_title text default null,
  p_year int default null,
  p_free_space boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := coalesce(
    p_year,
    -- The 2026 app passes no year and names it in the title ("2026 Date Bingo").
    nullif(substring(coalesce(p_board_title, '') from '(20[0-9][0-9])'), '')::int,
    -- Otherwise: in December a new card is for the year about to start.
    date_part('year', now() + interval '31 days')::int
  );
  v_board uuid;
begin
  if v_uid is null then
    raise exception 'Sign in before starting a card' using errcode = '28000';
  end if;
  if v_year < 2000 or v_year > 2100 then
    raise exception 'Year out of range' using errcode = '22023';
  end if;
  -- A phone starts a card once or twice in its life. More than a handful is somebody
  -- filling the database.
  if (select count(*) from public.boards b where b.created_by = v_uid and b.previous_board_id is null) >= 5 then
    raise exception 'This phone has started too many cards' using errcode = '54000';
  end if;

  insert into public.boards (couple_code, board_title, year, person_a, person_b, created_by, released_at)
  values (
    public.new_unique_couple_code(),
    left(coalesce(nullif(btrim(p_board_title), ''), v_year::text || ' Date Bingo'), 120),
    v_year,
    left(coalesce(nullif(btrim(p_person_a), ''), 'Ashley'), 60),
    left(coalesce(nullif(btrim(p_person_b), ''), 'Jeff'), 60),
    v_uid,
    now()
  )
  returning id into v_board;

  insert into public.board_members (board_id, user_id) values (v_board, v_uid);
  perform public.deal_squares(v_board, coalesce(p_free_space, false), v_uid);

  return v_board;
end;
$$;

-- Join with a couple code. Tolerates capitals, spaces and missing hyphens.
-- With p_all_years, the phone also gets the couple's other years: every earlier card,
-- and later ones that have been handed over. The 2026 app does not pass it and keeps
-- seeing exactly one card, which is all it knows how to show.
drop function if exists public.join_board_by_code(text);

create or replace function public.join_board_by_code(p_couple_code text, p_all_years boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_raw text := lower(regexp_replace(coalesce(p_couple_code, ''), '[^a-zA-Z0-9]', '', 'g'));
  v_code text;
  v_board uuid;
begin
  if v_uid is null then
    raise exception 'Sign in before joining a card' using errcode = '28000';
  end if;
  if length(v_raw) <> 16 then
    raise exception 'Invalid couple code';
  end if;
  v_code := substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 4) || '-' || substr(v_raw, 13, 4);

  select id into v_board from public.boards where couple_code = v_code;
  if v_board is null then
    raise exception 'Invalid couple code';
  end if;

  insert into public.board_members (board_id, user_id)
  values (v_board, v_uid)
  on conflict (board_id, user_id) do nothing;

  if coalesce(p_all_years, false) then
    insert into public.board_members (board_id, user_id)
    select b.id, v_uid
    from public.boards b
    where b.id in (select l from public.board_lineage(v_board) l)
      and b.released_at is not null
    on conflict (board_id, user_id) do nothing;
  end if;

  return v_board;
end;
$$;

-- Called by the app when it opens: puts this phone on every handed-over card in the
-- chains it already belongs to, and carries over which person it is. This is how the
-- other person's phone receives next year's card once it has been given.
create or replace function public.sync_my_cards()
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;

  insert into public.board_members (board_id, user_id, persona)
  select distinct on (b.id) b.id, v_uid, mine.persona
  from public.board_members mine
  cross join lateral public.board_lineage(mine.board_id) l
  join public.boards b on b.id = l
  where mine.user_id = v_uid
    and b.released_at is not null
  order by b.id, mine.persona nulls last
  on conflict (board_id, user_id) do nothing;

  return query select m.board_id from public.board_members m where m.user_id = v_uid;
end;
$$;

-- A new code for every year of the couple's cards, so an old link stops working everywhere.
create or replace function public.regenerate_couple_code(p_board_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_result text;
begin
  if not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  for v_id in select l from public.board_lineage(p_board_id) l loop
    update public.boards set couple_code = public.new_unique_couple_code() where id = v_id;
  end loop;

  select couple_code into v_result from public.boards where id = p_board_id;
  return v_result;
end;
$$;

-- Start next year's card from this one.
--   p_carry       ideas to bring along: [{"square_id": "...", "position": 0..24}, ...]
--   p_as_gift     true: only the caller can see the card until give_board() is called.
--                 false: both people have it straight away.
-- The middle square of the new card is the free space, so carried ideas never land there.
-- Calling it twice returns the card that already exists.
create or replace function public.start_next_year(
  p_board_id uuid,
  p_carry jsonb default '[]'::jsonb,
  p_as_gift boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_prev public.boards%rowtype;
  v_new uuid;
  v_year int;
  v_title text;
  v_gift boolean := coalesce(p_as_gift, true);
  v_persona text;
begin
  if v_uid is null or not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select m.persona into v_persona
  from public.board_members m
  where m.board_id = p_board_id and m.user_id = v_uid;

  -- Lock last year's card so two phones cannot both create the successor.
  select * into v_prev from public.boards where id = p_board_id for update;

  select id into v_new from public.boards where previous_board_id = p_board_id;
  if v_new is not null then
    if public.is_board_member(v_new) or exists (select 1 from public.boards where id = v_new and released_at is not null) then
      insert into public.board_members (board_id, user_id, persona)
      values (v_new, v_uid, v_persona)
      on conflict (board_id, user_id) do nothing;
      return v_new;
    end if;
    -- Someone is preparing it as a surprise; say so without showing it.
    raise exception 'Next year''s card is already being prepared' using errcode = 'P0002';
  end if;

  if jsonb_typeof(coalesce(p_carry, '[]'::jsonb)) <> 'array' then
    raise exception 'p_carry must be a list' using errcode = '22023';
  end if;
  -- A gift is from someone. The card has to know which of the two this phone is, or
  -- that person's other phones could never find the unfinished card again.
  if v_gift and v_persona is null then
    raise exception 'Say whose phone this is first' using errcode = '22023';
  end if;

  v_year := v_prev.year + 1;
  v_title := case
    when v_prev.board_title like '%' || v_prev.year::text || '%'
      then replace(v_prev.board_title, v_prev.year::text, v_year::text)
    else v_prev.board_title
  end;

  insert into public.boards (
    couple_code, board_title, year, person_a, person_b, previous_board_id, created_by, released_at, given_by
  )
  values (
    public.new_unique_couple_code(), v_title, v_year, v_prev.person_a, v_prev.person_b, p_board_id, v_uid,
    case when v_gift then null else now() end,
    case when v_gift then v_persona end
  )
  returning id into v_new;

  -- Only the maker's phone is put on the new card here. Every other phone gets it by
  -- asking (sync_my_cards, which only the new app calls) once it has been handed over.
  -- The 2026 app shows whichever card it happens to find first, so it must never be
  -- given a second one.
  insert into public.board_members (board_id, user_id, persona)
  select v_new, m.user_id, m.persona from public.board_members m
  where m.board_id = p_board_id and m.user_id = v_uid;

  perform public.deal_squares(v_new, true, v_uid);

  -- Tell the other phones that next year has been started (so they stop offering to
  -- start it), without saying anything about the new card itself.
  update public.boards
  set next_started_at = coalesce(next_started_at, now()),
      next_started_by = case when v_gift then coalesce(next_started_by, v_persona) else next_started_by end,
      archived_at = case when v_gift then archived_at else coalesce(archived_at, now()) end
  where id = p_board_id;

  -- Bring the chosen ideas along. Only squares from last year's card, one per position,
  -- never onto the free space.
  update public.squares n
  set title = o.title,
      teaser = o.teaser,
      description = o.description,
      tags = o.tags,
      author = o.author,
      status = 'filled',
      carried_from = o.id
  from (
    select distinct on ((c ->> 'position')::int)
      (c ->> 'position')::int as position,
      s.id, s.title, s.teaser, s.description, s.tags, s.author
    from jsonb_array_elements(coalesce(p_carry, '[]'::jsonb)) c
    join public.squares s on s.id = (c ->> 'square_id')::uuid
    where s.board_id = p_board_id
      and coalesce(btrim(s.title), '') <> ''
      and (c ->> 'position')::int between 0 and 24
      and (c ->> 'position')::int <> 12
    order by (c ->> 'position')::int
  ) o
  where n.board_id = v_new and n.position = o.position;

  return v_new;
end;
$$;

-- Hand a prepared card over: from now on every phone on last year's card can pick it up.
create or replace function public.give_board(p_board_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if v_uid is null or not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  -- Only a card that is being handed over right now gets a giver. Calling this on a
  -- card both people already have changes nothing. (Both expressions read the old row.)
  update public.boards
  set given_by = case
        when released_at is null then coalesce(
          given_by,
          (select m.persona from public.board_members m where m.board_id = p_board_id and m.user_id = v_uid)
        )
        else given_by
      end,
      released_at = coalesce(released_at, now())
  where id = p_board_id
  returning released_at into v_at;

  -- Last year's card (and any before it) is now a keepsake.
  update public.boards
  set archived_at = coalesce(archived_at, now())
  where id in (select l from public.board_lineage(p_board_id) l)
    and year < (select year from public.boards where id = p_board_id);

  -- Nobody is added to the card here: each phone on an earlier year picks it up the next
  -- time the new app asks (sync_my_cards). The update to last year's card above is what
  -- nudges phones that are open right now to ask.
  return v_at;
end;
$$;

-- The way back to a gift that is still being prepared, for the person preparing it.
--
-- Only the phone that started the card is on it. If that phone forgets its sign-in, or
-- the same person opens the app somewhere else (Safari and a Home Screen app are two
-- different phones as far as the web can tell), nothing else reaches the card: it has
-- not been handed over, so sync_my_cards() leaves it alone, and nobody can start
-- another. A phone on last year's card that says it belongs to the giver may bring the
-- unfinished card over. "Whose phone is this" is the phone's own word; the app asks
-- before showing anything, and the other person's phones are never offered this.
create or replace function public.claim_prepared_card(p_board_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_persona text;
  v_new uuid;
begin
  if v_uid is null or not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select m.persona into v_persona
  from public.board_members m
  where m.board_id = p_board_id and m.user_id = v_uid;

  select b.id into v_new
  from public.boards b
  where b.previous_board_id = p_board_id
    and b.released_at is null
    and b.given_by is not null
    and b.given_by = v_persona;
  if v_new is null then
    raise exception 'There is no card to bring over' using errcode = 'P0002';
  end if;

  insert into public.board_members (board_id, user_id, persona)
  values (v_new, v_uid, v_persona)
  on conflict (board_id, user_id) do nothing;
  return v_new;
end;
$$;

-- Record the moment the card was first opened by the person it was made for.
create or replace function public.mark_board_opened(p_board_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  update public.boards
  set opened_at = coalesce(opened_at, now())
  where id = p_board_id
  returning opened_at into v_at;
  return v_at;
end;
$$;

-- Remember which of the two people this phone belongs to, on every year's card.
create or replace function public.set_my_persona(p_board_id uuid, p_persona text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_persona is not null and p_persona not in ('a', 'b') then
    raise exception 'Persona must be a or b' using errcode = '22023';
  end if;
  if not public.is_board_member(p_board_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  update public.board_members
  set persona = p_persona
  where user_id = auth.uid()
    and board_id in (select l from public.board_lineage(p_board_id) l);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Heartbeat: one small write a day keeps a free-plan project from pausing
-- ---------------------------------------------------------------------
create table if not exists public.app_heartbeat (
  id int primary key default 1 check (id = 1),
  beat_at timestamptz not null default now(),
  beats bigint not null default 0
);

alter table public.app_heartbeat enable row level security;
-- No policies and no privileges: the table is only reachable through heartbeat().
revoke all on public.app_heartbeat from anon, authenticated;

create or replace function public.heartbeat()
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  insert into public.app_heartbeat as h (id, beat_at, beats)
  values (1, now(), 1)
  on conflict (id) do update set beat_at = now(), beats = h.beats + 1
  returning beat_at;
$$;

-- ---------------------------------------------------------------------
-- 8. Who may call what
-- ---------------------------------------------------------------------
revoke execute on function public.generate_couple_code() from public, anon, authenticated;
revoke execute on function public.new_unique_couple_code() from public, anon, authenticated;
revoke execute on function public.board_lineage(uuid) from public, anon, authenticated;
revoke execute on function public.deal_squares(uuid, boolean, uuid) from public, anon, authenticated;
revoke execute on function public.guard_kept_square() from public, anon, authenticated;
revoke execute on function public.guard_kept_photo() from public, anon, authenticated;
revoke execute on function public.guard_kept_bulk() from public, anon, authenticated;
revoke execute on function public.guard_kept_prize() from public, anon, authenticated;
revoke execute on function public.guard_opened_line() from public, anon, authenticated;

-- Used inside policies, so signed-in phones must be able to run them.
revoke execute on function public.is_board_archived(uuid) from public, anon;
grant execute on function public.is_board_archived(uuid) to authenticated;
revoke execute on function public.photo_path_is_kept(text) from public, anon;
grant execute on function public.photo_path_is_kept(text) to authenticated;

-- Every read policy calls this one, and the live-sync service checks each change as
-- each listener's role. A listener that is not signed in must get "no" from it, not an
-- error: an error there fails the whole batch and silences live updates for everybody.
revoke execute on function public.is_board_member(uuid) from public;
grant execute on function public.is_board_member(uuid) to anon, authenticated;

revoke execute on function public.create_board_with_squares(text, text, text, int, boolean) from public, anon;
grant execute on function public.create_board_with_squares(text, text, text, int, boolean) to authenticated;

revoke execute on function public.join_board_by_code(text, boolean) from public, anon;
grant execute on function public.join_board_by_code(text, boolean) to authenticated;

revoke execute on function public.sync_my_cards() from public, anon;
grant execute on function public.sync_my_cards() to authenticated;

revoke execute on function public.regenerate_couple_code(uuid) from public, anon;
grant execute on function public.regenerate_couple_code(uuid) to authenticated;

revoke execute on function public.start_next_year(uuid, jsonb, boolean) from public, anon;
grant execute on function public.start_next_year(uuid, jsonb, boolean) to authenticated;

revoke execute on function public.give_board(uuid) from public, anon;
grant execute on function public.give_board(uuid) to authenticated;

revoke execute on function public.claim_prepared_card(uuid) from public, anon;
grant execute on function public.claim_prepared_card(uuid) to authenticated;

revoke execute on function public.mark_board_opened(uuid) from public, anon;
grant execute on function public.mark_board_opened(uuid) to authenticated;

revoke execute on function public.set_my_persona(uuid, text) from public, anon;
grant execute on function public.set_my_persona(uuid, text) to authenticated;

-- The daily cron calls heartbeat() with the public key and no signed-in user.
revoke execute on function public.heartbeat() from public;
grant execute on function public.heartbeat() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Live sync between the two phones
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['boards', 'squares', 'photos', 'prizes'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- A change on one phone tells the other to fetch the cards again. Row-level security
-- applies to inserts and updates: a phone only hears about cards it is on. It cannot
-- apply to deletes (the row is gone, so there is nothing to check it against, and the
-- message would go to everyone), so deletes are not announced at all. The only thing
-- either app deletes is a photo; the app touches that photo's square afterwards, which
-- is announced, and a phone that missed it catches up the next time it looks.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime set (publish = 'insert, update');
    exception when insufficient_privilege then
      raise notice 'supabase_realtime is not ours to change: deletes stay announced';
    end;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Photo bucket: images only, 5 MB each (the app compresses to well under 1 MB)
-- ---------------------------------------------------------------------
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'date_bingo_photos';
