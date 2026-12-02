-- Keep the capacity check, identity reconciliation, membership/profile write,
-- overage counter, and first-overage audit event in one transaction. The
-- center tier row is the serialization point for all seat-consuming writes in
-- a center; the advisory lock also serializes the same phone across centers.

create or replace function public.b2b_add_student_to_group_atomic(
  p_group_id uuid,
  p_phone_number text,
  p_name text,
  p_telegram_username text,
  p_placeholder_telegram_id bigint,
  p_require_bulk_upload boolean default false
)
returns table (
  status text,
  profile_id uuid,
  group_student_id uuid,
  first_overage boolean,
  overage_used integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_center_id uuid;
  v_tier public.center_subscription_tiers%rowtype;
  v_profile public.profiles%rowtype;
  v_profile_id uuid;
  v_membership_id uuid;
  v_current_students integer;
  v_new_overage integer := 0;
  v_first_overage boolean := false;
  v_consumes_seat boolean;
  v_profile_exists boolean := false;
begin
  select g.center_id
  into v_center_id
  from public.groups as g
  where g.id = p_group_id;

  if v_center_id is null then
    return query select 'not_found'::text, null::uuid, null::uuid, false, 0;
    return;
  end if;

  select tier.*
  into v_tier
  from public.center_subscription_tiers as tier
  where tier.center_id = v_center_id
  for update;

  if not found then
    raise exception 'center tier is not configured for center %', v_center_id
      using errcode = 'P0001';
  end if;

  if p_require_bulk_upload and not v_tier.can_bulk_upload then
    return query select 'bulk_upload_not_available'::text, null::uuid, null::uuid, false, 0;
    return;
  end if;

  -- hashtextextended gives a stable bigint key and the transaction-scoped lock
  -- is always released automatically, including on rollback.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('profile-phone:' || p_phone_number, 0)
  );

  select profile.*
  into v_profile
  from public.profiles as profile
  where profile.phone_number = p_phone_number;
  v_profile_exists := found;

  if v_profile_exists and v_profile.center_id is not null and v_profile.center_id <> v_center_id then
    return query select 'student_in_another_center'::text, null::uuid, null::uuid, false, 0;
    return;
  end if;

  if v_profile_exists and v_profile.role <> 'student'::public.user_role then
    return query select 'profile_is_not_student'::text, null::uuid, null::uuid, false, 0;
    return;
  end if;

  if v_profile_exists and exists (
    select 1
    from public.group_students as member
    where member.group_id = p_group_id
      and member.student_id = v_profile.id
  ) then
    return query select 'already_in_group'::text, v_profile.id, null::uuid, false, 0;
    return;
  end if;

  v_consumes_seat := not v_profile_exists or v_profile.center_id is null;

  if v_consumes_seat then
    select count(*)::integer
    into v_current_students
    from public.profiles as profile
    where profile.center_id = v_center_id
      and profile.role = 'student'::public.user_role;

    if v_current_students >= v_tier.max_students_allowed + v_tier.max_students_overage then
      return query select 'tier_limit_exceeded'::text, null::uuid, null::uuid, false, v_tier.students_overage_used;
      return;
    end if;
  end if;

  if v_profile_exists then
    v_profile_id := v_profile.id;
    if v_profile.center_id is null then
      update public.profiles
      set center_id = v_center_id
      where id = v_profile_id;
    end if;
  else
    insert into public.profiles (
      telegram_id,
      telegram_username,
      phone_number,
      name,
      role,
      center_id
    ) values (
      p_placeholder_telegram_id,
      p_telegram_username,
      p_phone_number,
      coalesce(nullif(pg_catalog.btrim(p_name), ''), 'Student'),
      'student'::public.user_role,
      v_center_id
    )
    returning id into v_profile_id;
  end if;

  insert into public.group_students (group_id, student_id)
  values (p_group_id, v_profile_id)
  on conflict (group_id, student_id) do nothing
  returning id into v_membership_id;

  if v_membership_id is null then
    -- This can only be a concurrent/direct duplicate outside this RPC. Since
    -- no exception is raised, explicitly undo a just-created or linked seat.
    if v_consumes_seat then
      if not v_profile_exists then
        delete from public.profiles where id = v_profile_id;
      else
        update public.profiles set center_id = null where id = v_profile_id;
      end if;
    end if;
    return query select 'already_in_group'::text, v_profile_id, null::uuid, false, 0;
    return;
  end if;

  if v_consumes_seat then
    v_new_overage := greatest(0, v_current_students + 1 - v_tier.max_students_allowed);
    v_first_overage := v_new_overage > 0 and v_tier.students_overage_used = 0;

    update public.center_subscription_tiers
    set students_overage_used = v_new_overage
    where center_id = v_center_id;

    if v_first_overage then
      insert into public.tier_overage_events (
        center_id,
        event_type,
        count_added,
        total_used,
        max_allowed,
        message
      ) values (
        v_center_id,
        'student_overage',
        1,
        v_new_overage,
        v_tier.max_students_overage,
        'O''quvchi limitiga yetildi. Qo''shimcha o''quvchilar overage hisobiga qo''shilmoqda.'
      );
    end if;
  end if;

  return query select 'ok'::text, v_profile_id, v_membership_id, v_first_overage, v_new_overage;
end;
$$;

create or replace function public.b2b_invite_teacher_atomic(
  p_center_id uuid,
  p_phone_number text,
  p_name text,
  p_telegram_username text,
  p_role text,
  p_teaching_subject text,
  p_teaching_subject_provided boolean,
  p_placeholder_telegram_id bigint
)
returns table (
  status text,
  profile_id uuid,
  first_overage boolean,
  overage_used integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tier public.center_subscription_tiers%rowtype;
  v_profile public.profiles%rowtype;
  v_profile_id uuid;
  v_current_teachers integer;
  v_new_overage integer := 0;
  v_first_overage boolean := false;
  v_consumes_seat boolean;
  v_profile_exists boolean := false;
  v_role public.user_role;
  v_subject public.subject_id;
begin
  if p_role not in ('teacher', 'center_admin') then
    return query select 'invalid_role'::text, null::uuid, false, 0;
    return;
  end if;
  v_role := p_role::public.user_role;

  if p_teaching_subject_provided and p_teaching_subject is not null then
    begin
      v_subject := p_teaching_subject::public.subject_id;
    exception when invalid_text_representation then
      return query select 'invalid_teaching_subject'::text, null::uuid, false, 0;
      return;
    end;
  end if;

  select tier.*
  into v_tier
  from public.center_subscription_tiers as tier
  where tier.center_id = p_center_id
  for update;

  if not found then
    raise exception 'center tier is not configured for center %', p_center_id
      using errcode = 'P0001';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('profile-phone:' || p_phone_number, 0)
  );

  select profile.*
  into v_profile
  from public.profiles as profile
  where profile.phone_number = p_phone_number;
  v_profile_exists := found;

  if v_profile_exists and v_profile.center_id is not null and v_profile.center_id <> p_center_id then
    return query select 'user_in_another_center'::text, null::uuid, false, 0;
    return;
  end if;

  v_consumes_seat := not v_profile_exists
    or v_profile.center_id is null
    or v_profile.role not in ('teacher'::public.user_role, 'center_admin'::public.user_role);

  if v_consumes_seat then
    select count(*)::integer
    into v_current_teachers
    from public.profiles as profile
    where profile.center_id = p_center_id
      and profile.role in ('teacher'::public.user_role, 'center_admin'::public.user_role);

    if v_current_teachers >= v_tier.max_teachers_allowed + v_tier.max_teachers_overage then
      return query select 'tier_limit_exceeded'::text, null::uuid, false, v_tier.teachers_overage_used;
      return;
    end if;
  end if;

  if v_profile_exists then
    v_profile_id := v_profile.id;
    update public.profiles
    set center_id = p_center_id,
        role = v_role,
        teaching_subject = case
          when p_teaching_subject_provided then v_subject
          else teaching_subject
        end
    where id = v_profile_id;
  else
    insert into public.profiles (
      telegram_id,
      telegram_username,
      phone_number,
      name,
      role,
      center_id,
      teaching_subject
    ) values (
      p_placeholder_telegram_id,
      p_telegram_username,
      p_phone_number,
      coalesce(nullif(pg_catalog.btrim(p_name), ''), 'Teacher'),
      v_role,
      p_center_id,
      case when p_teaching_subject_provided then v_subject else null end
    )
    returning id into v_profile_id;
  end if;

  if v_consumes_seat then
    v_new_overage := greatest(0, v_current_teachers + 1 - v_tier.max_teachers_allowed);
    v_first_overage := v_new_overage > 0 and v_tier.teachers_overage_used = 0;

    update public.center_subscription_tiers
    set teachers_overage_used = v_new_overage
    where center_id = p_center_id;

    if v_first_overage then
      insert into public.tier_overage_events (
        center_id,
        event_type,
        count_added,
        total_used,
        max_allowed,
        message
      ) values (
        p_center_id,
        'teacher_overage',
        1,
        v_new_overage,
        v_tier.max_teachers_overage,
        'O''qituvchi limitiga yetildi. Qo''shimcha o''qituvchilar overage hisobiga qo''shilmoqda.'
      );
    end if;
  end if;

  return query select 'ok'::text, v_profile_id, v_first_overage, v_new_overage;
end;
$$;

comment on function public.b2b_add_student_to_group_atomic(uuid, text, text, text, bigint, boolean)
  is 'Service-only atomic student seat allocation, profile reconciliation, group membership, and overage tracking.';
comment on function public.b2b_invite_teacher_atomic(uuid, text, text, text, text, text, boolean, bigint)
  is 'Service-only atomic teacher seat allocation, profile reconciliation, and overage tracking.';

revoke all on function public.b2b_add_student_to_group_atomic(uuid, text, text, text, bigint, boolean) from public, anon, authenticated;
revoke all on function public.b2b_invite_teacher_atomic(uuid, text, text, text, text, text, boolean, bigint) from public, anon, authenticated;
grant execute on function public.b2b_add_student_to_group_atomic(uuid, text, text, text, bigint, boolean) to service_role;
grant execute on function public.b2b_invite_teacher_atomic(uuid, text, text, text, text, text, boolean, bigint) to service_role;
