-- Checks 20261230_iron_safe_saves.sql as real signed-in roles, after it is applied.
-- ALWAYS ends in an error on purpose, so everything it does is undone. Every line should say PASS.
do $t$
declare
 a text:='00000000-0000-4000-8000-00000000000a'; b text:='00000000-0000-4000-8000-00000000000b';
 g uuid:='00000000-0000-4000-8000-0000000000a1'; g2 uuid:='00000000-0000-4000-8000-0000000000a2'; p1 uuid:='00000000-0000-4000-8000-0000000000b1'; p2 uuid:='00000000-0000-4000-8000-0000000000b2'; r1 uuid:='00000000-0000-4000-8000-0000000000c1';
 o text:=E'\n'; n int; x text; s uuid; j jsonb; r record; d date:=current_date;
begin
 insert into public.iron_profiles(user_id,weight,settings) values (b,150,'{"keep":1}');
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 -- settings
 perform public.iron_save_settings('{"goals":["strength"],"weekSchedule":["x"]}',170);
 perform public.iron_save_settings('{"restSeconds":90}');
 select settings,weight into r from public.iron_profiles where user_id=a;
 o:=o||case when r.settings='{"goals":["strength"],"weekSchedule":["x"],"restSeconds":90}'::jsonb and r.weight=170 then 'PASS' else 'FAIL' end||' settings merge: '||r.settings::text||E'\n';
 -- a new goal, all in one
 j:=jsonb_build_object('end_goals','replaced','goal',jsonb_build_object('id',g,'distance_m',5000,'target_time_s',1200,'goal_date',d+60,'setup','{"units":"mi"}'::jsonb),'plan',jsonb_build_object('id',p1,'goal_id',g,'phases','{"start":"x"}'::jsonb,'current_vdot',40,'paces','{"easy":1}'::jsonb),
  'sessions',jsonb_build_array(jsonb_build_object('plan_id',p1,'date',d,'type','easy','distance_m',5000,'target_pace','{"fast":300}'::jsonb),jsonb_build_object('plan_id',p1,'date',d+2,'type','interval','distance_m',6000,'target_pace','{"fast":250}'::jsonb)),
  'estimate',jsonb_build_object('vdot',40,'source','setup','date',d),'changes',jsonb_build_array(jsonb_build_object('plan_id',p1,'kind','created','reason','one'),jsonb_build_object('plan_id',p1,'kind','x','reason','two')));
 x:=public.iron_run_save(j); select count(*) into n from public.iron_run_plan_sessions where plan_id=p1;
 o:=o||case when x='ok' and n=2 then 'PASS' else 'FAIL' end||' goal, plan and sessions saved '||x||E'\n';
 o:=o||case when public.iron_run_save(j)='duplicate' then 'PASS' else 'FAIL' end||' trying again does nothing'||E'\n';
 select string_agg(reason,',' order by created_at) into x from public.iron_plan_changes where plan_id=p1; o:=o||case when x='one,two' then 'PASS' else 'FAIL' end||' reasons keep their order'||E'\n';
 -- a broken second goal leaves the first alone
 begin
  perform public.iron_run_save(jsonb_build_object('end_goals','replaced','goal',jsonb_build_object('id',g2,'distance_m',5000,'target_time_s',1200,'goal_date',d+60),'plan',jsonb_build_object('id',p2,'goal_id',g2,'phases','{}'::jsonb,'current_vdot',40,'paces','{}'::jsonb),'sessions',jsonb_build_array(jsonb_build_object('plan_id',p2,'date',d,'type','nonsense'))));
  o:=o||'FAIL bad goal was accepted'||E'\n';
 exception when check_violation then
  select count(*) into n from public.iron_run_goals where status='active' and id=g; select n+count(*) into n from public.iron_run_plans where active and id=p1;
  o:=o||case when n=2 then 'PASS' else 'FAIL' end||' a failed goal leaves the old one running'||E'\n';
 end;
 -- log a run
 select id into s from public.iron_run_plan_sessions where plan_id=p1 and date=d;
 j:=jsonb_build_object('expect',jsonb_build_object('plan_id',p1,'version',1),'run',jsonb_build_object('id',r1,'date',d,'distance_m',5000,'duration_s',1500,'rpe',4,'plan_session_id',s,'splits','{"a":1}'::jsonb),'clear',jsonb_build_object('plan_id',p1,'from',d+1),
  'sessions',jsonb_build_array(jsonb_build_object('plan_id',p1,'date',d+3,'type','easy','distance_m',4000)),'session_updates',jsonb_build_array(jsonb_build_object('id',s,'status','done','target_pace',null)),'plan_update',jsonb_build_object('id',p1,'current_vdot',42),'estimate',jsonb_build_object('vdot',42,'source','race','date',d),'changes',jsonb_build_array(jsonb_build_object('plan_id',p1,'kind','k','reason','r')));
 x:=public.iron_run_save(j);
 select * into r from public.iron_run_plans where id=p1; select string_agg(type||' '||status||' '||coalesce(target_pace::text,'-'),', ' order by date) into x from public.iron_run_plan_sessions where plan_id=p1;
 o:=o||case when x='easy done -, easy planned -' and r.version=2 and r.current_vdot=42 and r.paces='{"easy":1}'::jsonb then 'PASS' else 'FAIL' end||' run logged and week replaced: '||x||E'\n';
 select count(*) into n from public.iron_fitness_estimates where run_id=r1; select n+count(*) into n from public.iron_plan_changes where run_id=r1; o:=o||case when n=2 then 'PASS' else 'FAIL' end||' linked to the run'||E'\n';
 x:=public.iron_run_save(j); select count(*) into n from public.iron_runs where user_id=a; o:=o||case when x='duplicate' and n=1 then 'PASS' else 'FAIL' end||' the same run never saves twice'||E'\n';
 o:=o||case when public.iron_run_save(jsonb_build_object('expect',jsonb_build_object('plan_id',p1,'version',1),'end_goals','abandoned'))='stale' then 'PASS' else 'FAIL' end||' an old copy of the plan is refused'||E'\n';
 -- someone else
 reset role; perform set_config('request.jwt.claims',json_build_object('sub',b,'role','authenticated')::text,true); set local role authenticated;
 perform public.iron_run_save(jsonb_build_object('delete_run',r1,'clear',jsonb_build_object('plan_id',p1,'from',d),'end_goals','abandoned','session_updates',jsonb_build_array(jsonb_build_object('id',s,'status','skipped')),'plan_update',jsonb_build_object('id',p1,'current_vdot',9)));
 reset role; select count(*) into n from public.iron_runs where id=r1; select n+count(*) into n from public.iron_run_plan_sessions where plan_id=p1; select n+count(*) into n from public.iron_run_goals where id=g and status='active'; select n+count(*) into n from public.iron_run_plans where id=p1 and current_vdot=42; select n+count(*) into n from public.iron_run_plan_sessions where id=s and status='done';
 o:=o||case when n=6 then 'PASS' else 'FAIL' end||' a stranger changes nothing n='||n||E'\n';
 select settings into j from public.iron_profiles where user_id=b; o:=o||case when j='{"keep":1}' then 'PASS' else 'FAIL' end||' other settings untouched'||E'\n';
 -- delete
 perform set_config('request.jwt.claims',json_build_object('sub',a,'role','authenticated')::text,true); set local role authenticated;
 perform public.iron_run_save(jsonb_build_object('delete_run',r1)); select status into x from public.iron_run_plan_sessions where id=s; select count(*) into n from public.iron_runs where id=r1;
 o:=o||case when n=0 and x='planned' then 'PASS' else 'FAIL' end||' deleting a run reopens its session'||E'\n';
 reset role; perform set_config('request.jwt.claims','{"role":"anon"}',true); set local role anon;
 begin perform public.iron_run_save('{}'); o:=o||'FAIL signed out allowed'; exception when insufficient_privilege then o:=o||'PASS signed out is refused'; end;
 reset role; raise exception '%', o;
end $t$;
