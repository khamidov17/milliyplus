-- Count only answered questions as solved and never invent study time for a
-- zero-duration practice session. Session result totals still retain the full
-- assigned question count so omitted questions remain visible in review.

create or replace function public.finish_practice_session(p_session_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.practice_sessions%rowtype;
  v_correct_count int;
  v_answered_count int;
  v_total_count int;
  v_wrong_count int;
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
    raise exception 'already_completed' using errcode = '23505';
  end if;

  select count(*), count(*) filter (where is_correct)
    into v_answered_count, v_correct_count
  from public.practice_session_answers
  where session_id = p_session_id
    and selected_option_id is not null;

  v_total_count := greatest(v_session.total_questions, 0);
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
    least(14400, greatest(v_answered_count, 1) * 600)
  );
  v_topic_name := case
    when v_session.topic_id = 'all' then 'All Topics'
    else upper(regexp_replace(v_session.topic_id, '^[^_]+_', ''))
  end;

  insert into public.practice_results (
    session_id, user_id, subject_id, topic_name, total_questions,
    correct_answers, wrong_answers, accuracy, time_spent_seconds, xp_earned,
    completed_at, homework_assignment_id
  ) values (
    p_session_id, v_uid, v_session.subject_id, v_topic_name, v_total_count,
    v_correct_count, v_wrong_count, v_accuracy, v_time_spent, v_xp_earned,
    v_completed_at, v_session.homework_assignment_id
  ) returning * into v_result_row;

  update public.practice_sessions
  set is_completed = true, completed_at = v_completed_at,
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
      when last_active_date = v_today then today_questions_solved + v_answered_count
      else v_answered_count
    end,
    streak_days = case
      when v_answered_count = 0 then streak_days
      when last_active_date = v_today then greatest(streak_days, 1)
      when last_active_date = v_today - 1 then streak_days + 1
      else 1
    end,
    last_active_date = case when v_answered_count > 0 then v_today else last_active_date end
  where id = v_uid
  returning * into v_profile;

  if v_xp_earned > 0 then
    insert into public.xp_events (user_id, amount, source)
    values (v_uid, v_xp_earned, 'practice');
  end if;

  return jsonb_build_object('result', to_jsonb(v_result_row), 'profile', to_jsonb(v_profile));
end;
$$;

revoke all on function public.finish_practice_session(uuid) from public, anon;
grant execute on function public.finish_practice_session(uuid) to authenticated;
