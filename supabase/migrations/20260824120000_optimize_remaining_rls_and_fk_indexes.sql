-- Consolidate equivalent permissive policies so Postgres evaluates one OR
-- expression per role/action, then cache auth helper calls as init plans.
-- Every replacement below preserves or narrows the existing row predicate;
-- no browser-facing table grant is added.

-- Audit log readers: own events, own-center admins, or platform admins.
drop policy if exists "audit_logs_select_own" on public.audit_logs;
drop policy if exists "audit_logs_select_center_admin" on public.audit_logs;
drop policy if exists "audit_logs_select_superadmin" on public.audit_logs;
create policy "audit_logs_select_authorized"
on public.audit_logs for select to authenticated
using (
  actor_id = (select auth.uid())
  or exists (
    select 1 from public.profiles caller
    where caller.id = (select auth.uid())
      and (
        caller.role = 'superadmin'::public.user_role
        or (caller.role = 'center_admin'::public.user_role and caller.center_id = audit_logs.center_id)
      )
  )
);

-- Tier readers: staff may see only their center; superadmins may see all.
-- This also removes the legacy p.center_id = p.center_id tautology.
drop policy if exists "center_tiers_select_admin" on public.center_subscription_tiers;
drop policy if exists "center_tiers_select_owner" on public.center_subscription_tiers;
create policy "center_tiers_select_authorized"
on public.center_subscription_tiers for select to authenticated
using (
  exists (
    select 1 from public.profiles caller
    where caller.id = (select auth.uid())
      and (
        caller.role = 'superadmin'::public.user_role
        or (
          caller.role in ('teacher'::public.user_role, 'center_admin'::public.user_role)
          and caller.center_id = center_subscription_tiers.center_id
        )
      )
  )
);

-- Classroom readers: students see their own rows/groups; staff see only
-- classes they teach or administer. Role checks prevent same-center students
-- from inheriting the old staff branch through auth_center_id().
drop policy if exists "group_class_attendance_select_student" on public.group_class_attendance;
drop policy if exists "group_class_attendance_select_teacher" on public.group_class_attendance;
create policy "group_class_attendance_select_authorized"
on public.group_class_attendance for select to authenticated
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.group_class_sessions session
    join public.groups g on g.id = session.group_id
    join public.profiles caller on caller.id = (select auth.uid())
    where session.id = group_class_attendance.session_id
      and (
        (caller.role = 'teacher'::public.user_role and g.teacher_id = caller.id)
        or (caller.role = 'center_admin'::public.user_role and caller.center_id = g.center_id)
      )
  )
);

drop policy if exists "group_class_sessions_select_student" on public.group_class_sessions;
drop policy if exists "group_class_sessions_select_teacher" on public.group_class_sessions;
create policy "group_class_sessions_select_authorized"
on public.group_class_sessions for select to authenticated
using (
  exists (
    select 1 from public.group_students member
    where member.group_id = group_class_sessions.group_id
      and member.student_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.groups g
    join public.profiles caller on caller.id = (select auth.uid())
    where g.id = group_class_sessions.group_id
      and (
        (caller.role = 'teacher'::public.user_role and g.teacher_id = caller.id)
        or (caller.role = 'center_admin'::public.user_role and caller.center_id = g.center_id)
      )
  )
);

-- Result tables are server-written. Keep one consolidated read policy and
-- remove the FOR ALL policy that made SELECT overlap every staff policy.
drop policy if exists "mock_exam_results_all_own" on public.mock_exam_results;
drop policy if exists "mock_exam_results_select_superadmin" on public.mock_exam_results;
drop policy if exists "mock_exam_results_select_teacher" on public.mock_exam_results;
create policy "mock_exam_results_select_authorized"
on public.mock_exam_results for select to authenticated
using (
  user_id = (select auth.uid())
  or (
    public.auth_user_role() in ('superadmin', 'center_admin')
    and exists (
      select 1 from public.profiles student
      where student.id = mock_exam_results.user_id
        and student.center_id = public.auth_center_id()
    )
  )
  or (
    public.auth_user_role() = 'teacher'
    and exists (
      select 1 from public.group_students member
      join public.groups g on g.id = member.group_id
      where member.student_id = mock_exam_results.user_id
        and g.teacher_id = (select auth.uid())
    )
  )
);

drop policy if exists "practice_results_all_own" on public.practice_results;
drop policy if exists "practice_results_select_superadmin" on public.practice_results;
drop policy if exists "practice_results_select_teacher" on public.practice_results;
create policy "practice_results_select_authorized"
on public.practice_results for select to authenticated
using (
  user_id = (select auth.uid())
  or (
    public.auth_user_role() in ('superadmin', 'center_admin')
    and exists (
      select 1 from public.profiles student
      where student.id = practice_results.user_id
        and student.center_id = public.auth_center_id()
    )
  )
  or (
    public.auth_user_role() = 'teacher'
    and exists (
      select 1 from public.group_students member
      join public.groups g on g.id = member.group_id
      where member.student_id = practice_results.user_id
        and g.teacher_id = (select auth.uid())
    )
  )
);

-- Reports: preserve own-row CRUD plus superadmin read/update without the
-- duplicate legacy and *_fix policies.
drop policy if exists "question_reports_own" on public.question_reports;
drop policy if exists "question_reports_select_superadmin" on public.question_reports;
drop policy if exists "question_reports_select_superadmin_fix" on public.question_reports;
drop policy if exists "question_reports_update_superadmin" on public.question_reports;
drop policy if exists "question_reports_update_superadmin_fix" on public.question_reports;
create policy "question_reports_select_authorized"
on public.question_reports for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.profiles caller
    where caller.id = (select auth.uid()) and caller.role = 'superadmin'::public.user_role
  )
);
create policy "question_reports_insert_own"
on public.question_reports for insert to authenticated
with check (user_id = (select auth.uid()));
create policy "question_reports_update_authorized"
on public.question_reports for update to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.profiles caller
    where caller.id = (select auth.uid()) and caller.role = 'superadmin'::public.user_role
  )
)
with check (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.profiles caller
    where caller.id = (select auth.uid()) and caller.role = 'superadmin'::public.user_role
  )
);
create policy "question_reports_delete_own"
on public.question_reports for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "subscriptions_select_student" on public.subscriptions;
drop policy if exists "subscriptions_select_teacher" on public.subscriptions;
create policy "subscriptions_select_authorized"
on public.subscriptions for select to authenticated
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.groups g
    join public.profiles caller on caller.id = (select auth.uid())
    where g.id = subscriptions.group_id
      and (
        (caller.role = 'teacher'::public.user_role and g.teacher_id = caller.id)
        or (caller.role = 'center_admin'::public.user_role and caller.center_id = g.center_id)
      )
  )
);

-- Mechanically wrap any remaining direct auth.uid()/auth.role() policy call
-- in a scalar SELECT. ALTER POLICY preserves the policy name, command,
-- permissiveness, target roles and exact boolean structure.
do $$
declare
  policy_row record;
  next_using text;
  next_check text;
begin
  for policy_row in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ~ 'auth\.(uid|role)\(\)'
        or coalesce(with_check, '') ~ 'auth\.(uid|role)\(\)'
      )
  loop
    next_using := policy_row.qual;
    next_check := policy_row.with_check;

    if next_using is not null then
      next_using := replace(next_using, 'auth.uid()', '(select auth.uid())');
      next_using := replace(next_using, 'auth.role()', '(select auth.role())');
      next_using := replace(next_using, '( SELECT (select auth.uid()) AS uid)', '(select auth.uid())');
      next_using := replace(next_using, '( SELECT (select auth.role()) AS role)', '(select auth.role())');
    end if;
    if next_check is not null then
      next_check := replace(next_check, 'auth.uid()', '(select auth.uid())');
      next_check := replace(next_check, 'auth.role()', '(select auth.role())');
      next_check := replace(next_check, '( SELECT (select auth.uid()) AS uid)', '(select auth.uid())');
      next_check := replace(next_check, '( SELECT (select auth.role()) AS role)', '(select auth.role())');
    end if;

    if policy_row.cmd in ('SELECT', 'DELETE') then
      execute format('alter policy %I on %I.%I using (%s)', policy_row.policyname, policy_row.schemaname, policy_row.tablename, next_using);
    elsif policy_row.cmd = 'INSERT' then
      execute format('alter policy %I on %I.%I with check (%s)', policy_row.policyname, policy_row.schemaname, policy_row.tablename, next_check);
    else
      execute format(
        'alter policy %I on %I.%I%s%s',
        policy_row.policyname,
        policy_row.schemaname,
        policy_row.tablename,
        case when next_using is null then '' else format(' using (%s)', next_using) end,
        case when next_check is null then '' else format(' with check (%s)', next_check) end
      );
    end if;
  end loop;
end;
$$;

-- Cover every foreign key reported by the advisor. These are ordinary
-- indexes rather than speculative composite indexes; they accelerate parent
-- deletes/updates and the application's existing equality joins.
create index if not exists group_announcements_author_id_idx on public.group_announcements (author_id);
create index if not exists group_materials_uploaded_by_idx on public.group_materials (uploaded_by);
create index if not exists homework_assignments_created_by_idx on public.homework_assignments (created_by);
create index if not exists homework_assignments_mock_exam_id_idx on public.homework_assignments (mock_exam_id);
create index if not exists mock_exam_results_homework_assignment_id_idx on public.mock_exam_results (homework_assignment_id);
create index if not exists practice_results_homework_assignment_id_idx on public.practice_results (homework_assignment_id);
create index if not exists practice_results_recommended_topic_id_idx on public.practice_results (recommended_topic_id);
create index if not exists practice_sessions_homework_assignment_id_idx on public.practice_sessions (homework_assignment_id);
create index if not exists question_reports_user_id_idx on public.question_reports (user_id);
create index if not exists question_view_events_user_id_idx on public.question_view_events (user_id);
