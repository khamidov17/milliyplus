-- A server-timed mock attempt may produce at most one result. This database
-- invariant closes concurrent submissions with distinct client result UUIDs:
-- one insert wins, every competing insert fails before XP/profile side effects.
alter table public.mock_exam_results
  add column attempt_id uuid null
  references public.mock_exam_attempts(id) on delete set null;

create unique index mock_exam_results_attempt_id_key
  on public.mock_exam_results (attempt_id)
  where attempt_id is not null;

comment on column public.mock_exam_results.attempt_id is
  'Server-owned attempt that produced this result; unique to make submission/reward idempotent.';
