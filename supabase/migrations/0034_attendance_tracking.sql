-- ============================================================================
-- ATTENDANCE TRACKING (Feature #2)
-- ============================================================================

-- Class sessions scheduled by teachers
create table group_class_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  held_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table group_class_sessions is 'Class sessions scheduled for a group. scheduled_at is the planned time, held_at marks when it actually occurred, cancelled_at marks cancellations.';

create index idx_group_class_sessions_group_id on group_class_sessions(group_id);
create index idx_group_class_sessions_teacher_id on group_class_sessions(teacher_id);
create index idx_group_class_sessions_scheduled_at on group_class_sessions(scheduled_at);

-- Per-student attendance for a session
create table group_class_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references group_class_sessions(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  attended boolean not null default false,
  marked_by uuid not null references profiles(id) on delete restrict,
  marked_at timestamptz not null default now(),
  unique (session_id, student_id)
);

comment on table group_class_attendance is 'Student attendance record for a specific class session. attended boolean marks present/absent.';

create index idx_group_class_attendance_session_id on group_class_attendance(session_id);
create index idx_group_class_attendance_student_id on group_class_attendance(student_id);
create index idx_group_class_attendance_marked_by on group_class_attendance(marked_by);

-- ============================================================================
-- RLS POLICIES FOR ATTENDANCE TRACKING
-- ============================================================================

-- group_class_sessions: teachers can only read/write their own groups' sessions
create policy "group_class_sessions_select_teacher" on group_class_sessions
  for select
  using (
    auth.uid() = teacher_id
    or exists (
      select 1 from groups g
      where g.id = group_class_sessions.group_id
        and g.center_id = auth_center_id()
    )
  );

create policy "group_class_sessions_insert_teacher" on group_class_sessions
  for insert
  with check (
    auth.uid() = teacher_id
    and exists (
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

create policy "group_class_sessions_update_teacher" on group_class_sessions
  for update
  using (
    auth.uid() = teacher_id
    or exists (
      select 1 from groups g
      where g.id = group_class_sessions.group_id
        and g.center_id = auth_center_id()
    )
  );

-- CRITICAL: Enable RLS on group_class_sessions to enforce center_id scoping
alter table group_class_sessions enable row level security;

-- group_class_attendance: teachers can mark attendance for their groups
create policy "group_class_attendance_select_teacher" on group_class_attendance
  for select
  using (
    exists (
      select 1 from group_class_sessions gcs
      where gcs.id = session_id
        and (gcs.teacher_id = auth.uid() or exists (
          select 1 from groups g where g.id = gcs.group_id
            and g.center_id = auth_center_id()
        ))
    )
  );

create policy "group_class_attendance_insert_update_teacher" on group_class_attendance
  for insert
  with check (
    exists (
      select 1 from group_class_sessions gcs
      where gcs.id = session_id
        and (gcs.teacher_id = auth.uid() or exists (
          select 1 from groups g where g.id = gcs.group_id
            and g.center_id = auth_center_id()
        ))
    )
  );

alter table group_class_attendance enable row level security;

-- Support updates to attendance records
create policy "group_class_attendance_update_teacher" on group_class_attendance
  for update
  using (
    exists (
      select 1 from group_class_sessions gcs
      where gcs.id = session_id
        and (gcs.teacher_id = auth.uid() or exists (
          select 1 from groups g where g.id = gcs.group_id
            and g.center_id = auth_center_id()
        ))
    )
  );

-- ============================================================================
-- UPDATED_AT TRIGGERS
-- ============================================================================

create trigger trg_group_class_sessions_updated_at
  before update on group_class_sessions
  for each row
  execute function set_updated_at();
