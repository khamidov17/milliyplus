-- Platform-wide (all students, aggregated) engagement per topic — powers
-- the topic card's "rating" (avg accuracy, scaled to a 5-star number) and
-- "attempts" (real total answers ever given for that topic) numbers. Both
-- are pure aggregates, same privacy shape as superadmin_analytics_snapshot.
create or replace function topic_engagement_stats()
returns table(topic_id text, attempts bigint, avg_accuracy numeric)
language sql
stable
as $$
  select
    q.topic_id,
    count(*) as attempts,
    round(100.0 * count(*) filter (where a.is_correct) / count(*), 1) as avg_accuracy
  from practice_session_answers a
  join questions q on q.id = a.question_id
  group by q.topic_id;
$$;
