-- ============================================================================
-- 0007_xp_events.sql
-- profiles.xp is a running cumulative total with no time dimension, so
-- "daily/weekly/monthly leaderboard" was previously uncomputable — this log
-- table is the real signal those views aggregate over. Global leaderboard
-- still reads profiles.xp directly (cheap, already authoritative); daily/
-- weekly/monthly sum this table over a date window instead.
-- ============================================================================
create table xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  amount integer not null,
  source text not null, -- 'practice' | 'mock'
  created_at timestamptz not null default now()
);

comment on table xp_events is 'Append-only XP award log — one row per practice-session/mock-exam finish. Source of truth for time-windowed (daily/weekly/monthly) leaderboards; profiles.xp remains the source of truth for the all-time/global total.';

create index idx_xp_events_user_id on xp_events(user_id);
create index idx_xp_events_created_at on xp_events(created_at desc);
create index idx_xp_events_user_created on xp_events(user_id, created_at desc);

alter table xp_events enable row level security;

-- Self-insert only (the finish handlers write via the user's own scoped
-- client, same pattern as practice_results/mock_exam_results) and self-select
-- (no real product need yet, but harmless and consistent with every other
-- per-user table — nothing sensitive is exposed beyond "I earned N XP at
-- time T"). No update/delete policy: this log is append-only by design.
create policy xp_events_select_own on xp_events
  for select to authenticated
  using (user_id = auth.uid());

create policy xp_events_insert_own on xp_events
  for insert to authenticated
  with check (user_id = auth.uid());
