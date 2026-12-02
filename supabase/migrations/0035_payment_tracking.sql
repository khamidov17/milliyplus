-- ============================================================================
-- PAYMENT / SUBSCRIPTION TRACKING (Feature #3)
-- ============================================================================

create type subscription_status as enum ('active', 'expired', 'cancelled');

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  status subscription_status not null default 'active',
  amount_paid integer, -- stored in smallest currency unit (e.g., cents)
  paid_at timestamptz,
  expires_at timestamptz,
  renewal_type text not null default 'manual', -- 'manual' or 'auto'
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table subscriptions is 'Student subscription/payment records. Tracks when students are active/expired for a group. Teachers manually mark paid and renewals.';

create index idx_subscriptions_group_id on subscriptions(group_id);
create index idx_subscriptions_student_id on subscriptions(student_id);
create index idx_subscriptions_status on subscriptions(status);
create index idx_subscriptions_expires_at on subscriptions(expires_at);
create index idx_subscriptions_group_student on subscriptions(group_id, student_id);

-- ============================================================================
-- RLS POLICIES FOR SUBSCRIPTIONS
-- ============================================================================

-- Teachers can only read/write subscriptions for their own groups' students
create policy "subscriptions_select_teacher" on subscriptions
  for select
  using (
    exists (
      select 1 from groups g
      where g.id = group_id
        and (g.teacher_id = auth.uid() or exists (
          select 1 from profiles p
          where p.id = auth.uid()
            and p.role = 'center_admin'
            and p.center_id = g.center_id
        ))
    )
  );

create policy "subscriptions_insert_teacher" on subscriptions
  for insert
  with check (
    exists (
      select 1 from groups g
      where g.id = group_id
        and (g.teacher_id = auth.uid() or exists (
          select 1 from profiles p
          where p.id = auth.uid()
            and p.role = 'center_admin'
            and p.center_id = g.center_id
        ))
    )
  );

create policy "subscriptions_update_teacher" on subscriptions
  for update
  using (
    exists (
      select 1 from groups g
      where g.id = group_id
        and (g.teacher_id = auth.uid() or exists (
          select 1 from profiles p
          where p.id = auth.uid()
            and p.role = 'center_admin'
            and p.center_id = g.center_id
        ))
    )
  );

alter table subscriptions enable row level security;

-- ============================================================================
-- UPDATED_AT TRIGGER
-- ============================================================================

create trigger trg_subscriptions_updated_at
  before update on subscriptions
  for each row
  execute function set_updated_at();
