-- A smoke test that is safe to run against a live database.
--
-- It plays one couple's year in miniature: the 2026 app's calls, a second phone
-- joining, next year's card prepared as a surprise, handed over, picked up, and last
-- year's card refusing to be wiped. Everything happens inside one transaction that is
-- deliberately failed at the end, so nothing it creates is kept. A passing run ends
-- with the error "SMOKE TEST PASSED"; anything else names what went wrong.
--
--   psql "$DB_URL" -f e2e/smoke.sql
do $smoke$
declare
  u1 constant uuid := gen_random_uuid();   -- the phone that makes the card
  u2 constant uuid := gen_random_uuid();   -- the other phone
  u3 constant uuid := gen_random_uuid();   -- a stranger at first, later the giver's second phone
  u4 constant uuid := gen_random_uuid();   -- a stranger throughout
  v_old uuid;
  v_new uuid;
  v_code text;
  v_n int;
  v_text text;
  v_refused boolean;
begin
  -- ---- phone 1, the way the 2026 app starts a card (three arguments) ----
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_old := public.create_board_with_squares('Smoke A', 'Smoke B', '2026 Smoke Test');
  select count(*) into v_n from public.squares where board_id = v_old;
  if v_n <> 25 then raise exception 'FAILED: a new card has % squares, expected 25', v_n; end if;
  select count(*) into v_n from public.squares where board_id = v_old and is_free;
  if v_n <> 0 then raise exception 'FAILED: the 2026 app''s card got a free space'; end if;
  select couple_code into v_code from public.boards where id = v_old;
  if v_code is null or v_code !~ '^[a-z0-9]{4}(-[a-z0-9]{4}){3}$' then
    raise exception 'FAILED: unexpected couple code shape';
  end if;

  -- The 2026 app's way of saving an idea and marking it done.
  update public.squares set title = 'Smoke idea', status = 'filled' where board_id = v_old and position = 3;
  update public.squares set status = 'completed', completed_at = current_date where board_id = v_old and position = 3;
  -- Pretend it is last year's card.
  reset role;
  update public.boards set year = 2026 where id = v_old;

  -- ---- a stranger sees nothing and cannot change anything ----
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_n from public.boards where id = v_old;
  if v_n <> 0 then raise exception 'FAILED: a stranger can see the card'; end if;
  update public.squares set title = 'defaced' where board_id = v_old;
  get diagnostics v_n = row_count;
  if v_n <> 0 then raise exception 'FAILED: a stranger changed % squares', v_n; end if;
  v_refused := false;
  begin
    insert into public.board_members (board_id, user_id) values (v_old, u3);
  exception when others then v_refused := true;
  end;
  if not v_refused then raise exception 'FAILED: a stranger put themselves on the card without the code'; end if;

  -- ---- phone 2 joins with the code, the way the 2026 app does (one argument) ----
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  if public.join_board_by_code(upper(replace(v_code, '-', ' '))) <> v_old then
    raise exception 'FAILED: joining by code returned another card';
  end if;
  select count(*) into v_n from public.squares where board_id = v_old;
  if v_n <> 25 then raise exception 'FAILED: phone 2 sees % squares after joining', v_n; end if;

  -- ---- phone 1 prepares next year's card as a surprise ----
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  v_refused := false;
  begin
    perform public.start_next_year(v_old, '[]'::jsonb, true);
  exception when others then v_refused := true;
  end;
  if not v_refused then raise exception 'FAILED: a gift was started by a phone that has not said whose it is'; end if;
  perform public.set_my_persona(v_old, 'b');
  v_new := public.start_next_year(
    v_old,
    jsonb_build_array(jsonb_build_object('square_id', (select id from public.squares where board_id = v_old and position = 3), 'position', 12)),
    true);
  select count(*) into v_n from public.squares where board_id = v_new and is_free and position = 12;
  if v_n <> 1 then raise exception 'FAILED: next year''s card has no free space in the middle'; end if;
  select title into v_text from public.squares where board_id = v_new and position = 12;
  if v_text = 'Smoke idea' then raise exception 'FAILED: a carried idea landed on the free space'; end if;
  if public.start_next_year(v_old, '[]'::jsonb, true) <> v_new then
    raise exception 'FAILED: starting next year twice made a second card';
  end if;

  -- ---- phone 2 cannot see it, is told only that it has been started ----
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.boards where id = v_new;
  if v_n <> 0 then raise exception 'FAILED: the surprise is visible to the other phone'; end if;
  select count(*) into v_n from public.sync_my_cards();
  select count(*) into v_n from public.boards where id = v_new;
  if v_n <> 0 then raise exception 'FAILED: syncing put the other phone on a card that has not been given'; end if;
  select count(*) into v_n from public.boards where id = v_old and next_started_at is not null;
  if v_n <> 1 then raise exception 'FAILED: the other phone is not told that next year was started'; end if;
  v_refused := false;
  begin
    perform public.start_next_year(v_old, '[]'::jsonb, true);
  exception when others then v_refused := true;
  end;
  if not v_refused then raise exception 'FAILED: the other phone could start a second card'; end if;
  -- It says it is the other person's phone: the unfinished card is not for it.
  perform public.set_my_persona(v_old, 'a');
  v_refused := false;
  begin
    perform public.claim_prepared_card(v_old);
  exception when others then v_refused := true;
  end;
  if not v_refused then raise exception 'FAILED: the other person''s phone could bring the surprise over'; end if;
  select count(*) into v_n from public.boards where id = v_new;
  if v_n <> 0 then raise exception 'FAILED: the surprise is visible after a refused claim'; end if;

  -- ---- the giver's own second phone (another browser, a new sign-in) can ----
  perform set_config('request.jwt.claims', json_build_object('sub', u3, 'role', 'authenticated')::text, true);
  perform public.join_board_by_code(v_code, true);
  perform public.set_my_persona(v_old, 'b');
  if public.claim_prepared_card(v_old) <> v_new then raise exception 'FAILED: the giver''s other phone did not get the card'; end if;
  select count(*) into v_n from public.squares where board_id = v_new;
  if v_n <> 25 then raise exception 'FAILED: the claimed card shows % squares', v_n; end if;

  -- ---- phone 1 gives it; phone 2 picks it up ----
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  if public.give_board(v_new) is null then raise exception 'FAILED: giving the card returned nothing'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.boards where id = v_new;
  if v_n <> 0 then raise exception 'FAILED: a phone was put on the new card without asking'; end if;
  perform public.sync_my_cards();
  select count(*) into v_n from public.boards where id = v_new;
  if v_n <> 1 then raise exception 'FAILED: the other phone did not get the card after it was given'; end if;
  perform public.mark_board_opened(v_new);
  perform public.set_my_persona(v_new, 'a');

  -- ---- last year's card is now kept: the 2026 app's "Reset Board" cannot wipe it ----
  v_refused := false;
  begin
    update public.squares set title = null, status = 'empty', completed_at = null where board_id = v_old and position = 3;
    select title into v_text from public.squares where board_id = v_old and position = 3;
    if v_text is distinct from 'Smoke idea' then raise exception 'FAILED: a kept card lost an idea'; end if;
  exception
    when others then
      if sqlerrm like 'FAILED:%' then raise; end if;
      v_refused := true;
  end;
  select title into v_text from public.squares where board_id = v_old and position = 3;
  if v_text is distinct from 'Smoke idea' then raise exception 'FAILED: a kept card lost an idea'; end if;
  -- ...but a late memory can still be added to it.
  update public.squares set date_notes = 'still good' where board_id = v_old and position = 3;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'FAILED: a kept card refused a memory'; end if;

  -- ---- envelopes ----
  insert into public.prizes (board_id, rung, giver, text, sealed_at) values (v_new, 'first', 'b', 'smoke', now());
  perform set_config('request.jwt.claims', json_build_object('sub', u4, 'role', 'authenticated')::text, true);
  select count(*) into v_n from public.prizes where board_id = v_new;
  if v_n <> 0 then raise exception 'FAILED: a stranger can read an envelope'; end if;

  -- ---- the keep-alive, as the anonymous key calls it ----
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  if public.heartbeat() is null then raise exception 'FAILED: heartbeat returned nothing'; end if;
  -- Signed out, the tables read as empty rather than failing.
  select count(*) into v_n from public.boards;
  if v_n <> 0 then raise exception 'FAILED: a signed-out reader sees % cards', v_n; end if;
  v_refused := false;
  begin
    perform public.sync_my_cards();
  exception when others then v_refused := true;
  end;
  if not v_refused then raise exception 'FAILED: the anonymous key can call a signed-in function'; end if;
  reset role;

  raise exception 'SMOKE TEST PASSED (everything it created has been rolled back)';
end
$smoke$;
