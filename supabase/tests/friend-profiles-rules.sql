-- Checks 20261229_iron_friend_profiles.sql as real signed-in roles, after it is applied.
-- ALWAYS ends in an error on purpose, so everything it does is undone. Every line should say PASS.
do $t$
declare
 a text:='00000000-0000-4000-8000-00000000000a'; b text:='00000000-0000-4000-8000-00000000000b'; v text:='00000000-0000-4000-8000-00000000000c'; c text:='00000000-0000-4000-8000-00000000000d';
 o text:=E'\n'; n int; m date:=date_trunc('week',current_date)::date; j jsonb; r record; wa uuid; pa uuid; pv uuid; cid uuid; fake uuid;
begin
 -- a = you, b = friend, c = friend of both, v = stranger
 insert into iron_public_profiles(user_id,username) values (a,'zz-test-a'),(b,'zz-test-b'),(v,'zz-test-v'),(c,'zz-test-c');
 insert into iron_friendships(requester,addressee,status) values (a,b,'accepted'),(a,c,'accepted'),(b,c,'accepted');
 insert into iron_profiles(user_id,settings) values (b,'{"customExercises":[{"id":"custom-1","name":"Sled Push","group":"Quads"}]}');
 insert into iron_workouts(user_id,date,exercises) values
  (b,m,'[{"exerciseId":"bench","sets":[{"weight":200,"reps":20,"warmup":true},{"weight":185,"reps":5},{"weight":"195","reps":"1"},{"weight":300,"reps":0}]},{"exerciseId":"custom-1","sets":[{"weight":90,"reps":10}]}]') returning id into wa;
 insert into iron_workouts(user_id,date,exercises) values (b,m,'[{"exerciseId":"squat","sets":[{"weight":225,"reps":5}]}]'),(b,m-7,'[{"exerciseId":"squat","sets":[{"weight":"abc","reps":5}]}]'),(b,m-14,'[{"exerciseId":"bench","sets":[{"weight":100,"reps":0}]}]'),(b,m-21,'"junk"'),(v,m,'[{"exerciseId":"bench","sets":[{"weight":100,"reps":5}]}]');
 select id into fake from iron_workouts where user_id=v limit 1;
 insert into iron_runs(user_id,date,distance_m,duration_s) values (b,m,3000,900),(b,m,2000,600);

 perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 insert into iron_posts(user_id,summary,kind,workout_id) values (b,'{}','workout',wa) returning id into pa;
 insert into iron_posts(user_id,summary,kind,workout_id) values (b,'{}','workout',fake) returning id into pv;

 reset role; perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from iron_leaderboard(m); o:=o||case when n=3 then 'PASS' else 'FAIL' end||' board has you and 2 friends n='||n||E'\n';
 select * into r from iron_leaderboard(m) where user_id=b; o:=o||case when r.lifts=1 and r.runs=1 and r.metres=5000 and r.weeks=2 then 'PASS' else 'FAIL' end||' two workouts in a day count once, weeks stop at a workout with nothing done: '||r.lifts||' '||r.runs||' '||r.metres||' '||r.weeks||E'\n';
 select count(*) into n from iron_leaderboard(m+1); o:=o||case when n=0 then 'PASS' else 'FAIL' end||' only whole weeks'||E'\n';
 select count(*) into n from iron_workouts where user_id<>a; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' friends workouts stay private n='||n||E'\n';
 j:=iron_friend_stats(b,m);
 o:=o||case when (j->>'workouts')::int=3 and (j->>'runs')::int=2 and (j->>'metres')::numeric=5000 and jsonb_array_length(j->'days')=3 then 'PASS' else 'FAIL' end||' totals '||(j-'lifts'-'days')::text||E'\n';
 o:=o||case when exists(select 1 from jsonb_array_elements(j->'lifts') l where l->>'id'='bench' and (l->>'weight')::numeric=185 and (l->>'best')::int=216) then 'PASS' else 'FAIL' end||' record skips warm-ups and sets with no reps'||E'\n';
 o:=o||case when exists(select 1 from jsonb_array_elements(j->'lifts') l where l->>'name'='Sled Push') then 'PASS' else 'FAIL' end||' their own exercises have names'||E'\n';
 o:=o||case when iron_friend_stats(v,m) is null then 'PASS' else 'FAIL' end||' stranger stats blocked'||E'\n';
 o:=o||case when iron_friend_stats(a,m) is not null then 'PASS' else 'FAIL' end||' own stats work'||E'\n';
 j:=iron_post_plan(pa); o:=o||case when jsonb_array_length(j)=2 and (j->0->>'sets')::int=2 and j->1->>'name'='Sled Push' and j::text not like '%185%' then 'PASS' else 'FAIL' end||' plan has sets and no weights'||E'\n';
 o:=o||case when iron_post_plan(pv) is null then 'PASS' else 'FAIL' end||' a post cannot open a strangers workout'||E'\n';
 begin perform iron_sets(b); o:=o||'FAIL helper callable'||E'\n'; exception when insufficient_privilege then o:=o||'PASS helpers are not callable'||E'\n'; end;
 begin insert into iron_blocks(blocker,blocked) values (b,a); o:=o||'FAIL forged block'||E'\n'; exception when insufficient_privilege then o:=o||'PASS cannot forge a block'||E'\n'; end;
 insert into iron_post_comments(post_id,body) values (pa,'hello') returning id into cid; insert into iron_post_likes(post_id,user_id) values (pa,a);

 -- c comments on b's post too, then reports and privacy
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',c,'role','authenticated')::text,true); set local role authenticated;
 insert into iron_post_comments(post_id,body) values (pa,'from c');
 perform iron_report('comment',cid::text,'harassment','  '); perform iron_report('comment',cid::text,'spam',null);
 begin perform iron_report('post',gen_random_uuid()::text,'spam'); o:=o||'FAIL reported nothing'||E'\n'; exception when raise_exception then o:=o||'PASS cannot report what you cannot see'||E'\n'; end;
 begin select count(*) into n from iron_reports; o:=o||'FAIL read reports'||E'\n'; exception when insufficient_privilege then o:=o||'PASS reports are private'||E'\n'; end;
 reset role; select count(*) into n from iron_reports where reporter=c and reported=a and reason='spam' and copy->>'body'='hello'; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' one report with a copy n='||n||E'\n';
 insert into iron_notification_prefs(user_id,share_stats,on_leaderboards) values (b,false,false);
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 o:=o||case when iron_friend_stats(b,m)='{"hidden":true}'::jsonb then 'PASS' else 'FAIL' end||' hidden stats stay hidden'||E'\n';
 select count(*) into n from iron_leaderboard(m) where user_id=b; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' hidden from the board'||E'\n';

 -- a blocks c, then b (the post owner)
 perform iron_block(c);
 select count(*) into n from iron_post_comments where user_id=c; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' blocked comments hidden on a mutual friends post n='||n||E'\n';
 select count(*) into n from iron_public_profiles where user_id=c; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' blocked person not searchable'||E'\n';
 select count(*) into n from iron_my_blocks(); o:=o||case when n=1 then 'PASS' else 'FAIL' end||' block list has a name'||E'\n';
 reset role; delete from iron_notifications where user_id in (a,b,c,v);
 perform set_config('request.jwt.claims',json_build_object('sub',c,'role','authenticated')::text,true); set local role authenticated;
 select count(*) into n from iron_public_profiles where user_id=a; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' they cannot find you'||E'\n';
 begin insert into iron_friendships(requester,addressee) values (c,a); o:=o||'FAIL blocked request'||E'\n'; exception when insufficient_privilege then o:=o||'PASS they cannot send a request'||E'\n'; end;
 select count(*) into n from iron_blocks; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' they cannot see the block'||E'\n';
 insert into iron_post_comments(post_id,body) values (pa,'again');
 reset role; select count(*) into n from iron_notifications where user_id=a; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' no alert from someone you blocked'||E'\n';
 select count(*) into n from iron_notifications where user_id=b; o:=o||case when n=1 then 'PASS' else 'FAIL' end||' everyone else still gets theirs n='||n||E'\n';
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 perform iron_block(b); select count(*) into n from iron_posts; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' their posts are gone n='||n||E'\n';
 reset role; select count(*) into n from iron_post_comments where user_id=a; o:=o||case when n=0 then 'PASS' else 'FAIL' end||' your comments left their posts n='||n||E'\n';
 select count(*) into n from iron_friendships where a in (requester,addressee); o:=o||case when n=0 then 'PASS' else 'FAIL' end||' friendships ended'||E'\n';
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 delete from iron_blocks where blocker=a; select count(*) into n from iron_public_profiles where user_id in (b,c); o:=o||case when n=2 then 'PASS' else 'FAIL' end||' unblocking brings them back in search'||E'\n';
 reset role; set local role anon;
 begin perform iron_leaderboard(m); o:=o||'FAIL signed out board'||E'\n'; exception when insufficient_privilege then o:=o||'PASS signed out blocked'||E'\n'; end;
 reset role;
 raise exception E'ROLLED BACK ON PURPOSE\n%',o;
end $t$;
