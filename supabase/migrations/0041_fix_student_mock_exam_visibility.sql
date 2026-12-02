-- Bug found via a full B2B simulation (real center/teacher/groups/students,
-- real practice + mock attempts driven through the actual API): a student
-- could never actually attempt a b2b_custom mock exam assigned to their
-- group. GET /api/mock-exams and GET /api/homework both show it fine
-- (service-role client, bypasses RLS), but POST /api/mock-results 404s with
-- mock_not_found — the route's existence check uses the RLS-scoped client
-- (src/server/routes/student.ts), and mock_exam_definitions_select
-- (0011_teacher_subject_and_mock_visibility.sql) never granted a plain
-- student read access to a b2b_custom row: its only non-admin branches are
-- created_by = auth.uid() (the teacher who made it) and
-- is_public + teaching_subject (a teacher-only field, always null for
-- students). This fully blocked "assign a mock exam as homework" for every
-- B2B student on the platform.
--
-- Fixes it by adding the two real ways a mock actually reaches a student:
-- directly assigned to their group (assigned_group_id), or assigned via a
-- homework_assignments row linked to their group through
-- homework_assignment_groups.
alter policy mock_exam_definitions_select on mock_exam_definitions
  using (
    type in ('mini', 'full')
    or (
      center_id = auth_center_id()
      and (
        auth_user_role() in ('superadmin', 'center_admin')
        or created_by = auth.uid()
        or (is_public = true and subject_id = (select p.teaching_subject from profiles p where p.id = auth.uid()))
        or (
          assigned_group_id is not null
          and exists (
            select 1 from group_students gs
            where gs.group_id = mock_exam_definitions.assigned_group_id and gs.student_id = auth.uid()
          )
        )
        or exists (
          select 1
          from homework_assignments ha
          join homework_assignment_groups hag on hag.assignment_id = ha.id
          join group_students gs on gs.group_id = hag.group_id
          where ha.mock_exam_id = mock_exam_definitions.id and gs.student_id = auth.uid()
        )
      )
    )
  );
