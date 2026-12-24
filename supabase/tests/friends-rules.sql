-- Checks 20261224_iron_friends_rules.sql as real signed-in roles, before it is applied.
-- It contains a copy of that migration and ALWAYS ends in an error on purpose, so everything
-- it does is undone. Every line in the error should say PASS. Then apply the migration.
do $t$
declare
 a text:='00000000-0000-4000-8000-00000000000a'; b text:='00000000-0000-4000-8000-00000000000b'; v text:='00000000-0000-4000-8000-00000000000c';
 o text:=E'\n'; n int; fid uuid; pid uuid; r boolean;
begin
 insert into iron_posts(user_id,summary) values (v,'{}');
 insert into iron_friendships(requester,addressee) values (a,b) returning id into fid;
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 update iron_friendships set requester=v,status='accepted' where id=fid;
 select count(*) into n from (select 1 from iron_posts where user_id=v) q; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'hole exists before the fix n='||n||E'\n';
 reset role; delete from iron_friendships where id=fid;

-- migration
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
-- end of migration

 reset role; perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 begin insert into iron_public_profiles(user_id,username) values (a,'zz-test-a'); get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'create profile rows='||n||E'\n'; exception when others then o:=o||'FAIL create profile: '||sqlerrm||E'\n'; end;
 begin insert into iron_public_profiles(user_id,username,avatar,updated_at) values (a,'zz-test-a2',null,now()) on conflict (user_id) do update set user_id=excluded.user_id,username=excluded.username,avatar=excluded.avatar,updated_at=excluded.updated_at; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'rename profile rows='||n||E'\n'; exception when others then o:=o||'FAIL rename profile: '||sqlerrm||E'\n'; end;
 begin insert into iron_friendships(requester,addressee) values (a,b); get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'send request rows='||n||E'\n'; exception when others then o:=o||'FAIL send request: '||sqlerrm||E'\n'; end;
 begin insert into iron_friendships(requester,addressee,status) values (a,v,'accepted'); o:=o||'FAIL request already accepted allowed'||E'\n'; exception when insufficient_privilege or check_violation then o:=o||'PASS request already accepted blocked: '||sqlerrm||E'\n'; end;
 begin insert into iron_friendships(requester,addressee) values (v,a); o:=o||'FAIL request forged from someone else allowed'||E'\n'; exception when insufficient_privilege or check_violation then o:=o||'PASS request forged from someone else blocked: '||sqlerrm||E'\n'; end;
 begin update iron_friendships set status='accepted' where requester=a; get diagnostics n=row_count; o:=o||case when n=0 then 'PASS ' else 'FAIL ' end||'sender cannot accept own rows='||n||E'\n'; exception when others then o:=o||'FAIL sender cannot accept own: '||sqlerrm||E'\n'; end;
 begin insert into iron_posts(user_id,summary,caption) values (a,'{"x":1}','hi'); get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'post rows='||n||E'\n'; exception when others then o:=o||'FAIL post: '||sqlerrm||E'\n'; end;
 begin insert into iron_posts(user_id,summary) values (a,json_build_object('x',repeat('y',21000))::jsonb); o:=o||'FAIL huge post allowed'||E'\n'; exception when insufficient_privilege or check_violation then o:=o||'PASS huge post blocked: '||sqlerrm||E'\n'; end;
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from (select 1 from iron_posts) q; o:=o||case when n=0 then 'PASS ' else 'FAIL ' end||'pending friend sees nothing n='||n||E'\n';
 begin update iron_friendships set requester=v,status='accepted' where addressee=b; o:=o||'FAIL the attack allowed'||E'\n'; exception when insufficient_privilege or check_violation then o:=o||'PASS the attack blocked: '||sqlerrm||E'\n'; end;
 begin update iron_friendships set status='accepted',accepted_at=now() where addressee=b; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'accept rows='||n||E'\n'; exception when others then o:=o||'FAIL accept: '||sqlerrm||E'\n'; end;
 select count(*) into n from (select 1 from iron_posts) q; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'friend sees one post only n='||n||E'\n';
 select id into pid from iron_posts limit 1;
 begin insert into iron_post_likes(post_id,user_id) values (pid,b); get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'like rows='||n||E'\n'; exception when others then o:=o||'FAIL like: '||sqlerrm||E'\n'; end;
 select count(*) into n from (select 1 from iron_post_likes) q; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'read likes n='||n||E'\n';
 begin delete from iron_post_likes where user_id=b; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'unlike rows='||n||E'\n'; exception when others then o:=o||'FAIL unlike: '||sqlerrm||E'\n'; end;
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',v,'role','authenticated')::text,true); set local role authenticated;
 select iron_is_friend(a,b) into r; o:=o||case when r then 'FAIL' else 'PASS' end||' stranger cannot ask about others'||E'\n';
 select count(*) into n from (select 1 from iron_posts) q; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'stranger sees only own n='||n||E'\n';
 begin delete from iron_friendships where addressee=b; get diagnostics n=row_count; o:=o||case when n=0 then 'PASS ' else 'FAIL ' end||'stranger cannot unfriend others rows='||n||E'\n'; exception when others then o:=o||'FAIL stranger cannot unfriend others: '||sqlerrm||E'\n'; end;
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 begin delete from iron_friendships where addressee=b; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'unfriend rows='||n||E'\n'; exception when others then o:=o||'FAIL unfriend: '||sqlerrm||E'\n'; end;
 begin delete from iron_posts where id=pid; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS ' else 'FAIL ' end||'delete own post rows='||n||E'\n'; exception when others then o:=o||'FAIL delete own post: '||sqlerrm||E'\n'; end;
 reset role;
 o:=o||case when has_table_privilege('authenticated','public.iron_posts','TRUNCATE') then 'FAIL' else 'PASS' end||' no truncate right'||E'\n';
 set local role anon;
 begin select count(*) into n from iron_public_profiles; o:=o||'FAIL signed out reading profiles allowed'||E'\n'; exception when insufficient_privilege or check_violation then o:=o||'PASS signed out reading profiles blocked: '||sqlerrm||E'\n'; end;
 reset role;
 raise exception E'ROLLED BACK ON PURPOSE\n%',o;
end $t$;
