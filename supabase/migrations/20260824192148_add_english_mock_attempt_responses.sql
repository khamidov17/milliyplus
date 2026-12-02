-- Durable writing work for an English mock. This is intentionally separate
-- from mock_exam_results.user_answers: writing is not automatically scored
-- and must never be folded into an apparent official CEFR grade.
create table if not exists public.english_mock_attempt_responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.mock_exam_attempts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null references public.questions(id) on delete restrict,
  response_text text not null default '' check (char_length(response_text) <= 20000),
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finalized_at timestamptz,
  unique (attempt_id, question_id),
  check ((status = 'draft' and finalized_at is null) or (status = 'finalized' and finalized_at is not null))
);

comment on table public.english_mock_attempt_responses is
  'Server-owned writing drafts/final submissions for authenticated English mock attempts. Not automatically scored or publicly exposed.';

create index if not exists english_mock_attempt_responses_attempt_user_idx
  on public.english_mock_attempt_responses (attempt_id, user_id);

alter table public.english_mock_attempt_responses enable row level security;
revoke all on table public.english_mock_attempt_responses from public, anon, authenticated;
grant all on table public.english_mock_attempt_responses to service_role;
