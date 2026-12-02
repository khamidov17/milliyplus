-- ============================================================================
-- 0011_teacher_subject_and_mock_visibility.sql
-- Gives teachers a subject specialty and scopes B2B custom-content sharing
-- to "same subject, same center" instead of the previous all-or-nothing
-- center-wide visibility. Also grants the new center_admin role (0010) the
-- same center-scoped elevated access `superadmin` already had everywhere
-- except center business-profile edits and the two cross-tenant
-- /api/b2b/centers routes (those stay platform-superadmin-only — see
-- lively-twirling-dawn.md plan for the full role-boundary rationale).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- New columns
-- ----------------------------------------------------------------------------
alter table profiles add column teaching_subject subject_id null;
comment on column profiles.teaching_subject is 'Only meaningful for teacher/center_admin rows. Null = not yet opted into the same-subject question/mock sharing pool.';

alter table mock_exam_definitions add column is_public boolean not null default false;
comment on column mock_exam_definitions.is_public is 'Only meaningful for type=b2b_custom. false = visible only to its creator + center_admin; true = also visible to every same-subject teacher in the center.';

-- ----------------------------------------------------------------------------
-- PROFILES — center_admin gets the same center-wide read/update superadmin
-- already had (needed for the teacher roster + promote/demote/revoke flows).
-- ----------------------------------------------------------------------------
alter policy profiles_select on profiles
  using (
    id = auth.uid()
    or (
      auth_user_role() = 'teacher'
      and exists (
        select 1 from group_students gs
        join groups g on g.id = gs.group_id
        where gs.student_id = profiles.id
          and g.teacher_id = auth.uid()
      )
    )
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  );

alter policy profiles_update on profiles
  using (
    id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  )
  with check (
    id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  );

-- ----------------------------------------------------------------------------
-- GROUPS / GROUP_STUDENTS — center_admin sees/manages every group in the
-- center, same as superadmin already did.
-- ----------------------------------------------------------------------------
alter policy groups_select on groups
  using (
    teacher_id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  );

alter policy groups_insert on groups
  with check (
    (auth_user_role() in ('teacher', 'center_admin') and teacher_id = auth.uid() and center_id = auth_center_id())
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

alter policy groups_update on groups
  using (
    teacher_id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  )
  with check (
    teacher_id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  );

alter policy groups_delete on groups
  using (
    teacher_id = auth.uid()
    or (auth_user_role() in ('superadmin', 'center_admin') and center_id = auth_center_id())
  );

alter policy group_students_select on group_students
  using (
    student_id = auth.uid()
    or exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() in ('superadmin', 'center_admin') and g.center_id = auth_center_id())
        )
    )
  );

alter policy group_students_insert on group_students
  with check (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          (auth_user_role() = 'teacher' and g.teacher_id = auth.uid())
          or (auth_user_role() in ('superadmin', 'center_admin') and g.center_id = auth_center_id())
        )
    )
  );

alter policy group_students_update on group_students
  using (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() in ('superadmin', 'center_admin') and g.center_id = auth_center_id())
        )
    )
  )
  with check (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() in ('superadmin', 'center_admin') and g.center_id = auth_center_id())
        )
    )
  );

alter policy group_students_delete on group_students
  using (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() in ('superadmin', 'center_admin') and g.center_id = auth_center_id())
        )
    )
  );

-- ----------------------------------------------------------------------------
-- QUESTIONS — same-subject sharing within a center, center_admin/creator
-- bypass the subject check.
-- ----------------------------------------------------------------------------
alter policy questions_select on questions
  using (
    is_b2b_custom = false
    or (
      center_id = auth_center_id()
      and (
        auth_user_role() in ('superadmin', 'center_admin')
        or created_by = auth.uid()
        or subject_id = (select p.teaching_subject from profiles p where p.id = auth.uid())
      )
    )
  );

alter policy questions_insert on questions
  with check (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
    and created_by = auth.uid()
  );

alter policy questions_update on questions
  using (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  )
  with check (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  );

alter policy questions_delete on questions
  using (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  );

-- ----------------------------------------------------------------------------
-- MOCK_EXAM_DEFINITIONS — same as questions, plus the explicit is_public flag.
-- ----------------------------------------------------------------------------
alter policy mock_exam_definitions_select on mock_exam_definitions
  using (
    type in ('mini', 'full')
    or (
      center_id = auth_center_id()
      and (
        auth_user_role() in ('superadmin', 'center_admin')
        or created_by = auth.uid()
        or (is_public = true and subject_id = (select p.teaching_subject from profiles p where p.id = auth.uid()))
      )
    )
  );

alter policy mock_exam_definitions_insert on mock_exam_definitions
  with check (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
    and created_by = auth.uid()
  );

alter policy mock_exam_definitions_update on mock_exam_definitions
  using (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  )
  with check (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  );

alter policy mock_exam_definitions_delete on mock_exam_definitions
  using (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  );

-- ----------------------------------------------------------------------------
-- PRACTICE_RESULTS / MOCK_EXAM_RESULTS — center_admin gets the same
-- center-wide analytics read superadmin already had.
-- ----------------------------------------------------------------------------
alter policy practice_results_select_superadmin on practice_results
  using (
    auth_user_role() in ('superadmin', 'center_admin')
    and exists (
      select 1 from profiles p
      where p.id = practice_results.user_id
        and p.center_id = auth_center_id()
    )
  );

alter policy mock_exam_results_select_superadmin on mock_exam_results
  using (
    auth_user_role() in ('superadmin', 'center_admin')
    and exists (
      select 1 from profiles p
      where p.id = mock_exam_results.user_id
        and p.center_id = auth_center_id()
    )
  );
