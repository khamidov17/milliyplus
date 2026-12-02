-- Canonical platform analytics contract.
--
-- All learning metrics are derived from completed result/event rows belonging
-- to student profiles. Profile counters are intentionally not used because
-- they can drift and historically omitted mock time. Accuracy is always
-- question-weighted. Calendar buckets use UTC explicitly.

create index if not exists practice_results_user_completed_at_idx
  on public.practice_results (user_id, completed_at desc);

create index if not exists mock_exam_results_user_completed_at_idx
  on public.mock_exam_results (user_id, completed_at desc);

create or replace function public.superadmin_analytics_snapshot()
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $$
  with
  student_profiles as (
    select id, center_id, created_at
    from public.profiles
    where role = 'student'
  ),
  practice as (
    select
      r.user_id,
      p.center_id,
      r.subject_id,
      greatest(coalesce(r.total_questions, 0), 0)::bigint as questions,
      least(
        greatest(coalesce(r.correct_answers, 0), 0),
        greatest(coalesce(r.total_questions, 0), 0)
      )::bigint as correct,
      least(
        greatest(coalesce(r.time_spent_seconds, 0), 0),
        least(14400, greatest(coalesce(r.total_questions, 0), 1) * 300)
      )::bigint as bounded_seconds,
      r.completed_at
    from public.practice_results r
    join student_profiles p on p.id = r.user_id
    where r.completed_at is not null
  ),
  mocks as (
    select
      r.user_id,
      p.center_id,
      r.subject_id,
      greatest(
        coalesce(r.correct_answers, 0) + coalesce(r.wrong_answers, 0) + coalesce(r.unanswered, 0),
        0
      )::bigint as questions,
      greatest(coalesce(r.correct_answers, 0), 0)::bigint as correct,
      least(
        greatest(coalesce(r.time_spent_seconds, 0), 0),
        least(
          14400,
          greatest(
            coalesce(r.correct_answers, 0) + coalesce(r.wrong_answers, 0) + coalesce(r.unanswered, 0),
            1
          ) * 300
        )
      )::bigint as bounded_seconds,
      r.completed_at
    from public.mock_exam_results r
    join student_profiles p on p.id = r.user_id
    where r.completed_at is not null
  ),
  scored_results as (
    select user_id, center_id, subject_id, questions, correct from practice
    union all
    select user_id, center_id, subject_id, questions, least(correct, questions) from mocks
  ),
  active_events as (
    select s.user_id, a.answered_at as occurred_at
    from public.practice_session_answers a
    join public.practice_sessions s on s.id = a.session_id
    join student_profiles p on p.id = s.user_id
    where a.selected_option_id is not null
    union all
    select user_id, completed_at from mocks
  ),
  answer_hours as (
    select extract(hour from a.answered_at at time zone 'UTC')::int as hour, count(*)::bigint as cnt
    from public.practice_session_answers a
    join public.practice_sessions s on s.id = a.session_id
    join student_profiles p on p.id = s.user_id
    where a.selected_option_id is not null
    group by 1
  ),
  day_series as (
    select generate_series(
      (now() at time zone 'UTC')::date - 6,
      (now() at time zone 'UTC')::date,
      interval '1 day'
    )::date as day
  ),
  daily_7d as (
    select
      d.day,
      count(distinct e.user_id)::bigint as active_users
    from day_series d
    left join active_events e
      on (e.occurred_at at time zone 'UTC')::date = d.day
    group by d.day
  ),
  subject_accuracy as (
    select
      subject_id,
      sum(questions)::bigint as attempts,
      case when sum(questions) > 0
        then round((sum(correct)::numeric * 100) / sum(questions), 1)
        else null
      end as avg_accuracy
    from scored_results
    group by subject_id
  ),
  center_activity as (
    select
      p.center_id,
      count(distinct p.id)::bigint as student_count,
      case when sum(s.questions) > 0
        then round((sum(s.correct)::numeric * 100) / sum(s.questions), 1)
        else null
      end as avg_accuracy
    from student_profiles p
    left join scored_results s on s.user_id = p.id
    where p.center_id is not null
    group by p.center_id
  ),
  totals as (
    select
      count(*)::bigint as total_students,
      count(*) filter (
        where exists (
          select 1 from active_events e
          where e.user_id = p.id
            and (e.occurred_at at time zone 'UTC')::date = (now() at time zone 'UTC')::date
        )
      )::bigint as active_today,
      count(*) filter (
        where exists (
          select 1 from active_events e
          where e.user_id = p.id
            and e.occurred_at >= date_trunc('day', now() at time zone 'UTC') - interval '6 days'
        )
      )::bigint as active_this_week,
      count(*) filter (where p.created_at >= now() - interval '7 days')::bigint as new_registrations_7d
    from student_profiles p
  )
  select jsonb_build_object(
    'totalStudents', (select total_students from totals),
    'activeToday', (select active_today from totals),
    'activeThisWeek', (select active_this_week from totals),
    'newRegistrations7d', (select new_registrations_7d from totals),
    'totalQuestionsSolved', coalesce((select sum(questions) from practice), 0),
    'totalMocksCompleted', (select count(*) from mocks),
    'totalTimeSpentSeconds',
      coalesce((select sum(bounded_seconds) from practice), 0)
      + coalesce((select sum(bounded_seconds) from mocks), 0),
    'hourlyActivity', coalesce((
      select jsonb_agg(jsonb_build_object('hour', hour, 'count', cnt) order by hour)
      from answer_hours
    ), '[]'::jsonb),
    'dailyActiveTrend', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'activeUsers', active_users) order by day)
      from daily_7d
    ), '[]'::jsonb),
    'subjectAccuracy', coalesce((
      select jsonb_agg(
        jsonb_build_object('subjectId', subject_id, 'avgAccuracy', avg_accuracy, 'attempts', attempts)
        order by attempts desc, subject_id
      )
      from subject_accuracy
    ), '[]'::jsonb),
    'centerActivity', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'centerId', center_id,
          'studentCount', student_count,
          'avgAccuracy', avg_accuracy
        )
        order by student_count desc, center_id
      )
      from center_activity
    ), '[]'::jsonb),
    'metricDefinitions', jsonb_build_object(
      'timezone', 'UTC',
      'activeWindowDays', 7,
      'accuracy', 'question_weighted_practice_and_mock',
      'studyTime', 'completed_practice_and_mock_bounded_to_5_minutes_per_question_and_4_hours_per_result',
      'hourlyActivity', 'answered_practice_questions'
    )
  );
$$;

revoke all on function public.superadmin_analytics_snapshot() from public, anon, authenticated;
grant execute on function public.superadmin_analytics_snapshot() to service_role;
