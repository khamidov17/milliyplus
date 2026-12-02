-- Cache auth.uid() once per statement on the highest-traffic RLS paths.
-- Authorization predicates, policy commands, roles, and permissiveness are
-- intentionally unchanged; only row-wise auth.uid() calls become init plans.

alter policy profiles_select on public.profiles
using (
  (id = (select auth.uid()))
  or (
    auth_user_role() = 'teacher'::text
    and exists (
      select 1
      from public.group_students gs
      join public.groups g on g.id = gs.group_id
      where gs.student_id = profiles.id
        and g.teacher_id = (select auth.uid())
    )
  )
  or (
    auth_user_role() = any (array['superadmin'::text, 'center_admin'::text])
    and center_id = auth_center_id()
  )
);

alter policy profiles_update on public.profiles
using (
  (id = (select auth.uid()))
  or (
    auth_user_role() = any (array['superadmin'::text, 'center_admin'::text])
    and center_id = auth_center_id()
  )
)
with check (
  (id = (select auth.uid()))
  or (
    auth_user_role() = any (array['superadmin'::text, 'center_admin'::text])
    and center_id = auth_center_id()
  )
);

alter policy questions_insert on public.questions
with check (
  auth_user_role() = any (array['teacher'::text, 'center_admin'::text, 'superadmin'::text])
  and is_b2b_custom = true
  and center_id = auth_center_id()
  and created_by = (select auth.uid())
);

alter policy questions_select on public.questions
using (
  is_b2b_custom = false
  or (
    center_id = auth_center_id()
    and (
      auth_user_role() = any (array['superadmin'::text, 'center_admin'::text])
      or created_by = (select auth.uid())
      or subject_id = (
        select p.teaching_subject
        from public.profiles p
        where p.id = (select auth.uid())
      )
    )
  )
);

alter policy practice_sessions_all_own on public.practice_sessions
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

alter policy practice_session_answers_all_own on public.practice_session_answers
using (
  exists (
    select 1
    from public.practice_sessions ps
    where ps.id = practice_session_answers.session_id
      and ps.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.practice_sessions ps
    where ps.id = practice_session_answers.session_id
      and ps.user_id = (select auth.uid())
  )
);

alter policy practice_results_all_own on public.practice_results
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

alter policy practice_results_select_teacher on public.practice_results
using (
  auth_user_role() = 'teacher'::text
  and exists (
    select 1
    from public.group_students gs
    join public.groups g on g.id = gs.group_id
    where gs.student_id = practice_results.user_id
      and g.teacher_id = (select auth.uid())
  )
);
