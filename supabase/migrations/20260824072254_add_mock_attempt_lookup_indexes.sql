-- Server-side attempt lookups resume a student's active test by assignment
-- and fetch the reusable mock definition independently. These indexes keep
-- those lookups bounded as concurrent attempt volume grows.
create index if not exists mock_exam_attempts_homework_assignment_id_idx
  on public.mock_exam_attempts (homework_assignment_id)
  where homework_assignment_id is not null;

create index if not exists mock_exam_attempts_mock_id_idx
  on public.mock_exam_attempts (mock_id);
