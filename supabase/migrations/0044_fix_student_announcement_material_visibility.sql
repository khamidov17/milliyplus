-- 0043 gave students read access to group_announcements and group_materials,
-- but anchored the student branch of each SELECT policy on a subquery over
-- `groups`:
--
--   exists (select 1 from groups g where g.id = ... and (... or exists (
--     select 1 from group_students gs where gs.group_id = g.id
--       and gs.student_id = auth.uid())))
--
-- Policy subqueries are themselves subject to RLS, and `groups_select`
-- (0002_rls.sql) only ever matches for the group's own teacher, its
-- center_admin or a superadmin — a student matches no branch of it and can
-- read zero rows from `groups`. So the outer `exists` was always false for
-- students and the whole student-facing half of the feature returned an
-- empty list: no announcements, no materials, and a 404 from the material
-- download route.
--
-- Fix: check membership directly against group_students (whose own select
-- policy already permits `student_id = auth.uid()`), the same way 0043's
-- working `group_class_sessions_select_student` policy does. The staff
-- branch is unchanged — teachers and center_admins can read `groups`, so it
-- was never affected.
--
-- This does not widen access: the condition expressed is identical to what
-- 0043 intended, it just no longer depends on a table students cannot see.

drop policy if exists "group_announcements_select" on group_announcements;

create policy "group_announcements_select" on group_announcements
  for select
  using (
    -- Enrolled student of the group.
    exists (
      select 1 from group_students gs
      where gs.group_id = group_announcements.group_id and gs.student_id = auth.uid()
    )
    -- Or staff who own the group.
    or exists (
      select 1 from groups g
      where g.id = group_announcements.group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role in ('center_admin', 'superadmin') and p.center_id = g.center_id
          )
        )
    )
  );

drop policy if exists "group_materials_select" on group_materials;

create policy "group_materials_select" on group_materials
  for select
  using (
    exists (
      select 1 from group_students gs
      where gs.group_id = group_materials.group_id and gs.student_id = auth.uid()
    )
    or exists (
      select 1 from groups g
      where g.id = group_materials.group_id
        and (
          g.teacher_id = auth.uid()
          or exists (
            select 1 from profiles p
            where p.id = auth.uid() and p.role in ('center_admin', 'superadmin') and p.center_id = g.center_id
          )
        )
    )
  );
