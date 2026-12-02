-- ============================================================================
-- ADD OVERAGE TRACKING TO TIERS
-- ============================================================================

alter table center_subscription_tiers
  add column if not exists students_overage_used integer not null default 0,
  add column if not exists teachers_overage_used integer not null default 0,
  add column if not exists max_students_overage integer not null default 50,
  add column if not exists max_teachers_overage integer not null default 5;

comment on column center_subscription_tiers.students_overage_used is 'How many students added beyond the tier limit';
comment on column center_subscription_tiers.teachers_overage_used is 'How many teachers added beyond the tier limit';
comment on column center_subscription_tiers.max_students_overage is 'Maximum allowed overage for students (fixed at 50)';
comment on column center_subscription_tiers.max_teachers_overage is 'Maximum allowed overage for teachers (fixed at 5)';

-- ============================================================================
-- CREATE OVERAGE NOTIFICATIONS TABLE
-- ============================================================================

create table if not exists tier_overage_events (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references centers(id) on delete cascade,
  event_type text not null check (event_type in ('student_overage', 'teacher_overage')),
  count_added integer not null,
  total_used integer not null,
  max_allowed integer not null,
  message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_tier_overage_center_id on tier_overage_events(center_id);
create index if not exists idx_tier_overage_created_at on tier_overage_events(created_at desc);

comment on table tier_overage_events is 'Track when tier limits are exceeded and overage is used';

alter table tier_overage_events enable row level security;

-- Center admins and superadmin can read their overage events
create policy "overage_events_select_owner" on tier_overage_events
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role in ('center_admin', 'superadmin')
        and (p.center_id = center_id or p.role = 'superadmin')
    )
  );
