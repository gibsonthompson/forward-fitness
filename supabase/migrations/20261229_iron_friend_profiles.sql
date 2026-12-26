-- Friend profiles, leaderboards, blocking and reporting. Friends never get to read each other's
-- workouts. They get the few numbers these functions work out, and only if that person allows it.

-- ─── Privacy. No row means both are on. ───
alter table public.iron_notification_prefs
  add column share_stats boolean not null default true,
  add column on_leaderboards boolean not null default true;

-- ─── Blocking. The person who is blocked is never told. ───
create table public.iron_blocks (
  blocker text not null default (auth.uid())::text,
  blocked text not null,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index iron_blocks_blocked on public.iron_blocks (blocked);
alter table public.iron_blocks enable row level security;
create policy bl_read on public.iron_blocks for select to authenticated using ((select auth.uid())::text = blocker);
create policy bl_delete on public.iron_blocks for delete to authenticated using ((select auth.uid())::text = blocker);
revoke all on public.iron_blocks from anon, authenticated;
grant select, delete on public.iron_blocks to authenticated; -- added only by iron_block()

create function public.iron_blocked_with(p_other text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.iron_blocks b
    where (b.blocker = auth.uid()::text and b.blocked = p_other) or (b.blocker = p_other and b.blocked = auth.uid()::text));
$$;

-- Ends the friendship and takes their Props and comments off each other's posts.
create function public.iron_block(p_user text) returns void
language plpgsql security definer set search_path to '' as $$
declare me text := auth.uid()::text;
begin
  if me is null or p_user is null or p_user = me then raise exception 'cannot block'; end if;
  if not exists (select 1 from public.iron_public_profiles where user_id = p_user) then raise exception 'cannot block'; end if;
  insert into public.iron_blocks (blocker, blocked) values (me, p_user) on conflict do nothing;
  delete from public.iron_friendships where (requester = me and addressee = p_user) or (requester = p_user and addressee = me);
  delete from public.iron_post_likes l using public.iron_posts p
   where p.id = l.post_id and ((p.user_id = me and l.user_id = p_user) or (p.user_id = p_user and l.user_id = me));
  delete from public.iron_post_comments c using public.iron_posts p
   where p.id = c.post_id and ((p.user_id = me and c.user_id = p_user) or (p.user_id = p_user and c.user_id = me));
  delete from public.iron_notifications where (user_id = me and actor_id = p_user) or (user_id = p_user and actor_id = me);
end $$;

-- Names for the list of people you blocked, since their profiles are hidden from you.
create function public.iron_my_blocks() returns table (user_id text, username text, avatar text)
language sql stable security definer set search_path to '' as $$
  select p.user_id, p.username, p.avatar from public.iron_blocks b join public.iron_public_profiles p on p.user_id = b.blocked
   where b.blocker = auth.uid()::text order by b.created_at desc;
$$;

-- Neither side can find the other, send a request, or see the other in a mutual friend's comments.
alter policy pp_read on public.iron_public_profiles using (not public.iron_blocked_with(user_id));
alter policy fr_insert on public.iron_friendships
  with check ((select auth.uid())::text = requester and status = 'pending' and not public.iron_blocked_with(addressee));
alter policy pc_read on public.iron_post_comments
  using (exists (select 1 from public.iron_posts p where p.id = post_id) and not public.iron_blocked_with(user_id));
alter policy pl_read on public.iron_post_likes
  using (exists (select 1 from public.iron_posts p where p.id = post_id) and not public.iron_blocked_with(user_id));

create function public.iron_note_allowed() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.iron_blocks b where (b.blocker = new.user_id and b.blocked = new.actor_id) or (b.blocker = new.actor_id and b.blocked = new.user_id)) then
    return null; -- skips just this notification
  end if;
  return new;
end $$;
create trigger iron_note_allowed before insert on public.iron_notifications for each row execute function public.iron_note_allowed();

-- ─── Reports. Kept with a copy, because the post may be deleted before anyone looks. ───
create table public.iron_reports (
  id uuid primary key default gen_random_uuid(),
  reporter text not null,
  reported text not null,
  kind text not null check (kind in ('post', 'comment', 'profile')),
  target text not null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  details text check (char_length(details) <= 500),
  copy jsonb,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  unique (reporter, kind, target)
);
create index iron_reports_open on public.iron_reports (created_at) where handled_at is null;
alter table public.iron_reports enable row level security;
revoke all on public.iron_reports from anon, authenticated; -- written by iron_report(), read by us

create function public.iron_report(p_kind text, p_target text, p_reason text, p_details text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare me text := auth.uid()::text; v_who text; v_copy jsonb;
begin
  if me is null then raise exception 'not signed in'; end if;
  if (select count(*) from public.iron_reports where reporter = me and created_at > now() - interval '1 day') >= 20 then raise exception 'too many reports'; end if;
  if p_kind = 'post' then
    select p.user_id, to_jsonb(p) into v_who, v_copy from public.iron_posts p where p.id::text = p_target and public.iron_is_friend(me, p.user_id);
  elsif p_kind = 'comment' then
    select c.user_id, to_jsonb(c) into v_who, v_copy from public.iron_post_comments c join public.iron_posts p on p.id = c.post_id
     where c.id::text = p_target and (p.user_id = me or public.iron_is_friend(me, p.user_id));
  elsif p_kind = 'profile' then
    select p.user_id, jsonb_build_object('username', p.username, 'avatar', left(p.avatar, 200000)) into v_who, v_copy from public.iron_public_profiles p where p.user_id = p_target;
  end if;
  if v_who is null or v_who = me then raise exception 'cannot report'; end if;
  insert into public.iron_reports (reporter, reported, kind, target, reason, details, copy)
  values (me, v_who, p_kind, p_target, p_reason, nullif(left(btrim(p_details), 500), ''), v_copy)
  on conflict (reporter, kind, target) do update set reason = excluded.reason, details = excluded.details;
end $$;

-- ─── Helpers. Not callable from the app. ───
create function public.iron_num(p text) returns numeric
language sql immutable set search_path to '' as $$ select case when p ~ '^\s*\d{1,6}(\.\d{1,6})?\s*$' then p::numeric end $$;

-- Working sets that were done: the same rule as workSets() in src/lib/sets.js. Change both together.
create function public.iron_sets(p_user text) returns table (workout_id uuid, date date, ex text, weight numeric, reps numeric)
language sql stable set search_path to '' as $$
  select w.id, w.date, e->>'exerciseId', coalesce(public.iron_num(s->>'weight'), 0), public.iron_num(s->>'reps')
    from public.iron_workouts w
    cross join lateral jsonb_array_elements(case when jsonb_typeof(w.exercises) = 'array' then w.exercises else '[]'::jsonb end) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'sets') = 'array' then e->'sets' else '[]'::jsonb end) s
   where w.user_id = p_user and coalesce(s->>'warmup', 'false') <> 'true' and public.iron_num(s->>'reps') > 0;
$$;

-- One row per day and kind, so logging ten workouts in a day counts once.
create function public.iron_days(p_user text) returns table (date date, kind text, metres numeric)
language sql stable set search_path to '' as $$
  select distinct s.date, 'lift', 0::numeric from public.iron_sets(p_user) s
  union all
  select r.date, 'run', sum(r.distance_m) from public.iron_runs r where r.user_id = p_user group by r.date;
$$;

-- Weeks in a row with any training. A week that has only just started doesn't break it.
create function public.iron_active_weeks(p_user text, p_monday date) returns integer
language sql stable set search_path to '' as $$
  with w as (select distinct date_trunc('week', d.date)::date as m from public.iron_days(p_user) d where d.date < p_monday + 7),
       last as (select max(m) as m from w),
       run as (select m, row_number() over (order by m desc) as n from w)
  select count(*)::integer from run, last
   where last.m >= p_monday - 7 and run.m = last.m - ((run.n - 1) * 7)::integer;
$$;

-- ─── The weekly leaderboard: you and your friends, numbers only. ───
create function public.iron_leaderboard(p_monday date) returns table (user_id text, lifts integer, runs integer, metres numeric, weeks integer)
language sql stable security definer set search_path to '' as $$
  with people as (
    select auth.uid()::text as id where auth.uid() is not null
    union
    select case when f.requester = auth.uid()::text then f.addressee else f.requester end
      from public.iron_friendships f where f.status = 'accepted' and auth.uid()::text in (f.requester, f.addressee)
  )
  select p.id,
         (select count(*)::integer from public.iron_days(p.id) d where d.kind = 'lift' and d.date between p_monday and p_monday + 6),
         (select count(*)::integer from public.iron_days(p.id) d where d.kind = 'run' and d.date between p_monday and p_monday + 6),
         (select coalesce(sum(d.metres), 0) from public.iron_days(p.id) d where d.kind = 'run' and d.date between p_monday and p_monday + 6),
         public.iron_active_weeks(p.id, p_monday)
    from people p left join public.iron_notification_prefs f on f.user_id = p.id
   where extract(isodow from p_monday) = 1 and p_monday between current_date - 70 and current_date + 7
     and (p.id = auth.uid()::text or coalesce(f.on_leaderboards, true));
$$;

-- ─── One friend's numbers, or your own. Null for anyone else. ───
create function public.iron_friend_stats(p_user text, p_monday date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare me text := auth.uid()::text; v_custom jsonb;
begin
  if me is null or not (p_user = me or public.iron_is_friend(me, p_user)) then return null; end if;
  if extract(isodow from p_monday) <> 1 or p_monday not between current_date - 14 and current_date + 7 then return null; end if;
  if p_user <> me and not coalesce((select share_stats from public.iron_notification_prefs where user_id = p_user), true) then
    return jsonb_build_object('hidden', true);
  end if;
  select settings->'customExercises' into v_custom from public.iron_profiles where user_id = p_user order by updated_at desc nulls last limit 1;
  if jsonb_typeof(v_custom) is distinct from 'array' then v_custom := '[]'::jsonb; end if;
  return jsonb_build_object(
    'hidden', false,
    'workouts', (select count(distinct s.workout_id) from public.iron_sets(p_user) s),
    'runs', (select count(*) from public.iron_runs where user_id = p_user),
    'metres', (select coalesce(sum(distance_m), 0) from public.iron_runs where user_id = p_user),
    'longest', (select max(distance_m) from public.iron_runs where user_id = p_user),
    'weeks', public.iron_active_weeks(p_user, p_monday),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('date', d.date, 'kind', d.kind) order by d.date), '[]'::jsonb)
               from public.iron_days(p_user) d where d.date >= p_monday - 77 and d.date < p_monday + 7),
    -- Best set of each lift by estimated one-rep max: the same sum as e1rm() in the app.
    'lifts', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sessions desc, t.best desc), '[]'::jsonb) from (
        select x.ex as id, x.weight, x.reps, x.date, x.best, c.sessions,
               (select left(e->>'name', 80) from jsonb_array_elements(v_custom) e where e->>'id' = x.ex limit 1) as name
          from (select distinct on (s.ex) s.ex, s.weight, s.reps, s.date, round(s.weight * (1 + s.reps / 30.0)) as best
                  from public.iron_sets(p_user) s where s.weight > 0
                 order by s.ex, s.weight * (1 + s.reps / 30.0) desc, s.date) x
          join (select s.ex, count(distinct s.workout_id) as sessions from public.iron_sets(p_user) s where s.weight > 0 group by s.ex) c on c.ex = x.ex
         order by c.sessions desc, x.best desc limit 60) t));
end $$;

-- ─── The exercises in a posted workout, so a friend can save it. Sets and reps, never the weights. ───
create function public.iron_post_plan(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare me text := auth.uid()::text; v_owner text; v_workout uuid; v_ex jsonb; v_custom jsonb;
begin
  select p.user_id, p.workout_id into v_owner, v_workout from public.iron_posts p where p.id = p_post;
  if me is null or v_owner is null or not (v_owner = me or public.iron_is_friend(me, v_owner)) then return null; end if;
  -- The workout has to belong to whoever posted it, or a post could be pointed at a stranger's.
  select case when jsonb_typeof(w.exercises) = 'array' then w.exercises end into v_ex from public.iron_workouts w where w.id = v_workout and w.user_id = v_owner;
  if v_ex is null then return null; end if;
  select settings->'customExercises' into v_custom from public.iron_profiles where user_id = v_owner order by updated_at desc nulls last limit 1;
  if jsonb_typeof(v_custom) is distinct from 'array' then v_custom := '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', e.x->>'exerciseId', 'sets', n.sets, 'low', n.low, 'high', n.high,
            'name', (select left(c->>'name', 80) from jsonb_array_elements(v_custom) c where c->>'id' = e.x->>'exerciseId' limit 1),
            'group', (select left(c->>'group', 40) from jsonb_array_elements(v_custom) c where c->>'id' = e.x->>'exerciseId' limit 1)) order by e.i), '[]'::jsonb)
    from jsonb_array_elements(v_ex) with ordinality e(x, i)
    cross join lateral (select count(*) as sets, min(public.iron_num(s->>'reps')) as low, max(public.iron_num(s->>'reps')) as high
        from jsonb_array_elements(case when jsonb_typeof(e.x->'sets') = 'array' then e.x->'sets' else '[]'::jsonb end) s
       where coalesce(s->>'warmup', 'false') <> 'true' and public.iron_num(s->>'reps') > 0) n
   where n.sets > 0);
end $$;

revoke all on function public.iron_num(text), public.iron_sets(text), public.iron_days(text), public.iron_active_weeks(text, date), public.iron_note_allowed() from public, anon, authenticated;
revoke all on function public.iron_blocked_with(text), public.iron_block(text), public.iron_my_blocks(), public.iron_report(text, text, text, text),
  public.iron_leaderboard(date), public.iron_friend_stats(text, date), public.iron_post_plan(uuid) from public, anon, authenticated;
grant execute on function public.iron_blocked_with(text), public.iron_block(text), public.iron_my_blocks(), public.iron_report(text, text, text, text),
  public.iron_leaderboard(date), public.iron_friend_stats(text, date), public.iron_post_plan(uuid) to authenticated;
