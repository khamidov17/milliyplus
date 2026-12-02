-- Result, timer, writing finalization and XP must commit together.
create or replace function public.complete_mock_result(p_user_id uuid,p_result jsonb)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare r public.mock_exam_results%rowtype; a public.mock_exam_attempts%rowtype;
  p public.profiles%rowtype; earned integer; total integer; today date := (now() at time zone 'utc')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('mock:'||(p_result->>'id'),0));
  select * into r from public.mock_exam_results where id=(p_result->>'id')::uuid and user_id=p_user_id;
  if found then return jsonb_build_object('result',to_jsonb(r)); end if;
  if p_result->>'attempt_id' is not null then
    select * into a from public.mock_exam_attempts where id=(p_result->>'attempt_id')::uuid and user_id=p_user_id for update;
    if not found then raise exception 'invalid_mock_attempt'; end if;
    if a.completed_at is not null then
      select * into r from public.mock_exam_results where attempt_id=a.id and user_id=p_user_id;
      if found then return jsonb_build_object('result',to_jsonb(r)); end if;
      raise exception 'invalid_mock_attempt';
    end if;
    if clock_timestamp()>a.expires_at+interval '10 seconds' then raise exception 'mock_attempt_expired'; end if;
    if a.mock_id<>p_result->>'mock_id' or to_jsonb(a.question_ids)<>p_result->'question_ids' then raise exception 'invalid_mock_attempt'; end if;
  end if;
  insert into public.mock_exam_results
  select (jsonb_populate_record(null::public.mock_exam_results,p_result||jsonb_build_object('user_id',p_user_id,'completed_at',now()))).*
  returning * into r;
  total:=r.correct_answers+r.wrong_answers+r.unanswered;
  earned:=case when total<=0 or r.correct_answers<=0 then 0 when r.correct_answers=total then round(r.correct_answers*2.5) else r.correct_answers*2 end;
  update public.profiles set xp=xp+earned,total_mocks_completed=total_mocks_completed+1,
    total_time_spent_seconds=total_time_spent_seconds+r.time_spent_seconds,
    streak_days=case when last_active_date=today then greatest(streak_days,1) when last_active_date=today-1 then streak_days+1 else 1 end,
    today_questions_solved=case when last_active_date=today then today_questions_solved else 0 end,
    last_active_date=today where id=p_user_id returning * into p;
  if earned>0 then insert into public.xp_events(user_id,amount,source) values(p_user_id,earned,'mock'); end if;
  if a.id is not null then
    update public.mock_exam_attempts set completed_at=now(),result_id=r.id where id=a.id;
    update public.english_mock_attempt_responses set status='finalized',finalized_at=now() where attempt_id=a.id and user_id=p_user_id and status='draft';
  end if;
  update public.group_students set mock_score=r.score where student_id=p_user_id and group_id=(select assigned_group_id from public.mock_exam_definitions where id=r.mock_id);
  return jsonb_build_object('result',to_jsonb(r),'profile',to_jsonb(p));
end $$;
revoke all on function public.complete_mock_result(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.complete_mock_result(uuid,jsonb) to service_role;
