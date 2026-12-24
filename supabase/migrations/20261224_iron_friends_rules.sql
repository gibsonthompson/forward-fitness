-- Friend rules. Before this, the person receiving a request could rewrite who sent it while
-- accepting, which made them "friends" with anyone and showed them that person's posts.

-- Only what the app uses. Row level security does not cover TRUNCATE, so it goes too.
revoke all on public.iron_friendships, public.iron_posts, public.iron_post_likes, public.iron_public_profiles from anon, authenticated;

grant select, delete on public.iron_friendships to authenticated;
grant insert (requester, addressee) on public.iron_friendships to authenticated;
grant update (status, accepted_at) on public.iron_friendships to authenticated;

grant select, delete on public.iron_posts to authenticated;
grant insert (user_id, workout_id, summary, caption) on public.iron_posts to authenticated;

grant select, delete on public.iron_post_likes to authenticated;
grant insert (post_id, user_id) on public.iron_post_likes to authenticated;

grant select, insert, update on public.iron_public_profiles to authenticated;

-- Only a request that is still waiting can be accepted, and only by the person it was sent to.
alter policy fr_accept on public.iron_friendships
  using ((select auth.uid())::text = addressee and status = 'pending')
  with check ((select auth.uid())::text = addressee and status = 'accepted');

-- You can ask whether someone is your friend, not whether two other people are friends.
create or replace function public.iron_is_friend(a text, b text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select auth.uid()::text in (a, b) and exists (
    select 1 from public.iron_friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  );
$function$;

-- A post is a short summary. Without a limit, one post could fill every friend's feed.
alter table public.iron_posts
  add constraint iron_posts_summary_check check (octet_length(summary::text) <= 20000);
