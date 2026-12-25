-- Food log, run posts, comments and notifications.

-- ─── Food. One row per meal, so two phones can't overwrite each other's day. Photos are never stored. ───
create table public.iron_food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id text not null default (auth.uid())::text,
  date date not null default current_date,
  meal text not null default 'snack' check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  name text not null check (char_length(name) between 1 and 120),
  items jsonb not null default '[]'::jsonb check (octet_length(items::text) <= 8000),
  calories integer not null default 0 check (calories between 0 and 20000),
  protein_g numeric(6,1) not null default 0 check (protein_g between 0 and 2000),
  carbs_g numeric(6,1) not null default 0 check (carbs_g between 0 and 2000),
  fat_g numeric(6,1) not null default 0 check (fat_g between 0 and 2000),
  source text not null default 'manual' check (source in ('photo', 'text', 'manual')),
  created_at timestamptz not null default now()
);
create index iron_food_entries_user_date on public.iron_food_entries (user_id, date desc);
alter table public.iron_food_entries enable row level security;
create policy own_rows on public.iron_food_entries for all to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
revoke all on public.iron_food_entries from anon, authenticated;
grant select, insert, update, delete on public.iron_food_entries to authenticated;

alter table public.iron_ai_usage drop constraint iron_ai_usage_feature_check;
alter table public.iron_ai_usage add constraint iron_ai_usage_feature_check
  check (feature in ('coach', 'run_plan', 'route', 'report', 'food'));

-- ─── Runs can be posted too ───
alter table public.iron_posts
  add column kind text not null default 'workout' check (kind in ('workout', 'run')),
  add column run_id uuid references public.iron_runs(id) on delete set null;
create index if not exists iron_posts_created on public.iron_posts (created_at desc);
create index if not exists iron_posts_run on public.iron_posts (run_id) where run_id is not null;
grant insert (kind, run_id) on public.iron_posts to authenticated;

-- ─── Comments. Visible to whoever can see the post, because the post's own rules run inside. ───
create table public.iron_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.iron_posts(id) on delete cascade,
  user_id text not null default (auth.uid())::text,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index iron_post_comments_post on public.iron_post_comments (post_id, created_at);
alter table public.iron_post_comments enable row level security;
create policy pc_read on public.iron_post_comments for select to authenticated
  using (exists (select 1 from public.iron_posts p where p.id = post_id));
create policy pc_insert on public.iron_post_comments for insert to authenticated
  with check ((select auth.uid())::text = user_id and exists (select 1 from public.iron_posts p where p.id = post_id));
create policy pc_delete on public.iron_post_comments for delete to authenticated
  using ((select auth.uid())::text = user_id
    or exists (select 1 from public.iron_posts p where p.id = post_id and p.user_id = (select auth.uid())::text));
revoke all on public.iron_post_comments from anon, authenticated;
grant select, delete on public.iron_post_comments to authenticated;
grant insert (post_id, body) on public.iron_post_comments to authenticated;

-- ─── Notification settings. No row means everything is on. ───
create table public.iron_notification_prefs (
  user_id text primary key default (auth.uid())::text,
  friend_workouts boolean not null default true,
  friend_runs boolean not null default true,
  likes boolean not null default true,
  comments boolean not null default true,
  friend_requests boolean not null default true
);
alter table public.iron_notification_prefs enable row level security;
create policy own_rows on public.iron_notification_prefs for all to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
revoke all on public.iron_notification_prefs from anon, authenticated;
grant select, insert, update on public.iron_notification_prefs to authenticated;

-- ─── Notifications. Only the triggers below create them, so nobody can fake one. ───
create table public.iron_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  actor_id text not null,
  kind text not null check (kind in ('post', 'like', 'comment', 'friend_request', 'friend_accept')),
  post_id uuid references public.iron_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index iron_notifications_user on public.iron_notifications (user_id, created_at desc);
create index iron_notifications_post on public.iron_notifications (post_id);
-- Liking, unliking and liking again only notifies once.
create unique index iron_notifications_once on public.iron_notifications (user_id, actor_id, kind, post_id) where kind in ('post', 'like');
alter table public.iron_notifications enable row level security;
create policy no_read on public.iron_notifications for select to authenticated using ((select auth.uid())::text = user_id);
create policy no_update on public.iron_notifications for update to authenticated
  using ((select auth.uid())::text = user_id) with check ((select auth.uid())::text = user_id);
create policy no_delete on public.iron_notifications for delete to authenticated using ((select auth.uid())::text = user_id);
revoke all on public.iron_notifications from anon, authenticated;
grant select, delete on public.iron_notifications to authenticated;
grant update (read_at) on public.iron_notifications to authenticated;

-- A failed notification never blocks the post, like or comment that caused it.
create function public.iron_notify() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare
  v_owner text;
begin
  begin
    if tg_table_name = 'iron_posts' then
      insert into public.iron_notifications (user_id, actor_id, kind, post_id)
      select f.friend, new.user_id, 'post', new.id
        from (select case when requester = new.user_id then addressee else requester end as friend
                from public.iron_friendships where status = 'accepted' and new.user_id in (requester, addressee)) f
        left join public.iron_notification_prefs p on p.user_id = f.friend
       where case when new.kind = 'run' then coalesce(p.friend_runs, true) else coalesce(p.friend_workouts, true) end
      on conflict do nothing;

    elsif tg_table_name = 'iron_post_likes' then
      insert into public.iron_notifications (user_id, actor_id, kind, post_id)
      select o.user_id, new.user_id, 'like', new.post_id
        from public.iron_posts o left join public.iron_notification_prefs p on p.user_id = o.user_id
       where o.id = new.post_id and o.user_id <> new.user_id and coalesce(p.likes, true)
      on conflict do nothing;

    elsif tg_table_name = 'iron_post_comments' then
      select user_id into v_owner from public.iron_posts where id = new.post_id;
      -- The post's owner, plus anyone else in the conversation who can still see the post.
      insert into public.iron_notifications (user_id, actor_id, kind, post_id)
      select w.who, new.user_id, 'comment', new.post_id
        from (select v_owner as who
              union
              select c.user_id from public.iron_post_comments c
               where c.post_id = new.post_id
                 and exists (select 1 from public.iron_friendships f where f.status = 'accepted'
                              and ((f.requester = c.user_id and f.addressee = v_owner) or (f.requester = v_owner and f.addressee = c.user_id)))) w
        left join public.iron_notification_prefs p on p.user_id = w.who
       where w.who <> new.user_id and coalesce(p.comments, true);

    elsif tg_table_name = 'iron_friendships' and tg_op = 'INSERT' then
      insert into public.iron_notifications (user_id, actor_id, kind)
      select new.addressee, new.requester, 'friend_request'
       where coalesce((select friend_requests from public.iron_notification_prefs where user_id = new.addressee), true);

    elsif tg_table_name = 'iron_friendships' and tg_op = 'UPDATE' and new.status = 'accepted' and old.status <> 'accepted' then
      insert into public.iron_notifications (user_id, actor_id, kind)
      select new.requester, new.addressee, 'friend_accept'
       where coalesce((select friend_requests from public.iron_notification_prefs where user_id = new.requester), true);

    elsif tg_table_name = 'iron_friendships' and tg_op = 'DELETE' then
      delete from public.iron_notifications
       where (user_id = old.addressee and actor_id = old.requester) or (user_id = old.requester and actor_id = old.addressee);
    end if;
  exception when others then
    raise warning 'iron_notify %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $function$;
revoke all on function public.iron_notify() from public, anon, authenticated;

create trigger iron_notify_post after insert on public.iron_posts for each row execute function public.iron_notify();
create trigger iron_notify_like after insert on public.iron_post_likes for each row execute function public.iron_notify();
create trigger iron_notify_comment after insert on public.iron_post_comments for each row execute function public.iron_notify();
create trigger iron_notify_friend after insert or update or delete on public.iron_friendships for each row execute function public.iron_notify();
