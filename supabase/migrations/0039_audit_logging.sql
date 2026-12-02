-- ============================================================================
-- AUDIT LOGGING FOR COMPLIANCE & SECURITY
-- ============================================================================
-- Track sensitive operations across the platform for compliance (GDPR, etc.)
-- and security investigation.

create type audit_action as enum (
  'user_login',
  'user_logout',
  'user_create',
  'user_delete',
  'user_role_change',
  'user_suspend',
  'password_reset',
  'group_create',
  'group_delete',
  'group_member_add',
  'group_member_remove',
  'homework_create',
  'homework_delete',
  'homework_update',
  'homework_assign',
  'attendance_mark',
  'subscription_create',
  'subscription_update',
  'mock_exam_create',
  'mock_exam_delete',
  'center_create',
  'center_delete',
  'center_suspension',
  'admin_action',
  'data_export',
  'document_upload'
);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),

  -- Context
  center_id uuid references centers(id) on delete set null, -- null for B2C or platform actions
  actor_id uuid not null references profiles(id) on delete set null,
  actor_role text not null, -- copy of role at time of action (for audit trail)

  -- Action
  action audit_action not null,
  resource_type text, -- 'user', 'group', 'homework', 'center', etc.
  resource_id text, -- ID of affected resource
  resource_name text, -- human-readable name (for context when deleted)

  -- Details
  changes jsonb, -- before/after values for updates
  metadata jsonb, -- additional context (IP address, user agent, etc.)

  -- HTTP request context (if applicable)
  http_method text, -- GET, POST, PATCH, DELETE
  http_path text,
  http_status_code integer,

  -- Result
  success boolean not null default true,
  error_message text, -- if success = false

  -- Timestamps
  created_at timestamptz not null default now()
);

comment on table audit_logs is 'Immutable audit trail for compliance, security, and troubleshooting';
comment on column audit_logs.changes is 'JSON with "before" and "after" keys for update operations';
comment on column audit_logs.metadata is 'JSON with additional context: ip_address, user_agent, request_id, etc.';

-- Indexes for efficient querying
create index idx_audit_logs_center_id on audit_logs(center_id);
create index idx_audit_logs_actor_id on audit_logs(actor_id);
create index idx_audit_logs_action on audit_logs(action);
create index idx_audit_logs_resource on audit_logs(resource_type, resource_id);
create index idx_audit_logs_created_at on audit_logs(created_at desc);
create index idx_audit_logs_center_created on audit_logs(center_id, created_at desc); -- for per-center audit trails

-- ============================================================================
-- RLS POLICIES
-- ============================================================================

alter table audit_logs enable row level security;

-- Users can only read their own audit logs
create policy "audit_logs_select_own" on audit_logs
  for select
  using (actor_id = auth.uid());

-- Center admins can read their center's audit logs
create policy "audit_logs_select_center_admin" on audit_logs
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role = 'center_admin'
        and p.center_id = audit_logs.center_id
    )
  );

-- Superadmin can read all audit logs
create policy "audit_logs_select_superadmin" on audit_logs
  for select
  using (
    exists (
      select 1 from profiles p
      where p.id = auth.uid()
        and p.role = 'superadmin'
    )
  );

-- System can insert (via supabaseAdmin)
create policy "audit_logs_insert_system" on audit_logs
  for insert
  with check (true);

-- Audit logs are immutable (no updates/deletes)
-- (This is enforced by not creating update/delete policies)

-- ============================================================================
-- HELPER FUNCTION TO LOG ACTIONS
-- ============================================================================

create function log_audit_action(
  p_center_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_action audit_action,
  p_resource_type text,
  p_resource_id text,
  p_resource_name text default null,
  p_changes jsonb default null,
  p_metadata jsonb default null,
  p_http_method text default null,
  p_http_path text default null,
  p_http_status_code integer default null,
  p_success boolean default true,
  p_error_message text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_log_id uuid;
begin
  insert into audit_logs (
    center_id,
    actor_id,
    actor_role,
    action,
    resource_type,
    resource_id,
    resource_name,
    changes,
    metadata,
    http_method,
    http_path,
    http_status_code,
    success,
    error_message
  ) values (
    p_center_id,
    p_actor_id,
    p_actor_role,
    p_action,
    p_resource_type,
    p_resource_id,
    p_resource_name,
    p_changes,
    p_metadata,
    p_http_method,
    p_http_path,
    p_http_status_code,
    p_success,
    p_error_message
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

comment on function log_audit_action is 'Server function to insert audit log entries. Call from API handlers via supabaseAdmin.rpc()';
