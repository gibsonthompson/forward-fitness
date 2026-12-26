-- Applied to the production Supabase project on 2026-12-26 via migration "iron_safe_saves".
-- Both functions run as the person calling them, so row level security still decides what they can touch.

-- Settings: only what changed is sent, so two devices can't overwrite each other.
create or replace function public.iron_save_settings(p_patch jsonb, p_weight numeric default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'settings must be an object' using errcode = '22023'; end if;
  insert into public.iron_profiles as p (user_id, weight, settings)
  values (auth.uid()::text, coalesce(p_weight, 180), p_patch)
  on conflict (user_id) do update set
    weight = coalesce(p_weight, p.weight),
    settings = coalesce(p.settings, '{}'::jsonb) || excluded.settings
  returning p.id into v_id;
  return v_id;
end $$;

-- Running: everything one action changes, saved together or not at all.
-- 'duplicate': this run or goal is already saved, so a retry is safe. 'stale': the plan changed since it was read.
create or replace function public.iron_run_save(p jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_run uuid := (p->'run'->>'id')::uuid;
  v_goal uuid := (p->'goal'->>'id')::uuid;
  u jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_run is not null and exists (select 1 from public.iron_runs where id = v_run) then return 'duplicate'; end if;
  if v_goal is not null and exists (select 1 from public.iron_run_goals where id = v_goal) then return 'duplicate'; end if;
  if p ? 'expect' then
    perform 1 from public.iron_run_plans
      where id = (p->'expect'->>'plan_id')::uuid and active and version = (p->'expect'->>'version')::int for update;
    if not found then return 'stale'; end if;
  end if;

  if p ? 'end_goals' then -- 'replaced', 'completed' or 'abandoned'
    update public.iron_run_plans set active = false
      where active and goal_id in (select id from public.iron_run_goals where status = 'active' and user_id = auth.uid()::text);
    update public.iron_run_goals set status = p->>'end_goals' where status = 'active' and user_id = auth.uid()::text;
  end if;
  if v_goal is not null then
    insert into public.iron_run_goals (id, distance_m, target_time_s, goal_date, setup)
    select v_goal, x.distance_m, x.target_time_s, x.goal_date, coalesce(x.setup, '{}'::jsonb)
    from jsonb_to_record(p->'goal') as x(distance_m numeric, target_time_s int, goal_date date, setup jsonb);
  end if;
  if p ? 'plan' then
    insert into public.iron_run_plans (id, goal_id, phases, current_vdot, paces)
    select x.id, x.goal_id, x.phases, x.current_vdot, x.paces
    from jsonb_to_record(p->'plan') as x(id uuid, goal_id uuid, phases jsonb, current_vdot numeric, paces jsonb);
  end if;
  if v_run is not null then
    insert into public.iron_runs (id, date, distance_m, duration_s, moving_s, rpe, pain, notes, source, route, splits, work_pace_s_per_km, implied_vdot, plan_session_id, elevation_gain_m, started_at, health_id, avg_hr, device)
    select v_run, x.date, x.distance_m, x.duration_s, x.moving_s, x.rpe, coalesce(x.pain, 'none'), x.notes, coalesce(x.source, 'manual'), x.route, x.splits, x.work_pace_s_per_km, x.implied_vdot, x.plan_session_id, x.elevation_gain_m, x.started_at, x.health_id, x.avg_hr, x.device
    from jsonb_to_record(p->'run') as x(date date, distance_m numeric, duration_s int, moving_s int, rpe numeric, pain text, notes text, source text, route text, splits jsonb, work_pace_s_per_km numeric, implied_vdot numeric, plan_session_id uuid, elevation_gain_m numeric, started_at timestamptz, health_id text, avg_hr numeric, device text);
  end if;
  if p ? 'delete_run' then
    update public.iron_run_plan_sessions set status = 'planned'
      where id = (select plan_session_id from public.iron_runs where id = (p->>'delete_run')::uuid);
    delete from public.iron_runs where id = (p->>'delete_run')::uuid;
  end if;
  if p ? 'clear' then
    delete from public.iron_run_plan_sessions
      where plan_id = (p->'clear'->>'plan_id')::uuid and status = 'planned' and date >= (p->'clear'->>'from')::date;
  end if;
  if p ? 'sessions' then
    insert into public.iron_run_plan_sessions (plan_id, date, type, structure, target_pace, distance_m, purpose, status)
    select x.plan_id, x.date, x.type, coalesce(x.structure, '{}'::jsonb), x.target_pace, x.distance_m, x.purpose, coalesce(x.status, 'planned')
    from jsonb_to_recordset(p->'sessions') as x(plan_id uuid, date date, type text, structure jsonb, target_pace jsonb, distance_m numeric, purpose text, status text);
  end if;
  for u in select value from jsonb_array_elements(coalesce(p->'session_updates', '[]'::jsonb)) loop
    update public.iron_run_plan_sessions s set
      date = coalesce((u->>'date')::date, s.date),
      type = coalesce(u->>'type', s.type),
      status = coalesce(u->>'status', s.status),
      structure = case when u ? 'structure' then coalesce(nullif(u->'structure', 'null'::jsonb), '{}'::jsonb) else s.structure end,
      target_pace = case when u ? 'target_pace' then nullif(u->'target_pace', 'null'::jsonb) else s.target_pace end,
      distance_m = case when u ? 'distance_m' then (u->>'distance_m')::numeric else s.distance_m end,
      purpose = case when u ? 'purpose' then u->>'purpose' else s.purpose end
    where s.id = (u->>'id')::uuid;
  end loop;
  if p ? 'plan_update' then
    u := p->'plan_update';
    update public.iron_run_plans t set
      current_vdot = coalesce((u->>'current_vdot')::numeric, t.current_vdot),
      paces = coalesce(u->'paces', t.paces),
      phases = coalesce(u->'phases', t.phases),
      version = t.version + 1
    where t.id = (u->>'id')::uuid;
  end if;
  if p ? 'estimate' then
    insert into public.iron_fitness_estimates (vdot, source, date, run_id)
    select x.vdot, x.source, x.date, v_run from jsonb_to_record(p->'estimate') as x(vdot numeric, source text, date date);
  end if;
  if p ? 'changes' then
    -- A moment apart, so the plan history keeps them in order.
    insert into public.iron_plan_changes (plan_id, kind, reason, run_id, created_at)
    select (c.value->>'plan_id')::uuid, c.value->>'kind', c.value->>'reason', v_run, now() + c.ordinality * interval '1 millisecond'
    from jsonb_array_elements(p->'changes') with ordinality as c;
  end if;
  return 'ok';
end $$;

revoke all on function public.iron_save_settings(jsonb, numeric) from public, anon;
revoke all on function public.iron_run_save(jsonb) from public, anon;
grant execute on function public.iron_save_settings(jsonb, numeric) to authenticated;
grant execute on function public.iron_run_save(jsonb) to authenticated;
