-- An in-progress attempt belongs to the homework launch that created it.
-- Without this, assignments that reuse a test could resume each other's
-- clock and ignore a group-specific duration.
alter table public.mock_exam_attempts
  add column if not exists homework_assignment_id text
  references public.homework_assignments(id) on delete set null;

drop index if exists public.mock_exam_attempts_active_lookup_idx;
create index mock_exam_attempts_active_lookup_idx
  on public.mock_exam_attempts (user_id, mock_id, homework_assignment_id, expires_at desc)
  where completed_at is null;
