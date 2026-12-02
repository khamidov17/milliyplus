-- Real, 100% aggregate platform analytics for the superadmin dashboard —
-- replaces SuperadminVisualAnalytics.tsx's hardcoded fake numbers
-- (dailyActiveTrend/subjectPassRates literals). Every number here is a
-- COUNT/SUM/AVG — no student names, ids, or individual records ever leave
-- this function, by construction.
create or replace function superadmin_analytics_snapshot()
returns jsonb
language sql
stable
as $$
  with
  totals as (
    select
      count(*) filter (where role = 'student') as total_students,
      count(*) filter (where role = 'student' and last_active_date = current_date) as active_today,
      count(*) filter (where role = 'student' and last_active_date >= current_date - interval '6 days') as active_this_week,
      count(*) filter (where role = 'student' and created_at >= now() - interval '7 days') as new_registrations_7d,
      coalesce(sum(total_questions_solved) filter (where role = 'student'), 0) as total_questions_solved,
      coalesce(sum(total_mocks_completed) filter (where role = 'student'), 0) as total_mocks_completed,
      coalesce(sum(total_time_spent_seconds) filter (where role = 'student'), 0) as total_time_spent_seconds
    from profiles
  ),
  activity_events as (
    select user_id, started_at as ts from practice_sessions
    union all
    select user_id, completed_at as ts from mock_exam_results
  ),
  hourly as (
    select extract(hour from ts)::int as hour, count(*) as cnt
    from activity_events
    group by 1
  ),
  daily_7d as (
    select ts::date as day, count(distinct user_id) as active_users
    from activity_events
    where ts >= current_date - interval '6 days'
    group by 1
  ),
  subject_accuracy as (
    select subject_id, round(avg(accuracy)::numeric, 1) as avg_accuracy, count(*) as attempts
    from practice_results
    group by 1
  ),
  center_activity as (
    select p.center_id, count(*) filter (where p.role = 'student') as student_count,
           coalesce(avg(p.overall_accuracy) filter (where p.role = 'student'), 0) as avg_accuracy
    from profiles p
    where p.center_id is not null
    group by 1
  )
  select jsonb_build_object(
    'totalStudents', (select total_students from totals),
    'activeToday', (select active_today from totals),
    'activeThisWeek', (select active_this_week from totals),
    'newRegistrations7d', (select new_registrations_7d from totals),
    'totalQuestionsSolved', (select total_questions_solved from totals),
    'totalMocksCompleted', (select total_mocks_completed from totals),
    'totalTimeSpentSeconds', (select total_time_spent_seconds from totals),
    'hourlyActivity', coalesce((select jsonb_agg(jsonb_build_object('hour', hour, 'count', cnt) order by hour) from hourly), '[]'::jsonb),
    'dailyActiveTrend', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'activeUsers', active_users) order by day) from daily_7d), '[]'::jsonb),
    'subjectAccuracy', coalesce((select jsonb_agg(jsonb_build_object('subjectId', subject_id, 'avgAccuracy', avg_accuracy, 'attempts', attempts) order by subject_id) from subject_accuracy), '[]'::jsonb),
    'centerActivity', coalesce((select jsonb_agg(jsonb_build_object('centerId', center_id, 'studentCount', student_count, 'avgAccuracy', round(avg_accuracy::numeric, 1))) from center_activity), '[]'::jsonb)
  );
$$;
