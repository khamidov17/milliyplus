-- ============================================================================
-- QUESTION TIME ANALYTICS FOR TEACHERS
-- ============================================================================
-- Average time spent per question across one group's students, so a teacher
-- can spot which questions eat the most time (usually = confusing, or
-- genuinely hard) and adjust their teaching.
--
-- TYPES: practice_session_answers.question_id is TEXT — it FKs to questions.id,
-- which is a text slug like 'mathematics_md_5_165', not a uuid. An earlier
-- revision declared it uuid in RETURNS TABLE; Postgres does not catch that at
-- CREATE time, it rejects every CALL at runtime with "structure of query does
-- not match function result type". Kept as text.
--
-- FORMATTING is intentionally not returned. The previous revision built an
-- "Xm Ys" string with round(avg/60), which rounds the minute component instead
-- of truncating it — 90s rendered as "2m 30s". The route formats from
-- average_time_seconds instead.
create or replace function get_group_question_time_stats(p_group_id uuid)
returns table (
  question_id text,
  average_time_seconds integer,
  max_time_seconds integer,
  min_time_seconds integer,
  attempt_count bigint
)
language sql
stable
as $$
  select
    psa.question_id,
    round(avg(psa.time_spent_seconds))::integer as average_time_seconds,
    max(psa.time_spent_seconds)::integer as max_time_seconds,
    min(psa.time_spent_seconds)::integer as min_time_seconds,
    count(psa.id) as attempt_count
  from practice_session_answers psa
  join practice_sessions ps on ps.id = psa.session_id
  join group_students gs on gs.student_id = ps.user_id
  where gs.group_id = p_group_id
  group by psa.question_id
  order by average_time_seconds desc
  limit 50;
$$;

comment on function get_group_question_time_stats is
  'Average/min/max time per question across ONE group, for teacher analytics. Scoped to p_group_id via group_students. Callers run this with the service-role client, so the ROUTE must verify the caller owns p_group_id — this function performs no tenant check of its own.';
