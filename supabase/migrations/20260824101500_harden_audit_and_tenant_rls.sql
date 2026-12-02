-- Close public audit-log forgery and enforce tenant ownership on UPDATE rows.

drop policy if exists "audit_logs_insert_system" on public.audit_logs;
revoke insert, update, delete on table public.audit_logs from public, anon, authenticated;
revoke execute on function public.log_audit_action(
  uuid, uuid, text, public.audit_action, text, text, text, jsonb, jsonb,
  text, text, integer, boolean, text
) from public, anon, authenticated;
grant execute on function public.log_audit_action(
  uuid, uuid, text, public.audit_action, text, text, text, jsonb, jsonb,
  text, text, integer, boolean, text
) to service_role;

drop policy if exists "overage_events_select_owner" on public.tier_overage_events;
create policy "overage_events_select_owner"
on public.tier_overage_events
for select
to authenticated
using (
  exists (
    select 1
    from public.profiles as caller
    where caller.id = (select auth.uid())
      and (
        caller.role = 'superadmin'
        or (
          caller.role = 'center_admin'
          and caller.center_id = tier_overage_events.center_id
        )
      )
  )
);

drop policy if exists "center_tiers_select_admin" on public.center_subscription_tiers;
create policy "center_tiers_select_admin"
on public.center_subscription_tiers
for select
to authenticated
using (
  exists (
    select 1
    from public.profiles as caller
    where caller.id = (select auth.uid())
      and (
        caller.role = 'superadmin'
        or (
          caller.role = 'center_admin'
          and caller.center_id = center_subscription_tiers.center_id
        )
      )
  )
);

drop policy if exists "subscriptions_update_teacher" on public.subscriptions;
create policy "subscriptions_update_teacher"
on public.subscriptions
for update
to authenticated
using (
  exists (
    select 1 from public.groups as g
    where g.id = subscriptions.group_id
      and (
        g.teacher_id = (select auth.uid())
        or exists (
          select 1 from public.profiles as caller
          where caller.id = (select auth.uid())
            and caller.role = 'center_admin'
            and caller.center_id = g.center_id
        )
      )
  )
)
with check (
  exists (
    select 1 from public.groups as g
    where g.id = subscriptions.group_id
      and (
        g.teacher_id = (select auth.uid())
        or exists (
          select 1 from public.profiles as caller
          where caller.id = (select auth.uid())
            and caller.role = 'center_admin'
            and caller.center_id = g.center_id
        )
      )
  )
);

drop policy if exists "group_class_sessions_update_teacher" on public.group_class_sessions;
create policy "group_class_sessions_update_teacher"
on public.group_class_sessions
for update
to authenticated
using (
  group_class_sessions.teacher_id = (select auth.uid())
  or exists (
    select 1 from public.groups as g
    where g.id = group_class_sessions.group_id
      and g.center_id = (select public.auth_center_id())
  )
)
with check (
  exists (
    select 1 from public.groups as g
    where g.id = group_class_sessions.group_id
      and (
        (g.teacher_id = (select auth.uid()) and group_class_sessions.teacher_id = (select auth.uid()))
        or (
          g.center_id = (select public.auth_center_id())
          and exists (
            select 1 from public.profiles as assigned_teacher
            where assigned_teacher.id = group_class_sessions.teacher_id
              and assigned_teacher.role = 'teacher'
              and assigned_teacher.center_id = g.center_id
          )
        )
      )
  )
);

drop policy if exists "group_class_attendance_update_teacher" on public.group_class_attendance;
create policy "group_class_attendance_update_teacher"
on public.group_class_attendance
for update
to authenticated
using (
  exists (
    select 1 from public.group_class_sessions as session
    where session.id = group_class_attendance.session_id
      and (
        session.teacher_id = (select auth.uid())
        or exists (
          select 1 from public.groups as g
          where g.id = session.group_id
            and g.center_id = (select public.auth_center_id())
        )
      )
  )
)
with check (
  group_class_attendance.marked_by = (select auth.uid())
  and exists (
    select 1 from public.group_class_sessions as session
    where session.id = group_class_attendance.session_id
      and session.cancelled_at is null
      and (
        session.teacher_id = (select auth.uid())
        or exists (
          select 1 from public.groups as g
          where g.id = session.group_id
            and g.center_id = (select public.auth_center_id())
        )
      )
  )
);

drop policy if exists "center_tiers_update_superadmin" on public.center_subscription_tiers;
create policy "center_tiers_update_superadmin"
on public.center_subscription_tiers
for update
to authenticated
using (
  exists (
    select 1 from public.profiles as caller
    where caller.id = (select auth.uid())
      and caller.role = 'superadmin'
  )
)
with check (
  exists (
    select 1 from public.profiles as caller
    where caller.id = (select auth.uid())
      and caller.role = 'superadmin'
  )
);
