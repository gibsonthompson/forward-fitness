-- Delete Account. The edge function ff-delete-account removes the photos, calls iron_delete_account,
-- then removes the login. Only the server can call these.

-- Accounts deleted in the last two days. Another phone can stay signed in for up to an hour after the
-- login is gone and send something it was holding. The nightly sweep clears that, then forgets the ID.
create table if not exists public.iron_deleted_accounts (user_id text primary key, deleted_at timestamptz not null default now());
alter table public.iron_deleted_accounts enable row level security;
revoke all on public.iron_deleted_accounts from anon, authenticated;

-- Removes every row about one person. Any iron_ table with a user_id is covered, including future ones.
create or replace function public.iron_wipe(p_user text) returns void
language plpgsql security definer set search_path to '' as $$
declare t text;
begin
  if p_user is null or p_user !~ '^[0-9a-f-]{36}$' then raise exception 'bad user'; end if;
  delete from public.iron_friendships where requester = p_user or addressee = p_user;
  delete from public.iron_notifications where actor_id = p_user;
  delete from public.iron_blocks where blocker = p_user or blocked = p_user;
  delete from public.iron_reports where reporter = p_user or reported = p_user;
  -- What the AI cost is kept as totals, with nothing left that says whose it was.
  update public.iron_ai_usage set user_id = 'deleted' where user_id = p_user;
  for t in
    select c.table_name from information_schema.columns c
      join information_schema.tables b on b.table_schema = c.table_schema and b.table_name = c.table_name and b.table_type = 'BASE TABLE'
     where c.table_schema = 'public' and c.table_name like 'iron\_%' and c.column_name = 'user_id'
       and c.table_name not in ('iron_ai_usage', 'iron_deleted_accounts')
  loop
    execute format('delete from public.%I where user_id = $1', t) using p_user;
  end loop;
end $$;

-- True when nothing but this app uses the login. The login system is shared with other apps, so any
-- row of theirs that points at this person keeps the login. public.profiles is skipped because a shared
-- trigger used to add an empty row there for our signups, but rows pointing at that profile do count.
create or replace function public.iron_login_is_ours(p_user uuid) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare r record; v_found boolean;
begin
  if not exists (select 1 from auth.users u where u.id = p_user and u.email like '%@callbirdai.com'
                  and coalesce(u.raw_app_meta_data->>'app', 'forward-fitness') = 'forward-fitness') then return false; end if;
  for r in
    select n.nspname as s, c.relname as t, a.attname as col
      from pg_catalog.pg_attribute a
      join pg_catalog.pg_class c on c.oid = a.attrelid and c.relkind in ('r', 'p')
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where a.attnum > 0 and not a.attisdropped and a.atttypid = 'uuid'::pg_catalog.regtype
       and n.nspname not in ('auth', 'storage', 'pg_catalog', 'information_schema')
       and c.relname not like 'iron\_%'
       and not (n.nspname = 'public' and c.relname = 'profiles')
       and (a.attname ~ '(user|owner|author|member|profile|auth)_id$' or a.attname in ('created_by', 'owner', 'uid', 'auth_id')
            or exists (select 1 from pg_catalog.pg_constraint k where k.contype = 'f' and k.conrelid = c.oid and a.attnum = any (k.conkey)
                        and k.confrelid in ('auth.users'::pg_catalog.regclass, 'public.profiles'::pg_catalog.regclass)))
  loop
    execute format('select exists (select 1 from %I.%I where %I = $1)', r.s, r.t, r.col) into v_found using p_user;
    if v_found then return false; end if;
  end loop;
  return true;
end $$;

-- All or nothing. Returns whether the login can go too. Safe to run again.
create or replace function public.iron_delete_account(p_user uuid) returns boolean
language plpgsql security definer set search_path to '' as $$
declare v_ours boolean := public.iron_login_is_ours(p_user);
begin
  perform public.iron_wipe(p_user::text);
  if v_ours then
    insert into public.iron_deleted_accounts (user_id) values (p_user::text) on conflict (user_id) do update set deleted_at = now();
  end if;
  return v_ours;
end $$;

create or replace function public.iron_nightly() returns void
language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  -- Someone whose login still exists is left alone: their deletion didn't finish, and they may still be using the app.
  for r in select user_id from public.iron_deleted_accounts d where not exists (select 1 from auth.users u where u.id::text = d.user_id) loop
    perform public.iron_wipe(r.user_id);
  end loop;
  delete from public.iron_deleted_accounts where deleted_at < now() - interval '2 days';
  delete from public.iron_signup_attempts where created_at < now() - interval '1 day'; -- only the last hour is ever used
end $$;

revoke all on function public.iron_wipe(text), public.iron_login_is_ours(uuid), public.iron_delete_account(uuid), public.iron_nightly() from public, anon, authenticated;
grant execute on function public.iron_delete_account(uuid) to service_role;
select cron.schedule('iron-nightly', '17 8 * * *', 'select public.iron_nightly()');
