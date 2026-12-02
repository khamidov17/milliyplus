-- practice_results.wrong_answers previously meant "not correct", which
-- silently folded skipped/omitted questions into "wrong" — a student who
-- left 5 questions blank saw them counted identically to 5 actively wrong
-- answers, with no way to tell the two apart anywhere in Question Bank or
-- Course Challenge (Mock Exams already had a real `unanswered` field and
-- showed it). Redefines wrong_answers as "answered, but incorrect" so
-- total_questions - correct_answers - wrong_answers is a real omitted
-- count everywhere that reads this row.
create or replace function finish_practice_session(p_session_id uuid)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_uid uuid := auth.uid();
  v_session practice_sessions%rowtype;
  v_correct_count int;
  v_answered_count int;
  v_total_count int;
  v_wrong_count int;
  v_accuracy int;
  v_xp_earned int;
  v_time_spent int;
  v_completed_at timestamptz := now();
  v_topic_name text;
  v_result_row practice_results%rowtype;
  v_profile profiles%rowtype;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_session
  from practice_sessions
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
  from practice_session_answers
  where session_id = p_session_id;

  v_total_count := v_session.total_questions;
  v_wrong_count := v_answered_count - v_correct_count;
  v_accuracy := case when v_total_count > 0 then round((v_correct_count::numeric / v_total_count) * 100) else 0 end;
  v_xp_earned := case
    when v_correct_count <= 0 or v_total_count <= 0 then 0
    when v_correct_count = v_total_count then round(v_correct_count * 2.5)
    else round(v_correct_count * 2)
  end;
  v_time_spent := case when coalesce(v_session.time_spent_seconds, 0) > 0 then v_session.time_spent_seconds else 120 end;
  v_topic_name := case
    when v_session.topic_id = 'all' then 'All Topics'
    else upper(regexp_replace(v_session.topic_id, '^[^_]+_', ''))
  end;

  insert into practice_results (
    session_id, user_id, subject_id, topic_name, total_questions,
    correct_answers, wrong_answers, accuracy, time_spent_seconds, xp_earned,
    completed_at, homework_assignment_id
  ) values (
    p_session_id, v_uid, v_session.subject_id, v_topic_name, v_total_count,
    v_correct_count, v_wrong_count, v_accuracy, v_time_spent, v_xp_earned,
    v_completed_at, v_session.homework_assignment_id
  )
  returning * into v_result_row;

  update practice_sessions
  set is_completed = true, completed_at = v_completed_at
  where id = p_session_id;

  update profiles
  set
    xp = xp + v_xp_earned,
    total_questions_solved = total_questions_solved + v_total_count,
    overall_accuracy = case
      when (total_questions_solved + v_total_count) > 0
      then round((overall_accuracy * total_questions_solved + v_accuracy * v_total_count) / (total_questions_solved + v_total_count))
      else overall_accuracy
    end,
    total_time_spent_seconds = total_time_spent_seconds + v_time_spent,
    today_questions_solved = case
      when last_active_date = v_today then today_questions_solved + v_total_count
      else v_total_count
    end,
    streak_days = case
      when last_active_date = v_today then greatest(streak_days, 1)
      when last_active_date = v_today - 1 then streak_days + 1
      else 1
    end,
    last_active_date = v_today
  where id = v_uid
  returning * into v_profile;

  if v_xp_earned > 0 then
    insert into xp_events (user_id, amount, source) values (v_uid, v_xp_earned, 'practice');
  end if;

  return jsonb_build_object('result', to_jsonb(v_result_row), 'profile', to_jsonb(v_profile));
end;
$$;

-- Backfill: recompute wrong_answers on every already-completed result from
-- the real practice_session_answers rows, so existing history is consistent
-- with the fixed definition too, not just results completed from now on.
update practice_results pr
set wrong_answers = sub.wrong_count
from (
  select session_id, count(*) filter (where not is_correct) as wrong_count
  from practice_session_answers
  group by session_id
) sub
where pr.session_id = sub.session_id
  and pr.wrong_answers <> sub.wrong_count;
