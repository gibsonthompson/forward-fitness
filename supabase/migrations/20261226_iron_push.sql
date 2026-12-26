-- Lock-screen alerts. A new notification asks api/push.js to send it to the person's phones.

create table public.iron_push_devices (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id text not null,
  updated_at timestamptz not null default now()
);
create index iron_push_devices_user on public.iron_push_devices (user_id);
alter table public.iron_push_devices enable row level security;
revoke all on public.iron_push_devices from anon, authenticated; -- only through the functions below

alter table public.iron_notifications add column pushed_at timestamptz;

-- A phone belongs to whoever is signed in on it now.
create function public.iron_push_register(p_token text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.iron_push_devices (token, user_id) values (lower(p_token), auth.uid()::text)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
  -- Keep the 10 newest phones per person.
  delete from public.iron_push_devices d where d.user_id = auth.uid()::text
    and d.token not in (select token from public.iron_push_devices where user_id = auth.uid()::text order by updated_at desc limit 10);
end $$;

-- On sign-out, and when Apple says a phone no longer has the app. Knowing the token is the permission.
create function public.iron_push_forget(p_token text) returns void
language sql security definer set search_path to '' as $$
  delete from public.iron_push_devices where token = lower(p_token);
$$;

-- Hands one notification to the sender, once. The id is a random secret that only its owner can read,
-- so this doesn't need a server password.
create function public.iron_push_claim(p_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare n public.iron_notifications;
begin
  update public.iron_notifications set pushed_at = now()
   where id = p_id and pushed_at is null and read_at is null and created_at > now() - interval '15 minutes'
  returning * into n;
  if n.id is null then return null; end if;
  return jsonb_build_object(
    'kind', n.kind, 'post_id', n.post_id,
    'actor', (select username from public.iron_public_profiles where user_id = n.actor_id),
    'post_kind', (select kind from public.iron_posts where id = n.post_id),
    'post_name', (select summary->>'name' from public.iron_posts where id = n.post_id),
    'tokens', (select coalesce(jsonb_agg(token), '[]'::jsonb) from public.iron_push_devices where user_id = n.user_id));
end $$;

revoke all on function public.iron_push_register(text) from public, anon, authenticated;
revoke all on function public.iron_push_forget(text) from public, anon, authenticated;
revoke all on function public.iron_push_claim(uuid) from public, anon, authenticated;
grant execute on function public.iron_push_register(text) to authenticated;
grant execute on function public.iron_push_forget(text) to anon, authenticated;
grant execute on function public.iron_push_claim(uuid) to anon;

-- Sent after the change is saved. A failure never blocks the notification itself.
create function public.iron_push_send() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  begin
    if exists (select 1 from public.iron_push_devices where user_id = new.user_id) then
      perform net.http_post(url := 'https://forwardfitness.app/api/push', body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 15000);
    end if;
  exception when others then
    raise warning 'iron_push_send: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public.iron_push_send() from public, anon, authenticated;
create trigger iron_push_send after insert on public.iron_notifications for each row execute function public.iron_push_send();
