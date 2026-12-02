-- Per-topic view counts, built on the existing per-question event log
-- (question_view_events, migration 0028) rather than a new counter/table —
-- a topic's view count is just "how many view events exist across all
-- questions in that topic," computed on demand exactly like
-- question_view_counts() already does per-question. Not exposed to the
-- student-facing UI yet (per product decision: only show this once a
-- topic crosses 500+ views) — this migration just makes the number
-- calculable; the display threshold is a frontend/route decision for later.
create or replace function topic_view_counts(p_topic_ids text[] default null)
returns table(topic_id text, view_count bigint)
language sql
stable
as $$
  select q.topic_id, count(*) as view_count
  from question_view_events e
  join questions q on q.id = e.question_id
  where p_topic_ids is null or q.topic_id = any(p_topic_ids)
  group by q.topic_id;
$$;
