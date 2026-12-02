-- Google-Classroom-style group features: teacher announcements and shared
-- materials, plus the student-side read access that was missing from the
-- attendance/schedule/payment tables built in 0034 and 0035.
--
-- TENANT ISOLATION is the whole point of the policies below. Every rule is
-- anchored to `groups` — either the caller teaches that group, is a
-- center_admin of the center that owns it, or is an enrolled student in it.
-- Nothing is scoped by center_id alone, because a center_admin of center A
-- must never read center B's rows even if a group id leaks.

-- ============================================================================
-- ANNOUNCEMENTS — teacher posts one message to a whole group
-- ============================================================================
create table if not exists group_announcements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  author_id uuid not null references profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

comment on table group_announcements is 'Teacher-authored notice posted to one group. Replaces the ad-hoc Telegram group chat most centers use today.';

create index if not exists idx_group_announcements_group_id on group_announcements(group_id, created_at desc);

alter table group_announcements enable row level security;

-- Staff who own the group, or a student enrolled in it.
create policy "group_announcements_select" on group_announcements
  for select
  using (
    exists (
      select 1 from groups g
      where g.id = group_announcements.group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role in ('center_admin', 'superadmin') and p.center_id = g.center_id
          )
          or exists (
            select 1 from group_students gs
            where gs.group_id = g.id and gs.student_id = auth.uid()
          )
        )
    )
  );

-- Only the group's own teacher or their center_admin may post, and only as
-- themselves (author_id = auth.uid() stops one teacher posting as another).
create policy "group_announcements_insert" on group_announcements
  for insert
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from groups g
      where g.id = group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role = 'center_admin' and p.center_id = g.center_id
          )
        )
    )
  );

create policy "group_announcements_delete" on group_announcements
  for delete
  using (
    author_id = auth.uid()
    or exists (
      select 1 from groups g
      join profiles p on p.id = auth.uid()
      where g.id = group_announcements.group_id
        and p.role = 'center_admin' and p.center_id = g.center_id
    )
  );

-- ============================================================================
-- MATERIALS — teacher shares a file (notes, PDF, photo) with a group
-- ============================================================================
create table if not exists group_materials (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  uploaded_by uuid not null references profiles(id) on delete cascade,
  title text not null,
  file_url text not null,
  file_type text,
  created_at timestamptz not null default now()
);

comment on table group_materials is 'Files a teacher shares with a group (lesson notes, PDFs, photos). file_url is a signed Supabase Storage URL, same pattern as homework source files.';

create index if not exists idx_group_materials_group_id on group_materials(group_id, created_at desc);

alter table group_materials enable row level security;

create policy "group_materials_select" on group_materials
  for select
  using (
    exists (
      select 1 from groups g
      where g.id = group_materials.group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role in ('center_admin', 'superadmin') and p.center_id = g.center_id
          )
          or exists (
            select 1 from group_students gs
            where gs.group_id = g.id and gs.student_id = auth.uid()
          )
        )
    )
  );

create policy "group_materials_insert" on group_materials
  for insert
  with check (
    uploaded_by = auth.uid()
    and exists (
      select 1 from groups g
      where g.id = group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role = 'center_admin' and p.center_id = g.center_id
          )
        )
    )
  );

create policy "group_materials_delete" on group_materials
  for delete
  using (
    uploaded_by = auth.uid()
    or exists (
      select 1 from groups g
      join profiles p on p.id = auth.uid()
      where g.id = group_materials.group_id
        and p.role = 'center_admin' and p.center_id = g.center_id
    )
  );

-- ============================================================================
-- STUDENT READ ACCESS for the 0034/0035 tables
--
-- Those shipped with teacher-only policies, so a student could not see their
-- own class schedule, their own attendance record, or their own payment
-- status — all three of which are student-facing features. Each policy below
-- is strictly self-scoped: a student sees their OWN row and nothing else,
-- never a classmate's attendance or payment.
-- ============================================================================

-- Schedule: any enrolled student of the group can see when class is.
create policy "group_class_sessions_select_student" on group_class_sessions
  for select
  using (
    exists (
      select 1 from group_students gs
      where gs.group_id = group_class_sessions.group_id and gs.student_id = auth.uid()
    )
  );

-- Attendance: own rows only.
create policy "group_class_attendance_select_student" on group_class_attendance
  for select
  using (student_id = auth.uid());

-- Payment: own rows only.
create policy "subscriptions_select_student" on subscriptions
  for select
  using (student_id = auth.uid());
