-- Runs brought in from Apple Health, and when each run started so the same run isn't counted twice.
alter table public.iron_runs add column if not exists started_at timestamptz;
alter table public.iron_runs add column if not exists health_id text;
alter table public.iron_runs add column if not exists avg_hr numeric check (avg_hr is null or (avg_hr > 20 and avg_hr < 260));
alter table public.iron_runs add column if not exists device text;
create unique index if not exists iron_runs_health_id on public.iron_runs (user_id, health_id) where health_id is not null;
comment on column public.iron_runs.health_id is 'The workout id in Apple Health. Null for runs recorded or logged in the app.';
