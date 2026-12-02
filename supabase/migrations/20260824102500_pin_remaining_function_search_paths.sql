-- Pin the lookup path for every remaining public helper flagged by the
-- database security advisor. This prevents caller-controlled object shadowing.

alter function public.initialize_center_tier()
  set search_path = public, pg_temp;
alter function public.question_counts_by_topic()
  set search_path = public, pg_temp;
alter function public.question_view_counts(text[])
  set search_path = public, pg_temp;
alter function public.questions_light_by_subject(public.subject_id, uuid)
  set search_path = public, pg_temp;
alter function public.random_questions_by_subject(public.subject_id, integer)
  set search_path = public, pg_temp;
alter function public.topic_engagement_stats()
  set search_path = public, pg_temp;
alter function public.topic_view_counts(text[])
  set search_path = public, pg_temp;
