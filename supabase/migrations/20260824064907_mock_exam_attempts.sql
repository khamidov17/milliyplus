-- A server-owned clock for in-progress mock exams. Browser sessionStorage is
-- still used for instant answer recovery, but it is never the authority for
-- how long a student may work on a paper.
create table if not exists public.mock_exam_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mock_id text not null references public.mock_exam_definitions(id) on delete cascade,
  question_ids text[] not null check (cardinality(question_ids) between 1 and 100),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  result_id uuid unique references public.mock_exam_results(id) on delete set null,
  constraint mock_exam_attempts_expiry_after_start check (expires_at > started_at)
);

create index if not exists mock_exam_attempts_active_lookup_idx
  on public.mock_exam_attempts (user_id, mock_id, expires_at desc)
  where completed_at is null;

alter table public.mock_exam_attempts enable row level security;

-- Attempts are only accessed by the authenticated server. Keeping this table
-- off the Data API prevents a browser client from changing an expiry or
-- substituting a question set.
revoke all on table public.mock_exam_attempts from public, anon, authenticated;
grant all on table public.mock_exam_attempts to service_role;
