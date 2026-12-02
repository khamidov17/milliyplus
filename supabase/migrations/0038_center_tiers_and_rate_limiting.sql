-- ============================================================================
-- CENTER SUBSCRIPTION TIERS & RATE LIMITING
-- ============================================================================
-- Define tiers for B2B centers with different rate limits based on student count
-- and feature set.

create type center_tier as enum ('starter', 'professional', 'enterprise');

create table center_subscription_tiers (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null unique references centers(id) on delete cascade,
  tier center_tier not null default 'starter',

  -- Subscription tracking
  tier_started_at timestamptz not null default now(),
  tier_expires_at timestamptz,

  -- Rate limiting (requests per second per center)
  -- Applied globally per center across all users
  api_rps_limit integer not null default 10,

  -- Concurrent API request limits (max simultaneous requests per center)
  concurrent_request_limit integer not null default 50,

  -- Max API calls per day (for analytics/abuse prevention)
  daily_api_call_limit integer,

  -- Burst allowance (temporary spike tolerance)
  burst_allowance_rps integer not null default 20,

  -- Per-endpoint rate limits (can override global)
  -- Expensive endpoints may have stricter limits
  expensive_endpoint_limit integer not null default 5,

  -- Student count info (for dynamic rate limiting)
  current_active_students integer default 0,
  max_students_allowed integer not null default 100,

  -- Features
  can_bulk_upload boolean not null default false,
  can_schedule_reports boolean not null default false,
  can_api_access boolean not null default false,
  max_api_tokens integer default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table center_subscription_tiers is 'B2B center subscription tier + rate limiting config. Tier determines API quotas.';
comment on column center_subscription_tiers.tier is 'starter (100 students, 10 RPS), professional (500 students, 50 RPS), enterprise (unlimited, custom)';
comment on column center_subscription_tiers.api_rps_limit is 'Requests per second limit for entire center (sliding window)';
comment on column center_subscription_tiers.burst_allowance_rps is 'Allow temporary spike above RPS limit (token bucket burst)';
comment on column center_subscription_tiers.concurrent_request_limit is 'Max simultaneous HTTP requests from center';

-- TIER DEFAULTS:
-- Starter: 100 students, 10 RPS, 50 concurrent
-- Professional: 500 students, 50 RPS, 500 concurrent
-- Enterprise: unlimited, custom (determined at signup)

create index idx_center_subscription_tiers_center_id on center_subscription_tiers(center_id);
create index idx_center_subscription_tiers_tier on center_subscription_tiers(tier);
create index idx_center_subscription_tiers_expires on center_subscription_tiers(tier_expires_at);

-- ============================================================================
-- RATE LIMITING HISTORY (for monitoring & alerting)
-- ============================================================================

create table rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references centers(id) on delete cascade,

  event_type text not null check (event_type in ('rate_limit_exceeded', 'burst_exceeded', 'concurrent_exceeded')),
  endpoint text, -- the API endpoint that triggered the limit
  current_rps integer, -- observed RPS at time of event
  limit_rps integer, -- limit that was exceeded

  rejected_requests_count integer not null default 1,

  created_at timestamptz not null default now()
);

comment on table rate_limit_events is 'Track when rate limits are exceeded for alerting and abuse detection';

create index idx_rate_limit_events_center_id on rate_limit_events(center_id);
create index idx_rate_limit_events_created_at on rate_limit_events(created_at desc);

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

alter table center_subscription_tiers enable row level security;
alter table rate_limit_events enable row level security;

-- Center admins can read their own tier info
create policy "center_tiers_select_admin" on center_subscription_tiers
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role in ('center_admin', 'superadmin')
        and (p.center_id = center_id or p.role = 'superadmin')
    )
  );

-- Only superadmin can update tier info
create policy "center_tiers_update_superadmin" on center_subscription_tiers
  for update
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role = 'superadmin'
    )
  );

-- Rate limit events are written by system (via supabaseAdmin), read by superadmin
create policy "rate_limit_events_select_superadmin" on rate_limit_events
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role = 'superadmin'
    )
  );

-- ============================================================================
-- TRIGGER TO INITIALIZE TIER FOR NEW CENTERS
-- ============================================================================

create function initialize_center_tier()
returns trigger
language plpgsql
as $$
begin
  insert into center_subscription_tiers (center_id, tier, api_rps_limit, concurrent_request_limit, max_students_allowed)
  values (new.id, 'starter', 10, 50, 100)
  on conflict (center_id) do nothing;
  return new;
end;
$$;

create trigger trg_initialize_center_tier
  after insert on centers
  for each row
  execute function initialize_center_tier();

-- ============================================================================
-- UPDATED_AT TRIGGER
-- ============================================================================

create trigger trg_center_subscription_tiers_updated_at
  before update on center_subscription_tiers
  for each row
  execute function set_updated_at();
