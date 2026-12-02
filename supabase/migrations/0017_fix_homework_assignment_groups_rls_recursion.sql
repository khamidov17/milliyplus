-- ============================================================================
-- 0017_fix_homework_assignment_groups_rls_recursion.sql
-- homework_assignment_groups' policies (0014_homework.sql) referenced
-- homework_assignments, whose own SELECT policy references
-- homework_assignment_groups back — Postgres detects this as infinite
-- recursion ("infinite recursion detected in policy for relation
-- homework_assignment_groups"), caught live via a curl test creating real
-- homework. Break the cycle by having homework_assignment_groups authorize
-- directly off groups/group_students (neither of which reference any
-- homework table), never off homework_assignments. homework_assignments'
-- own policies are unaffected and remain the real authorization boundary
-- for the parent row.
-- ============================================================================

alter policy homework_assignment_groups_select on homework_assignment_groups
  using (
    exists (
      select 1 from groups g
      where g.id = homework_assignment_groups.group_id
        and (g.teacher_id = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and g.center_id = auth_center_id()))
    )
    or exists (
      select 1 from group_students gs
      where gs.group_id = homework_assignment_groups.group_id
        and gs.student_id = auth.uid()
    )
  );

alter policy homework_assignment_groups_insert on homework_assignment_groups
  with check (
    exists (
      select 1 from groups g
      where g.id = homework_assignment_groups.group_id
        and (g.teacher_id = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and g.center_id = auth_center_id()))
    )
  );

alter policy homework_assignment_groups_delete on homework_assignment_groups
  using (
    exists (
      select 1 from groups g
      where g.id = homework_assignment_groups.group_id
        and (g.teacher_id = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and g.center_id = auth_center_id()))
    )
  );
