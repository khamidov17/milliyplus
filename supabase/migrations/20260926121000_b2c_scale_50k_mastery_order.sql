-- student_topic_mastery: return topics in the order the API used to build its
-- Map in — first appearance in an id-ordered read of the student's answers —
-- so GET /api/topics/stats item order and tie-breaks in the weak-topic sort
-- stay exactly as they were. uuid text under "C" collation sorts like uuid.
create or replace function public.student_topic_mastery(
  p_user_id uuid,
  p_subject_id public.subject_id default null
)
returns table (topic_id text, attempted bigint, correct bigint, time_spent_seconds bigint)
language sql
stable
security invoker
set search_path to 'public', 'pg_temp'
as $function$
  select
    q.topic_id,
    count(*)::bigint,
    (count(*) filter (where a.is_correct))::bigint,
    coalesce(sum(a.time_spent_seconds), 0)::bigint
  from public.practice_session_answers a
  join public.practice_sessions s on s.id = a.session_id
  join public.questions q on q.id = a.question_id
  where s.user_id = p_user_id
    and (p_subject_id is null or q.subject_id = p_subject_id)
  group by q.topic_id
  order by min(a.id::text collate "C");
$function$;

-- topic_engagement_stats reads the service-only rollup; keep it SECURITY
-- INVOKER so anon/authenticated callers of /rest/v1/rpc cannot read through it.
alter function public.topic_engagement_stats() security invoker;
