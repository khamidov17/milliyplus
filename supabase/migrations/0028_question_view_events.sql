-- Question view tracking. Insert-only event log, not a live counter column
-- on `questions` — a running counter updated on every view would make every
-- popular question a write hotspot at scale (lock contention on that one
-- row, from every student who opens it). An append-only insert has none of
-- that contention; aggregation (question_view_counts()) runs only when
-- something actually reads the numbers, not on every view.
create table if not exists question_view_events (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references questions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  viewed_at timestamptz not null default now()
);

create index if not exists question_view_events_question_id_idx on question_view_events(question_id);

alter table question_view_events enable row level security;

-- Write-only for the student themselves; no student-facing read path needed
-- (aggregates are read via the RPC below, which runs as the service role).
create policy question_view_events_insert_own on question_view_events
  for insert
  with check (user_id = auth.uid());

-- Real per-question view counts, computed on demand (not maintained live).
create or replace function question_view_counts(p_question_ids text[])
returns table(question_id text, view_count bigint)
language sql
stable
as $$
  select question_id, count(*) as view_count
  from question_view_events
  where question_id = any(p_question_ids)
  group by question_id;
$$;
