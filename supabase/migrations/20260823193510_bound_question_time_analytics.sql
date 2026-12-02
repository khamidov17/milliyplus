-- Keep idle/background tabs and malformed legacy durations from dominating
-- teacher timing analytics. Five minutes is a deliberately conservative cap
-- for one question; raw rows are preserved for audit/reconciliation.
create or replace function public.get_group_question_time_stats(p_group_id uuid)
returns table (
  question_id text,
  average_time_seconds integer,
  max_time_seconds integer,
  min_time_seconds integer,
  attempt_count bigint
)
language sql
stable
set search_path = public, pg_temp
as $$
  select
    psa.question_id,
    round(avg(least(greatest(psa.time_spent_seconds, 0), 300)))::integer as average_time_seconds,
    max(least(greatest(psa.time_spent_seconds, 0), 300))::integer as max_time_seconds,
    min(least(greatest(psa.time_spent_seconds, 0), 300))::integer as min_time_seconds,
    count(psa.id) as attempt_count
  from public.practice_session_answers psa
  join public.practice_sessions ps on ps.id = psa.session_id
  join public.group_students gs on gs.student_id = ps.user_id
  where gs.group_id = p_group_id
    and psa.time_spent_seconds is not null
  group by psa.question_id
  order by average_time_seconds desc
  limit 50;
$$;

revoke all on function public.get_group_question_time_stats(uuid) from public, anon, authenticated;
grant execute on function public.get_group_question_time_stats(uuid) to service_role;

comment on function public.get_group_question_time_stats is
  'Question timing for one authorized group. Durations are bounded to 0..300 seconds per answer for analytics; raw events are unchanged.';
