-- Metres climbed on a recorded run. The elevation and pace charts live in splits.profile.
alter table public.iron_runs add column if not exists elevation_gain_m numeric check (elevation_gain_m is null or (elevation_gain_m >= 0 and elevation_gain_m < 20000));
comment on column public.iron_runs.elevation_gain_m is 'Metres climbed, smoothed. Null for runs logged by hand or without altitude.';
