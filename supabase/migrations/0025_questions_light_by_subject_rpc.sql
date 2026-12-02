-- Course Challenge's diversity selection only needs id+topic_id for the
-- whole subject (not full rows with text/options/explanation), but even
-- that was going through 3 sequential paginated round-trips for a subject
-- like mathematics (~2168 rows, PostgREST's 1000-row cap) — measured at
-- ~3.7s total for a session start. A single RPC call isn't subject to that
-- per-request cap (same fix pattern as question_counts_by_topic() and
-- topic_engagement_stats()). Legacy stub topics were already deleted from
-- the table entirely (0024_delete_legacy_stub_topics.sql), so no filter
-- needed for those here.
create or replace function questions_light_by_subject(p_subject_id subject_id, p_center_id uuid default null)
returns table(id text, topic_id text)
language sql
stable
as $$
  select q.id, q.topic_id
  from questions q
  where q.subject_id = p_subject_id
    and (
      (p_center_id is null and q.is_b2b_custom = false)
      or (p_center_id is not null and (q.is_b2b_custom = false or q.center_id = p_center_id))
    );
$$;
