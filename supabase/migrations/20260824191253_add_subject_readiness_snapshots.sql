-- Per-student, per-subject readiness is a learning signal, not an exam-score
-- prediction.  It is calculated in Postgres from completed server-scored
-- practice/mock results; clients can never submit a score or write a snapshot.
--
-- Formula (all completed evidence for one student + subject):
--   practice weight = 1.0 question; mock weight = 1.5 questions
--   raw accuracy = weighted correct / weighted questions * 100
--   readiness = round(raw accuracy * min(1, sqrt(weighted questions / 60)))
--
-- The evidence penalty intentionally makes a perfect 5-question attempt less
-- convincing than sustained performance.  `confidence` exposes the sample
-- strength to the product instead of pretending an early score is precise.

create table if not exists public.subject_readiness_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject_id public.subject_id not null,
  readiness_score integer not null check (readiness_score between 0 and 100),
  raw_accuracy numeric(5,2) not null check (raw_accuracy between 0 and 100),
  effective_questions numeric(10,2) not null check (effective_questions >= 0),
  evidence_questions integer not null check (evidence_questions >= 0),
  practice_questions integer not null check (practice_questions >= 0),
  mock_questions integer not null check (mock_questions >= 0),
  confidence text not null check (confidence in ('insufficient', 'building', 'established', 'strong')),
  calculated_at timestamptz not null default now(),
  unique (user_id, subject_id)
);

comment on table public.subject_readiness_snapshots is
  'Current deterministic subject readiness. Derived only from completed server-scored practice and single-subject mock results.';
comment on column public.subject_readiness_snapshots.readiness_score is
  '0-100 learning signal: weighted accuracy × min(1, sqrt(effective_questions / 60)); not an exam prediction.';

create index if not exists subject_readiness_snapshots_user_calculated_idx
  on public.subject_readiness_snapshots (user_id, calculated_at desc);

create table if not exists public.subject_readiness_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject_id public.subject_id not null,
  source_type text not null check (source_type in ('practice_result', 'mock_result')),
  source_id uuid not null,
  readiness_score integer not null check (readiness_score between 0 and 100),
  raw_accuracy numeric(5,2) not null check (raw_accuracy between 0 and 100),
  effective_questions numeric(10,2) not null check (effective_questions >= 0),
  evidence_questions integer not null check (evidence_questions >= 0),
  confidence text not null check (confidence in ('insufficient', 'building', 'established', 'strong')),
  calculated_at timestamptz not null default now(),
  unique (user_id, subject_id, source_type, source_id)
);

comment on table public.subject_readiness_history is
  'Immutable idempotency-keyed readiness timeline written by result-insert triggers.';

create index if not exists subject_readiness_history_user_subject_time_idx
  on public.subject_readiness_history (user_id, subject_id, calculated_at desc);

-- One controlled database configuration row keeps the calculation stable yet
-- adjustable without a code deploy. It deliberately has no browser grants;
-- changing weights is a product-policy/migration operation, not a student
-- setting. Snapshots retain their calculated values for auditability.
create table if not exists public.subject_readiness_config (
  singleton boolean primary key default true check (singleton),
  practice_weight numeric(4,2) not null default 1.00 check (practice_weight > 0 and practice_weight <= 5),
  mock_weight numeric(4,2) not null default 1.50 check (mock_weight > 0 and mock_weight <= 5),
  insufficient_evidence_questions integer not null default 20 check (insufficient_evidence_questions > 0),
  full_confidence_questions integer not null default 60 check (full_confidence_questions >= insufficient_evidence_questions),
  strong_confidence_questions integer not null default 150 check (strong_confidence_questions >= full_confidence_questions),
  updated_at timestamptz not null default now()
);

insert into public.subject_readiness_config (singleton) values (true)
on conflict (singleton) do nothing;

revoke all on table public.subject_readiness_config from public, anon, authenticated;

alter table public.subject_readiness_snapshots enable row level security;
alter table public.subject_readiness_history enable row level security;

-- The server API uses an authenticated per-request Supabase client. Students
-- may only read their own derived summaries/history; no INSERT/UPDATE/DELETE
-- policies are exposed to browser credentials.
create policy "Students read own subject readiness"
  on public.subject_readiness_snapshots for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Students read own subject readiness history"
  on public.subject_readiness_history for select to authenticated
  using ((select auth.uid()) = user_id);

-- Restrict table access explicitly. RLS remains defense-in-depth for projects
-- whose Data API grants are broader than expected.
revoke all on table public.subject_readiness_snapshots from public, anon;
revoke all on table public.subject_readiness_history from public, anon;
revoke all on table public.subject_readiness_snapshots from authenticated;
revoke all on table public.subject_readiness_history from authenticated;
grant select on table public.subject_readiness_snapshots to authenticated;
grant select on table public.subject_readiness_history to authenticated;

create or replace function public.refresh_subject_readiness(
  p_user_id uuid,
  p_subject_id public.subject_id,
  p_source_type text,
  p_source_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_practice_questions integer := 0;
  v_practice_correct integer := 0;
  v_mock_questions integer := 0;
  v_mock_correct integer := 0;
  v_effective_questions numeric(10,2);
  v_weighted_correct numeric(10,2);
  v_evidence_questions integer;
  v_raw_accuracy numeric(5,2);
  v_readiness_score integer;
  v_confidence text;
  v_practice_weight numeric(4,2);
  v_mock_weight numeric(4,2);
  v_insufficient_evidence integer;
  v_full_confidence integer;
  v_strong_confidence integer;
begin
  -- Two result completions for the same subject can arrive concurrently. A
  -- transaction-scoped advisory lock makes the aggregate + upsert serialize,
  -- so an older aggregate can never overwrite a newer completed result.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_subject_id::text, 0));

  select
    practice_weight, mock_weight, insufficient_evidence_questions,
    full_confidence_questions, strong_confidence_questions
  into
    v_practice_weight, v_mock_weight, v_insufficient_evidence,
    v_full_confidence, v_strong_confidence
  from public.subject_readiness_config
  where singleton = true;

  -- Both source tables are server-written and immutable after completion.
  -- A mock with NULL subject_id is deliberately excluded because it cannot be
  -- honestly assigned to a single subject readiness measure.
  select
    coalesce(sum(total_questions), 0)::integer,
    coalesce(sum(correct_answers), 0)::integer
  into v_practice_questions, v_practice_correct
  from public.practice_results
  where user_id = p_user_id and subject_id = p_subject_id;

  -- `max_score` is a points denominator (currently 100), not question count.
  -- Re-read total answered scope from immutable question_ids for correct
  -- weighting; question_ids are generated/validated by the server.
  select
    coalesce(sum(correct_answers + wrong_answers + unanswered), 0)::integer,
    coalesce(sum(correct_answers), 0)::integer
  into v_mock_questions, v_mock_correct
  from public.mock_exam_results
  where user_id = p_user_id and subject_id = p_subject_id;

  v_evidence_questions := v_practice_questions + v_mock_questions;
  v_effective_questions := (v_practice_questions::numeric * v_practice_weight) + (v_mock_questions::numeric * v_mock_weight);
  v_weighted_correct := (v_practice_correct::numeric * v_practice_weight) + (v_mock_correct::numeric * v_mock_weight);
  v_raw_accuracy := case
    when v_effective_questions > 0 then round((v_weighted_correct / v_effective_questions) * 100, 2)
    else 0
  end;
  v_readiness_score := round(v_raw_accuracy * least(1::numeric, sqrt(v_effective_questions / v_full_confidence::numeric)));
  v_confidence := case
    when v_effective_questions < v_insufficient_evidence then 'insufficient'
    when v_effective_questions < v_full_confidence then 'building'
    when v_effective_questions < v_strong_confidence then 'established'
    else 'strong'
  end;

  insert into public.subject_readiness_snapshots (
    user_id, subject_id, readiness_score, raw_accuracy, effective_questions,
    evidence_questions, practice_questions, mock_questions, confidence, calculated_at
  ) values (
    p_user_id, p_subject_id, v_readiness_score, v_raw_accuracy, v_effective_questions,
    v_evidence_questions, v_practice_questions, v_mock_questions, v_confidence, now()
  )
  on conflict (user_id, subject_id) do update set
    readiness_score = excluded.readiness_score,
    raw_accuracy = excluded.raw_accuracy,
    effective_questions = excluded.effective_questions,
    evidence_questions = excluded.evidence_questions,
    practice_questions = excluded.practice_questions,
    mock_questions = excluded.mock_questions,
    confidence = excluded.confidence,
    calculated_at = excluded.calculated_at;

  if p_source_type is not null and p_source_id is not null then
    insert into public.subject_readiness_history (
      user_id, subject_id, source_type, source_id, readiness_score, raw_accuracy,
      effective_questions, evidence_questions, confidence, calculated_at
    ) values (
      p_user_id, p_subject_id, p_source_type, p_source_id, v_readiness_score, v_raw_accuracy,
      v_effective_questions, v_evidence_questions, v_confidence, now()
    ) on conflict (user_id, subject_id, source_type, source_id) do nothing;
  end if;
end;
$$;

revoke all on function public.refresh_subject_readiness(uuid, public.subject_id, text, uuid) from public, anon, authenticated;

create or replace function public.capture_practice_readiness()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.refresh_subject_readiness(new.user_id, new.subject_id, 'practice_result', new.id);
  return new;
end;
$$;

create or replace function public.capture_mock_readiness()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.subject_id is not null then
    perform public.refresh_subject_readiness(new.user_id, new.subject_id, 'mock_result', new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.capture_practice_readiness() from public, anon, authenticated;
revoke all on function public.capture_mock_readiness() from public, anon, authenticated;

drop trigger if exists practice_results_capture_subject_readiness on public.practice_results;
create trigger practice_results_capture_subject_readiness
  after insert on public.practice_results
  for each row execute function public.capture_practice_readiness();

drop trigger if exists mock_results_capture_subject_readiness on public.mock_exam_results;
create trigger mock_results_capture_subject_readiness
  after insert on public.mock_exam_results
  for each row execute function public.capture_mock_readiness();

-- Existing students receive a current summary on rollout. There is no fake
-- historical event for old rows: the history timeline starts from real future
-- completion events, while this snapshot accurately includes all prior work.
do $$
declare
  v_pair record;
begin
  for v_pair in
    select user_id, subject_id from public.practice_results
    union
    select user_id, subject_id from public.mock_exam_results where subject_id is not null
  loop
    perform public.refresh_subject_readiness(v_pair.user_id, v_pair.subject_id, null, null);
  end loop;
end;
$$;
