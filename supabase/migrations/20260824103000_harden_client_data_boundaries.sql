-- Harden the browser-facing Data API boundary after the earlier RLS fixes.
-- The application serves these
-- workflows through authenticated Express routes; service_role remains the
-- only writer for security-sensitive state after route validation/grading.

-- --------------------------------------------------------------------------
-- Profiles: an own-row UPDATE policy cannot protect individual privileged
-- columns (role, center_id, XP/counters). Remove direct client writes.
-- --------------------------------------------------------------------------
revoke insert, update, delete on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

-- --------------------------------------------------------------------------
-- Questions: table rows contain answer keys in correct_option_id,
-- explanation, sub_parts and authoring_context. Browser clients may read only
-- the non-answer columns; full reads and all authoring writes go via Express.
-- --------------------------------------------------------------------------
revoke all privileges on table public.questions from public, anon, authenticated;
grant select (
  id,
  subject_id,
  topic_id,
  subtopic,
  difficulty,
  question_text,
  question_uz_text,
  image_url,
  svg_diagram_type,
  options,
  formula_hint,
  is_open_question,
  open_answer_type,
  is_b2b_custom,
  created_by,
  center_id,
  created_at,
  updated_at
) on table public.questions to anon, authenticated;
grant select, insert, update, delete on table public.questions to service_role;

-- Both RPCs bypass column-level SELECT grants because their functions execute
-- as their owner by default. They are server implementation details.
revoke all on function public.random_questions_by_subject(public.subject_id, integer)
  from public, anon, authenticated;
grant execute on function public.random_questions_by_subject(public.subject_id, integer)
  to service_role;

revoke all on function public.questions_light_by_subject(public.subject_id, uuid)
  from public, anon, authenticated;
grant execute on function public.questions_light_by_subject(public.subject_id, uuid)
  to service_role;

-- --------------------------------------------------------------------------
-- Practice and mock grading: ownership-only RLS allowed callers to choose
-- question_ids, is_correct, result summaries and XP events. Keep own/cohort
-- reads, but accept mutations only from the validated Express handlers.
-- --------------------------------------------------------------------------
revoke insert, update, delete on table public.practice_sessions from public, anon, authenticated;
revoke insert, update, delete on table public.practice_session_answers from public, anon, authenticated;
revoke insert, update, delete on table public.practice_results from public, anon, authenticated;
revoke insert, update, delete on table public.mock_exam_results from public, anon, authenticated;
revoke insert, update, delete on table public.xp_events from public, anon, authenticated;

grant select on table public.practice_sessions to authenticated;
grant select on table public.practice_session_answers to authenticated;
grant select on table public.practice_results to authenticated;
grant select on table public.mock_exam_results to authenticated;
grant select on table public.xp_events to authenticated;

grant select, insert, update, delete on table public.practice_sessions to service_role;
grant select, insert, update, delete on table public.practice_session_answers to service_role;
grant select, insert, update, delete on table public.practice_results to service_role;
grant select, insert, update, delete on table public.mock_exam_results to service_role;
grant select, insert, update, delete on table public.xp_events to service_role;

-- Completion is now a service-only operation with the authenticated user id
-- supplied by the Express route after requireAuth. The function still locks
-- both the session and profile and derives every score/XP value from the
-- server-graded answer rows.
revoke all on function public.finish_practice_session(uuid) from public, anon, authenticated;
drop function public.finish_practice_session(uuid);

create function public.finish_practice_session(p_session_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := p_user_id;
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

revoke all on function public.finish_practice_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.finish_practice_session(uuid, uuid)
  to service_role;

-- --------------------------------------------------------------------------
-- Classroom mutations: center membership alone is not staff authorization.
-- Use the caller's database profile role and bind attendance students to the
-- session's group on both INSERT and UPDATE.
-- --------------------------------------------------------------------------
drop policy if exists "group_class_sessions_insert_teacher" on public.group_class_sessions;
create policy "group_class_sessions_insert_teacher"
on public.group_class_sessions
for insert
to authenticated
with check (
  exists (
    select 1
    from public.groups as g
    join public.profiles as caller on caller.id = (select auth.uid())
    join public.profiles as assigned_teacher on assigned_teacher.id = group_class_sessions.teacher_id
    where g.id = group_class_sessions.group_id
      and (
        (
          caller.role = 'teacher'
          and g.teacher_id = caller.id
          and group_class_sessions.teacher_id = caller.id
        )
        or (
          caller.role = 'center_admin'
          and caller.center_id = g.center_id
          and assigned_teacher.center_id = g.center_id
          and assigned_teacher.role in ('teacher', 'center_admin')
        )
      )
  )
);

drop policy if exists "group_class_sessions_update_teacher" on public.group_class_sessions;
create policy "group_class_sessions_update_teacher"
on public.group_class_sessions
for update
to authenticated
using (
  exists (
    select 1
    from public.groups as g
    join public.profiles as caller on caller.id = (select auth.uid())
    where g.id = group_class_sessions.group_id
      and (
        (caller.role = 'teacher' and g.teacher_id = caller.id)
        or (caller.role = 'center_admin' and caller.center_id = g.center_id)
      )
  )
)
with check (
  exists (
    select 1
    from public.groups as g
    join public.profiles as caller on caller.id = (select auth.uid())
    join public.profiles as assigned_teacher on assigned_teacher.id = group_class_sessions.teacher_id
    where g.id = group_class_sessions.group_id
      and assigned_teacher.center_id = g.center_id
      and assigned_teacher.role in ('teacher', 'center_admin')
      and (
        (
          caller.role = 'teacher'
          and g.teacher_id = caller.id
          and group_class_sessions.teacher_id = caller.id
        )
        or (caller.role = 'center_admin' and caller.center_id = g.center_id)
      )
  )
);

drop policy if exists "group_class_attendance_insert_update_teacher" on public.group_class_attendance;
create policy "group_class_attendance_insert_update_teacher"
on public.group_class_attendance
for insert
to authenticated
with check (
  group_class_attendance.marked_by = (select auth.uid())
  and exists (
    select 1
    from public.group_class_sessions as session
    join public.groups as g on g.id = session.group_id
    join public.profiles as caller on caller.id = (select auth.uid())
    join public.group_students as member
      on member.group_id = g.id
     and member.student_id = group_class_attendance.student_id
    where session.id = group_class_attendance.session_id
      and session.cancelled_at is null
      and (
        (caller.role = 'teacher' and g.teacher_id = caller.id)
        or (caller.role = 'center_admin' and caller.center_id = g.center_id)
      )
  )
);

drop policy if exists "group_class_attendance_update_teacher" on public.group_class_attendance;
create policy "group_class_attendance_update_teacher"
on public.group_class_attendance
for update
to authenticated
using (
  exists (
    select 1
    from public.group_class_sessions as session
    join public.groups as g on g.id = session.group_id
    join public.profiles as caller on caller.id = (select auth.uid())
    where session.id = group_class_attendance.session_id
      and (
        (caller.role = 'teacher' and g.teacher_id = caller.id)
        or (caller.role = 'center_admin' and caller.center_id = g.center_id)
      )
  )
)
with check (
  group_class_attendance.marked_by = (select auth.uid())
  and exists (
    select 1
    from public.group_class_sessions as session
    join public.groups as g on g.id = session.group_id
    join public.profiles as caller on caller.id = (select auth.uid())
    join public.group_students as member
      on member.group_id = g.id
     and member.student_id = group_class_attendance.student_id
    where session.id = group_class_attendance.session_id
      and session.cancelled_at is null
      and (
        (caller.role = 'teacher' and g.teacher_id = caller.id)
        or (caller.role = 'center_admin' and caller.center_id = g.center_id)
      )
  )
);
