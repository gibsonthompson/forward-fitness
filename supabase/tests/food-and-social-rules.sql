-- Checks 20261225_iron_food_and_social.sql as real signed-in roles, after it is applied.
-- ALWAYS ends in an error on purpose, so everything it does is undone. Every line should say PASS.
do $t$
declare
 a text:='00000000-0000-4000-8000-00000000000a'; b text:='00000000-0000-4000-8000-00000000000b'; v text:='00000000-0000-4000-8000-00000000000c';
 o text:=E'\n'; n int; pid uuid; cid uuid; k text;
begin
 -- a = poster, b = friend, v = stranger
 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 insert into iron_friendships(requester,addressee) values (b,a);
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from iron_notifications where kind='friend_request' and actor_id=b; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' request notifies n='||n||E'\n';
 update iron_friendships set status='accepted',accepted_at=now() where requester=b;
 insert into iron_posts(user_id,summary,kind) values (a,'{"x":1}','workout') returning id into pid;
 begin insert into iron_notifications(user_id,actor_id,kind) values (b,a,'post'); o:=o||'FAIL forged notification'||E'\n'; exception when insufficient_privilege then o:=o||'PASS forged notification blocked'||E'\n'; end;
 insert into iron_food_entries(name,calories,protein_g) values ('Eggs',150,12.5);
 begin insert into iron_food_entries(user_id,name) values (b,'x'); o:=o||'FAIL food for someone else'||E'\n'; exception when insufficient_privilege then o:=o||'PASS food for someone else blocked'||E'\n'; end;
 begin insert into iron_food_entries(name,calories) values ('x',-5); o:=o||'FAIL negative calories'||E'\n'; exception when check_violation then o:=o||'PASS negative calories blocked'||E'\n'; end;

 reset role; perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 select string_agg(kind,',' order by kind) into k from iron_notifications; o:=o||case when k='friend_accept,post' then 'PASS' else 'FAIL' end||' friend got '||coalesce(k,'none')||E'\n';
 select count(*) into n from iron_food_entries; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' food is private n='||n||E'\n';
 insert into iron_post_likes(post_id,user_id) values (pid,b); delete from iron_post_likes where user_id=b; insert into iron_post_likes(post_id,user_id) values (pid,b);
 insert into iron_post_comments(post_id,body) values (pid,'nice') returning id into cid;
 begin insert into iron_post_comments(post_id,body) values (pid,'   '); o:=o||'FAIL blank comment'||E'\n'; exception when check_violation then o:=o||'PASS blank comment blocked'||E'\n'; end;
 begin insert into iron_post_comments(post_id,user_id,body) values (pid,a,'forged'); o:=o||'FAIL forged comment'||E'\n'; exception when insufficient_privilege then o:=o||'PASS forged comment blocked'||E'\n'; end;
 begin update iron_notifications set kind='like'; o:=o||'FAIL rewrote notification'||E'\n'; exception when insufficient_privilege then o:=o||'PASS cannot rewrite notification'||E'\n'; end;
 update iron_notifications set read_at=now(); get diagnostics n=row_count; o:=o||case when n=2 then 'PASS' else 'FAIL' end||' mark own read n='||n||E'\n';
 insert into iron_notification_prefs(friend_workouts) values (false);

 reset role; perform set_config('request.jwt.claims',json_build_object('sub',v,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from iron_post_comments; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' stranger sees no comments n='||n||E'\n';
 begin insert into iron_post_comments(post_id,body) values (pid,'hi'); o:=o||'FAIL stranger commented'||E'\n'; exception when insufficient_privilege then o:=o||'PASS stranger cannot comment'||E'\n'; end;
 select count(*) into n from iron_notifications; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' stranger sees no notifications n='||n||E'\n';
 select count(*) into n from iron_notification_prefs; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' prefs are private n='||n||E'\n';

 reset role; perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from iron_notifications where kind='like'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' like twice notifies once n='||n||E'\n';
 select count(*) into n from iron_notifications where kind='comment'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' comment notifies owner n='||n||E'\n';
 insert into iron_post_comments(post_id,body) values (pid,'thanks');
 insert into iron_posts(user_id,summary,kind) values (a,'{}','workout'),(a,'{}','run');
 reset role;
 select count(*) into n from iron_notifications x join iron_posts p on p.id=x.post_id where x.user_id=b and x.kind='post' and p.kind='workout'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' workouts off means no new one n='||n||E'\n';
 select count(*) into n from iron_notifications x join iron_posts p on p.id=x.post_id where x.user_id=b and x.kind='post' and p.kind='run'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' runs still on n='||n||E'\n';
 select count(*) into n from iron_notifications where user_id=b and kind='comment'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' reply notifies commenter n='||n||E'\n';
 select count(*) into n from iron_notifications where user_id=actor_id; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' nobody is notified about themselves n='||n||E'\n';
 set local role authenticated;
 delete from iron_post_comments where id=cid; get diagnostics n=row_count; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' owner removes a comment n='||n||E'\n';
 delete from iron_friendships where requester=b;
 reset role;
 select count(*) into n from iron_notifications where user_id in (a,b); o:=o||case when n=0 then 'PASS' else 'FAIL' end||' unfriending clears notifications n='||n||E'\n';
 set local role anon;
 begin select count(*) into n from iron_food_entries; o:=o||'FAIL signed out read food'||E'\n'; exception when insufficient_privilege then o:=o||'PASS signed out blocked'||E'\n'; end;
 reset role;
 raise exception E'ROLLED BACK ON PURPOSE\n%',o;
end $t$;
