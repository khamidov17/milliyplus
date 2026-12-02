-- GET /api/subjects was fetching all ~37k questions.topic_id rows to the
-- server just to count them in JS (38 paginated round-trips after the
-- 1000-row PostgREST cap fix), taking 18+ seconds. A GROUP BY aggregate run
-- inside Postgres returns one row per topic (~755 rows) instead — the real
-- fix, not just paginating the same expensive fetch.
create or replace function question_counts_by_topic()
returns table(topic_id text, cnt bigint)
language sql
stable
as $$
  select topic_id, count(*) as cnt
  from questions
  where is_b2b_custom = false
  group by topic_id;
$$;
