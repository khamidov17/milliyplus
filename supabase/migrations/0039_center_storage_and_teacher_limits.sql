-- ============================================================================
-- EXPAND CENTER TIER LIMITS: STORAGE + TEACHER COUNTS
-- ============================================================================

alter table center_subscription_tiers
  add column if not exists max_teachers_allowed integer not null default 5,
  add column if not exists storage_limit_gb integer not null default 10,
  add column if not exists storage_used_gb integer not null default 0;

create index if not exists idx_center_subscription_tiers_storage on center_subscription_tiers(storage_used_gb, storage_limit_gb);

comment on column center_subscription_tiers.max_teachers_allowed is 'Maximum number of teacher/admin accounts allowed in this center';
comment on column center_subscription_tiers.storage_limit_gb is 'Storage limit in GB for homework/materials/reports';
comment on column center_subscription_tiers.storage_used_gb is 'Current storage usage in GB';

-- ============================================================================
-- UPDATE TIER PRESETS
-- ============================================================================

-- These values represent platform defaults and are set on initial center creation.
-- Superadmins can override any of these via PATCH /api/b2b/centers/tier

-- Starter tier (100 students, 5 teachers, 10GB storage, 10 RPS)
update center_subscription_tiers
set
  max_students_allowed = 100,
  max_teachers_allowed = 5,
  storage_limit_gb = 10,
  api_rps_limit = 10,
  concurrent_request_limit = 50,
  can_bulk_upload = false,
  can_schedule_reports = false,
  can_api_access = false
where tier = 'starter' and storage_used_gb = 0;

-- Professional tier (500 students, 15 teachers, 100GB storage, 50 RPS)
update center_subscription_tiers
set
  max_students_allowed = 500,
  max_teachers_allowed = 15,
  storage_limit_gb = 100,
  api_rps_limit = 50,
  concurrent_request_limit = 500,
  can_bulk_upload = true,
  can_schedule_reports = true,
  can_api_access = true,
  max_api_tokens = 3
where tier = 'professional' and storage_used_gb = 0;

-- Enterprise tier (unlimited, custom via superadmin)
update center_subscription_tiers
set
  max_students_allowed = 999999,
  max_teachers_allowed = 999999,
  storage_limit_gb = 1000,
  api_rps_limit = 100,
  concurrent_request_limit = 1000,
  can_bulk_upload = true,
  can_schedule_reports = true,
  can_api_access = true,
  max_api_tokens = 10
where tier = 'enterprise';

-- ============================================================================
-- UPDATE TRIGGER: SET CORRECT DEFAULTS FOR NEW CENTERS
-- ============================================================================

create or replace function initialize_center_tier()
returns trigger
language plpgsql
as $$
begin
  insert into center_subscription_tiers (
    center_id,
    tier,
    api_rps_limit,
    concurrent_request_limit,
    max_students_allowed,
    max_teachers_allowed,
    storage_limit_gb,
    storage_used_gb,
    can_bulk_upload,
    can_schedule_reports,
    can_api_access
  )
  values (
    new.id,
    'starter',
    10,
    50,
    100,
    5,
    10,
    0,
    false,
    false,
    false
  )
  on conflict (center_id) do nothing;
  return new;
end;
$$;
