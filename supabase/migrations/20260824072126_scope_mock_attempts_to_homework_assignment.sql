-- Reconstructed 2026-09-26 from the remote migration history. Production
-- recorded scope_mock_attempts_to_homework_assignment twice (20260824072117
-- and 20260824072126, identical SQL). The first is the history row for
-- 20260824065511_scope_mock_attempts_to_homework_assignment.sql; this file
-- is the second, kept so every remote version exists locally. Its SQL is
-- idempotent, so it is a no-op after 20260824065511.
alter table public.mock_exam_attempts
  add column if not exists homework_assignment_id text
  references public.homework_assignments(id) on delete set null;

drop index if exists public.mock_exam_attempts_active_lookup_idx;
create index mock_exam_attempts_active_lookup_idx
  on public.mock_exam_attempts (user_id, mock_id, homework_assignment_id, expires_at desc)
  where completed_at is null;
