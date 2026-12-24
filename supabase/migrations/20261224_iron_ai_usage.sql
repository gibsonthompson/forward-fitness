-- Applied to the production Supabase project on 2026-12-24 via migration "iron_ai_usage".
-- One row per AI request: who, which feature, tokens and cost. Used to enforce limits and to see
-- what each person really costs (docs/PRO-PLAN.md).
--
-- The API calls iron_ai_begin before spending anything and iron_ai_finish afterwards, both with the
-- signed-in person's own token, so no service key is needed. Why that is safe:
--   * Nobody can read or write the table directly (RLS on, no policies, no grants).
--   * iron_ai_begin returns a one-time finish_key only to its caller. A row the server started can
--     only be finished by the server, so nobody can lower their own usage.
--   * Calling these by hand can only add usage to your own account.
-- The limits themselves live in server/aiLimits.js.
create table public.iron_ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  feature text not null check (feature in ('coach', 'run_plan', 'route', 'report')),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  web_searches integer not null default 0,
  cost_usd numeric(10, 6) not null check (cost_usd >= 0), -- a reserved estimate until finished
  finish_key uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index iron_ai_usage_user_time on public.iron_ai_usage (user_id, created_at desc);
alter table public.iron_ai_usage enable row level security;
revoke all on public.iron_ai_usage from anon, authenticated;

-- Checks the limits and records the request in one step. Days and months are UTC.
-- A null limit means "no limit of that kind". Failed requests don't count as messages, but
-- anything they cost still counts toward the budget.
create function public.iron_ai_begin(
  p_feature text, p_reserve_usd numeric, p_day_max integer, p_month_max integer, p_month_usd numeric
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid text := (select auth.uid())::text;
  v_month timestamptz := date_trunc('month', now(), 'UTC');
  v_day timestamptz := date_trunc('day', now(), 'UTC');
  v_next_month timestamptz := (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC';
  v_day_count integer;
  v_month_count integer;
  v_spent numeric;
  v_row public.iron_ai_usage;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'signed_out');
  end if;
  -- This Supabase project is shared with other apps. Forward Fitness logins all use this domain.
  if not exists (select 1 from auth.users u where u.id = (select auth.uid()) and lower(u.email) like '%@callbirdai.com') then
    return jsonb_build_object('ok', false, 'reason', 'not_member');
  end if;

  -- One at a time per person, so parallel requests can't slip past a limit.
  perform pg_advisory_xact_lock(hashtextextended('iron_ai:' || v_uid, 0));

  select count(*) filter (where feature = p_feature and status <> 'failed' and created_at >= v_day),
         count(*) filter (where feature = p_feature and status <> 'failed'),
         coalesce(sum(cost_usd), 0)
    into v_day_count, v_month_count, v_spent
    from public.iron_ai_usage
   where user_id = v_uid and created_at >= v_month;

  -- Longest wait first, so the reset time shown is the true one.
  if p_month_max is not null and v_month_count >= p_month_max then
    return jsonb_build_object('ok', false, 'reason', 'month', 'limit', p_month_max, 'resets_at', v_next_month);
  end if;
  if p_month_usd is not null and v_spent + coalesce(p_reserve_usd, 0) > p_month_usd then
    return jsonb_build_object('ok', false, 'reason', 'budget', 'resets_at', v_next_month);
  end if;
  if p_day_max is not null and v_day_count >= p_day_max then
    return jsonb_build_object('ok', false, 'reason', 'day', 'limit', p_day_max, 'resets_at', v_day + interval '24 hours');
  end if;

  insert into public.iron_ai_usage (user_id, feature, cost_usd)
  values (v_uid, p_feature, greatest(coalesce(p_reserve_usd, 0), 0))
  returning * into v_row;
  return jsonb_build_object('ok', true, 'id', v_row.id, 'finish_key', v_row.finish_key);
end $$;

-- Records what a request really used. Works once per request. A null cost keeps the reserved estimate.
create function public.iron_ai_finish(
  p_id uuid, p_key uuid, p_status text, p_model text, p_input integer, p_output integer,
  p_cache_read integer, p_cache_write integer, p_searches integer, p_cost_usd numeric
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.iron_ai_usage
     set status = case when p_status = 'failed' then 'failed' else 'done' end,
         model = left(p_model, 80),
         input_tokens = greatest(coalesce(p_input, 0), 0),
         output_tokens = greatest(coalesce(p_output, 0), 0),
         cache_read_tokens = greatest(coalesce(p_cache_read, 0), 0),
         cache_write_tokens = greatest(coalesce(p_cache_write, 0), 0),
         web_searches = greatest(coalesce(p_searches, 0), 0),
         cost_usd = greatest(coalesce(p_cost_usd, cost_usd), 0),
         finished_at = now()
   where id = p_id and finish_key = p_key and user_id = (select auth.uid())::text and status = 'running';
  return found;
end $$;

revoke all on function public.iron_ai_begin(text, numeric, integer, integer, numeric) from public, anon;
revoke all on function public.iron_ai_finish(uuid, uuid, text, text, integer, integer, integer, integer, integer, numeric) from public, anon;
grant execute on function public.iron_ai_begin(text, numeric, integer, integer, numeric) to authenticated;
grant execute on function public.iron_ai_finish(uuid, uuid, text, text, integer, integer, integer, integer, integer, numeric) to authenticated;
