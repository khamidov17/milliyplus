-- Run on a migrated database. Every fixture and counter write is rolled back.
begin;
do $$
declare
  u uuid := gen_random_uuid(); s uuid := gen_random_uuid(); q text := 'qa_short_'||gen_random_uuid();
  mc text; essay text; r jsonb; replay jsonb; before_xp int; after_xp int; denied boolean := false;
begin
  insert into profiles(id,telegram_id,name) values(u,-floor(random()*900000000000)::bigint,'B2C transaction-only QA');
  select id into mc from questions where subject_id='english' and not is_open_question limit 1;
  select id into essay from questions where authoring_context->>'module'='writing' limit 1;
  if mc is null or essay is null then raise exception 'Required objective/writing fixtures unavailable'; end if;
  insert into questions(id,subject_id,topic_id,question_text,options,is_open_question,authoring_context)
  select q,subject_id,topic_id,'QA short response','[]'::jsonb,true,'{"acceptedAnswers":["12.5"]}'::jsonb from questions where id=mc;
  insert into practice_sessions(id,user_id,subject_id,topic_id,difficulty,mode,total_questions,question_ids)
  values(s,u,'english','all','mixed','practice',3,array[mc,q,essay]);
  perform save_practice_answer(s,u,mc,'A',null,true,10,false);
  perform save_practice_answer(s,u,q,null,'25/2',true,20,false);
  perform save_practice_answer(s,u,q,null,'25/2',true,20,false);
  perform save_practice_answer(s,u,essay,null,'A submitted essay.',false,30,true);
  r:=finish_practice_session(s,u);
  if (r->'result'->>'correct_answers')::int<>2 or (r->'result'->>'wrong_answers')::int<>0
    or (r->'result'->>'total_questions')::int<>2 or (r->'result'->>'accuracy')::numeric<>100
    or (r->'result'->>'ungraded_count')::int<>1 or (r->'result'->>'time_spent_seconds')::int<>60 then
    raise exception 'Mixed answer grading failed: %',r;
  end if;
  select xp into before_xp from profiles where id=u;
  replay:=finish_practice_session(s,u);
  select xp into after_xp from profiles where id=u;
  if before_xp<>after_xp or replay->'result'<>r->'result' then raise exception 'Finish retry changed result/XP'; end if;
  if exists(select 1 from wrong_questions where user_id=u and question_id=essay) then raise exception 'Essay entered mistakes'; end if;
  begin perform save_practice_answer(s,u,mc,'B',null,false,10,false); exception when unique_violation then denied:=true; end;
  if not denied then raise exception 'Completed session accepted answer'; end if;
  denied:=false;
  begin perform finish_practice_session(s,gen_random_uuid()); exception when no_data_found then denied:=true; end;
  if not denied then raise exception 'Foreign user could finish'; end if;
  if has_function_privilege('authenticated','public.save_practice_answer(uuid,uuid,text,text,text,boolean,integer,boolean)','EXECUTE')
    or has_function_privilege('anon','public.finish_practice_session(uuid,uuid)','EXECUTE') then raise exception 'Browser role has grading privileges'; end if;
end $$;
do $$
declare k text := repeat('a',32)||replace(gen_random_uuid()::text,'-','');
begin
  if consume_api_rate_limit(k,2,60)<>0 or consume_api_rate_limit(k,2,60)<>0 or consume_api_rate_limit(k,2,60)<=0 then raise exception 'Shared limit failed'; end if;
  if has_function_privilege('authenticated','public.consume_api_rate_limit(text,integer,integer)','EXECUTE') then raise exception 'Browser limiter access'; end if;
end $$;
rollback;
select 'B2C database regression checks passed; fixtures rolled back' as result;
