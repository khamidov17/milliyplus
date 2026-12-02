-- "Bilmayman" (don't know) in practice.
--
-- A student who presses Bilmayman has answered: they are telling us they do
-- not know it. Until now the only way to send that was a null option, which
-- is indistinguishable from a skipped question, so finish_practice_session
-- counted it as omitted rather than wrong. `dont_know` records the intent so
-- it is graded as an answered-wrong question everywhere a practice result is
-- scored. Grading stays server-side: the route forces is_correct = false and
-- a null option/text whenever it sets this flag.
--
-- No new grants: practice_session_answers already has table-level grants
-- (select to authenticated, full DML to service_role) and RLS on, so the new
-- column inherits both.

alter table public.practice_session_answers
  add column if not exists dont_know boolean not null default false;

comment on column public.practice_session_answers.dont_know is
  'True when the student pressed Bilmayman: no option/text, graded as answered-wrong (not omitted).';

-- save_practice_answer gains p_dont_know. Dropped and recreated rather than
-- overloaded so PostgREST never has two candidates for the same named-arg call.
drop function if exists public.save_practice_answer(uuid, uuid, text, text, text, boolean, integer, boolean);

create function public.save_practice_answer(
  p_session_id uuid, p_user_id uuid, p_question_id text, p_option text, p_answer_text text,
  p_is_correct boolean, p_seconds integer, p_ungraded boolean, p_dont_know boolean default false
)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare s public.practice_sessions%rowtype; old_seconds integer := 0;
begin
  select * into s from public.practice_sessions where id=p_session_id and user_id=p_user_id for update;
  if not found then raise exception 'session_not_found' using errcode='P0002'; end if;
  if s.is_completed then raise exception 'already_completed' using errcode='23505'; end if;
  if not (p_question_id=any(s.question_ids)) then raise exception 'question_not_in_session'; end if;
  if p_dont_know and (p_is_correct or p_option is not null or nullif(btrim(p_answer_text), '') is not null) then
    raise exception 'dont_know_must_be_blank_and_wrong' using errcode='22023';
  end if;
  select time_spent_seconds into old_seconds from public.practice_session_answers where session_id=p_session_id and question_id=p_question_id;
  insert into public.practice_session_answers(session_id,question_id,selected_option_id,answer_text,is_correct,time_spent_seconds,dont_know)
  values(p_session_id,p_question_id,p_option::public.option_id,p_answer_text,p_is_correct,least(600,greatest(0,p_seconds)),coalesce(p_dont_know,false))
  on conflict(session_id,question_id) do update set selected_option_id=excluded.selected_option_id,
    answer_text=excluded.answer_text,is_correct=excluded.is_correct,time_spent_seconds=excluded.time_spent_seconds,
    dont_know=excluded.dont_know;
  update public.practice_sessions set time_spent_seconds=greatest(0,time_spent_seconds-coalesce(old_seconds,0)+least(600,greatest(0,p_seconds)))
  where id=p_session_id returning * into s;
  if not p_ungraded and not p_is_correct then
    insert into public.wrong_questions(user_id,question_id) values(p_user_id,p_question_id) on conflict do nothing;
  elsif not p_ungraded and s.mode='wrong_questions' then
    delete from public.wrong_questions where user_id=p_user_id and question_id=p_question_id;
  end if;
  return to_jsonb(s);
end $function$;

revoke all on function public.save_practice_answer(uuid, uuid, text, text, text, boolean, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.save_practice_answer(uuid, uuid, text, text, text, boolean, integer, boolean, boolean) to service_role;

-- finish_practice_session: identical to the live definition except that a
-- dont_know row counts as answered (and, being is_correct = false, wrong).
create or replace function public.finish_practice_session(p_session_id uuid, p_user_id uuid)
 returns jsonb
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := p_user_id;
  v_session public.practice_sessions%rowtype;
  v_correct_count int;
  v_answered_count int;
  v_total_count int;
  v_wrong_count int;
  v_ungraded_count int;
  v_activity_count int;
  v_accuracy int;
  v_answer_accuracy int;
  v_xp_earned int;
  v_time_spent int;
  v_completed_at timestamptz := now();
  v_topic_name text;
  v_result_row public.practice_results%rowtype;
  v_profile public.profiles%rowtype;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_session
  from public.practice_sessions
  where id = p_session_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  if v_session.is_completed then
    select * into v_result_row from public.practice_results where session_id = p_session_id;
    select * into v_profile from public.profiles where id = v_uid;
    return jsonb_build_object('result', to_jsonb(v_result_row), 'profile', to_jsonb(v_profile));
  end if;

  select count(*), count(*) filter (where a.is_correct)
    into v_answered_count, v_correct_count
  from public.practice_session_answers a
  join public.questions q on q.id = a.question_id
  where a.session_id = p_session_id
    and (a.selected_option_id is not null or nullif(btrim(a.answer_text), '') is not null or a.dont_know)
    and coalesce(q.authoring_context->>'module', '') <> 'writing';

  select count(*) into v_total_count from public.questions q
  where q.id = any(v_session.question_ids)
    and coalesce(q.authoring_context->>'module', '') <> 'writing';

  select count(*) into v_ungraded_count
  from public.practice_session_answers a join public.questions q on q.id = a.question_id
  where a.session_id = p_session_id and q.authoring_context->>'module' = 'writing'
    and nullif(btrim(a.answer_text), '') is not null;
  v_activity_count := v_answered_count + v_ungraded_count;
  v_wrong_count := greatest(v_answered_count - v_correct_count, 0);
  v_accuracy := case when v_total_count > 0
    then round((v_correct_count::numeric / v_total_count) * 100)
    else 0 end;
  v_answer_accuracy := case when v_answered_count > 0
    then round((v_correct_count::numeric / v_answered_count) * 100)
    else 0 end;
  v_xp_earned := case
    when v_correct_count <= 0 or v_total_count <= 0 then 0
    when v_correct_count = v_total_count then round(v_correct_count * 2.5)
    else round(v_correct_count * 2)
  end;
  v_time_spent := least(
    greatest(coalesce(v_session.time_spent_seconds, 0), 0),
    least(14400, greatest(v_activity_count, 1) * 600)
  );
  v_topic_name := case
    when v_session.topic_id = 'all' then 'All Topics'
    else upper(regexp_replace(v_session.topic_id, '^[^_]+_', ''))
  end;

  insert into public.practice_results (
    session_id, user_id, subject_id, topic_name, total_questions,
    correct_answers, wrong_answers, accuracy, time_spent_seconds, xp_earned,
    completed_at, homework_assignment_id, ungraded_count
  ) values (
    p_session_id, v_uid, v_session.subject_id, v_topic_name, v_total_count,
    v_correct_count, v_wrong_count, v_accuracy, v_time_spent, v_xp_earned,
    v_completed_at, v_session.homework_assignment_id, v_ungraded_count
  ) returning * into v_result_row;

  update public.practice_sessions
  set is_completed = true,
      completed_at = v_completed_at,
      time_spent_seconds = v_time_spent
  where id = p_session_id;

  update public.profiles
  set
    xp = xp + v_xp_earned,
    total_questions_solved = total_questions_solved + v_answered_count,
    overall_accuracy = case
      when (total_questions_solved + v_answered_count) > 0
      then round(
        (overall_accuracy::numeric * total_questions_solved + v_answer_accuracy * v_answered_count)
        / (total_questions_solved + v_answered_count)
      )
      else overall_accuracy
    end,
    total_time_spent_seconds = total_time_spent_seconds + v_time_spent,
    today_questions_solved = case
      when last_active_date = v_today then today_questions_solved + v_activity_count
      else v_activity_count
    end,
    streak_days = case
      when v_activity_count = 0 then streak_days
      when last_active_date = v_today then greatest(streak_days, 1)
      when last_active_date = v_today - 1 then streak_days + 1
      else 1
    end,
    last_active_date = case when v_activity_count > 0 then v_today else last_active_date end
  where id = v_uid
  returning * into v_profile;

  if v_xp_earned > 0 then
    insert into public.xp_events (user_id, amount, source)
    values (v_uid, v_xp_earned, 'practice');
  end if;

  return jsonb_build_object('result', to_jsonb(v_result_row), 'profile', to_jsonb(v_profile));
end;
$function$;

revoke all on function public.finish_practice_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_practice_session(uuid, uuid) to service_role;
