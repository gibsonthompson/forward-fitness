-- Checks 20261231_iron_delete_account.sql after it is applied.
-- ALWAYS ends in an error on purpose, so everything it does is undone. Every line should say PASS.
do $t$
declare
 a uuid:='00000000-0000-4000-8000-00000000000a'; b uuid:='00000000-0000-4000-8000-00000000000b';
 o text:=E'\n'; n int; m int; t text; left_over text:=''; post_a uuid; post_b uuid; x boolean;
begin
 insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
  (a,'zz-test-a@callbirdai.com','{"app":"forward-fitness"}','{"app":"forward-fitness"}'),(b,'zz-test-b@callbirdai.com','{"app":"forward-fitness"}','{"app":"forward-fitness"}');
 insert into public.iron_public_profiles(user_id,username) values (a::text,'zztesta'),(b::text,'zztestb');
 insert into public.iron_profiles(user_id,weight) values (a::text,150),(b::text,160);
 insert into public.iron_workouts(user_id,date,exercises) values (a::text,current_date,'[]'),(b::text,current_date,'[]');
 insert into public.iron_runs(user_id,date,distance_m,duration_s,source) values (a::text,current_date,5000,1500,'manual');
 insert into public.iron_friendships(requester,addressee,status) values (a::text,b::text,'accepted');
 insert into public.iron_posts(user_id,summary) values (a::text,'{}') returning id into post_a;
 insert into public.iron_posts(user_id,summary) values (b::text,'{}') returning id into post_b;
 insert into public.iron_post_comments(post_id,user_id,body) values (post_a,b::text,'x'),(post_b,a::text,'y');
 insert into public.iron_post_likes(post_id,user_id) values (post_b,a::text);
 insert into public.iron_blocks(blocker,blocked) values (b::text,a::text);
 insert into public.iron_ai_usage(user_id,feature,status,cost_usd) values (a::text,'coach','done',0.01);
 x:=public.iron_login_is_ours(a); o:=o||case when x then 'PASS' else 'FAIL' end||' our login can be removed'||E'\n';
 select count(*) into n from auth.users u where u.email not like '%@callbirdai.com' and public.iron_login_is_ours(u.id); o:=o||case when n=0 then 'PASS' else 'FAIL' end||' another app''s login is never removed'||E'\n';
 create table public.zz_test_app(user_id uuid); insert into public.zz_test_app values (b); x:=public.iron_login_is_ours(b);
 o:=o||case when not x then 'PASS' else 'FAIL' end||' a login another app also uses is kept'||E'\n'; drop table public.zz_test_app;
 x:=public.iron_delete_account(a);
 for t in select k.table_name||'|'||k.column_name from information_schema.columns k join information_schema.tables z using(table_schema,table_name) where k.table_schema='public' and z.table_type='BASE TABLE' and k.table_name like 'iron\_%' and k.table_name<>'iron_deleted_accounts' and k.data_type in ('text','jsonb') loop
  execute format('select count(*) from public.%I where %I::text like $1',split_part(t,'|',1),split_part(t,'|',2)) into n using '%'||a::text||'%'; if n>0 then left_over:=left_over||t||' '; end if;
 end loop;
 o:=o||case when x and left_over='' then 'PASS' else 'FAIL' end||' nothing left anywhere '||left_over||E'\n';
 select count(*) into n from public.iron_posts where id=post_b; select count(*) into m from public.iron_workouts where user_id=b::text;
 o:=o||case when n=1 and m=1 and exists(select 1 from public.iron_profiles where user_id=b::text) then 'PASS' else 'FAIL' end||' the friend keeps everything'||E'\n';
 insert into public.iron_workouts(user_id,date,exercises) values (a::text,current_date,'[]'); perform public.iron_nightly(); select count(*) into n from public.iron_workouts where user_id=a::text;
 o:=o||case when n=1 then 'PASS' else 'FAIL' end||' the sweep leaves a login that still exists'||E'\n';
 delete from auth.users where id=a; perform public.iron_nightly(); select count(*) into n from public.iron_workouts where user_id=a::text;
 o:=o||case when n=0 then 'PASS' else 'FAIL' end||' the sweep clears a late upload'||E'\n';
 update public.iron_deleted_accounts set deleted_at=now()-interval '3 days' where user_id=a::text; perform public.iron_nightly();
 o:=o||case when not exists(select 1 from public.iron_deleted_accounts where user_id=a::text) then 'PASS' else 'FAIL' end||' then the ID is forgotten'||E'\n';
 begin set local role authenticated; perform public.iron_delete_account(b); o:=o||'FAIL a person could call it'||E'\n'; exception when insufficient_privilege then o:=o||'PASS nobody can call it directly'||E'\n'; end;
 reset role;
 raise exception '%', o;
end $t$;
