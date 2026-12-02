-- Mock exams pick their question set client-side by filtering the shared
-- `allQuestions` cache (capped at 1000 rows, loaded with no explicit
-- ORDER BY — see loadQuestions in AppContext.tsx). With 37k+ questions
-- across many subjects, that cap can easily miss a given subject entirely
-- depending on what Postgres happens to return first for an unordered
-- query, making subject-specific mocks (like a 15-question Mathematics
-- mock) silently end up with zero or too few real questions. This RPC
-- picks a genuine random sample straight from the DB for the requested
-- subject, independent of whatever's in the client cache.
create or replace function random_questions_by_subject(p_subject_id subject_id default null, p_count int default 20)
returns setof questions
language sql
stable
as $$
  select *
  from questions
  where is_b2b_custom = false
    and (p_subject_id is null or subject_id = p_subject_id)
  order by random()
  limit greatest(1, least(p_count, 100));
$$;
