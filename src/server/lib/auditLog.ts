/**
 * Audit logging helper for tracking sensitive operations
 * Call from API handlers to log user actions for compliance & security
 */

import { Request } from 'express';
import type { Db } from './supabase';
import type { Database } from '../types/database.types';

type AuditAction = Database['public']['Enums']['audit_action'];

const AUDIT_ACTIONS = [
  'user_login', 'user_logout', 'user_create', 'user_delete', 'user_role_change',
  'user_suspend', 'password_reset', 'group_create', 'group_delete',
  'group_member_add', 'group_member_remove', 'homework_create', 'homework_delete',
  'homework_update', 'homework_assign', 'attendance_mark', 'subscription_create',
  'subscription_update', 'mock_exam_create', 'mock_exam_delete', 'center_create',
  'center_delete', 'center_suspension', 'admin_action', 'data_export',
  'document_upload',
] as const satisfies readonly AuditAction[];

function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}

interface AuditLogEntry {
  centerId?: string | null;
  action: AuditAction;
  resourceType?: string;
  resourceId?: string;
  resourceName?: string;
  changes?: Record<string, { before?: unknown; after?: unknown }>;
  success?: boolean;
  errorMessage?: string;
}

/**
 * Log an audit event to the database
 * Should be called from API handlers after operations complete
 */
export async function logAuditAction(
  req: Request,
  entry: AuditLogEntry,
  supabaseAdmin: Db
) {
  try {
    const userId = req.user?.id;
    const userRole = req.user?.role;
    const centerId = req.user?.centerId;

    if (!userId || !userRole) {
      return; // Skip if no auth context (shouldn't happen in practice)
    }

    // Capture HTTP request metadata
    const metadata = {
      ip_address: req.ip,
      user_agent: req.get('user-agent'),
      request_id: req.get('x-request-id') || req.query.request_id,
    };

    await supabaseAdmin.from('audit_logs').insert({
      center_id: entry.centerId || centerId,
      actor_id: userId,
      actor_role: userRole,
      action: entry.action,
      resource_type: entry.resourceType,
      resource_id: entry.resourceId,
      resource_name: entry.resourceName,
      changes: entry.changes ? JSON.stringify(entry.changes) : null,
      metadata: JSON.stringify(metadata),
      http_method: req.method,
      http_path: req.path,
      http_status_code: 200, // updated by caller if different
      success: entry.success !== false,
      error_message: entry.errorMessage,
    });
  } catch (err) {
    // Log to console but don't fail the request
    console.error('[audit-log] Failed to record audit log:', err);
  }
}

/**
 * Log-and-return helper for common CRUD operations
 * Automatically tracks before/after for updates
 */
export async function logAuditCRUD(
  req: Request,
  operation: 'create' | 'update' | 'delete',
  resourceType: string,
  resourceId: string,
  before?: Record<string, unknown>,
  after?: Record<string, unknown>,
  supabaseAdmin?: Db
) {
  if (!supabaseAdmin) return;

  // audit_action is a closed Postgres enum, but `${resourceType}_${operation}`
  // can build strings that are not in it (e.g. 'group_update' — the enum has
  // group_create/group_delete/group_member_add/group_member_remove but no
  // group_update). Inserting one of those fails the whole audit write, so
  // check membership and skip rather than poison the insert.
  const candidate = `${resourceType}_${operation}`;
  if (!isAuditAction(candidate)) {
    console.warn(`[audit] skipping unmapped action "${candidate}"`);
    return;
  }

  const changes: Record<string, { before?: unknown; after?: unknown }> = {};
  if (before && after) {
    for (const key of Object.keys(after)) {
      if (before[key] !== after[key]) {
        changes[key] = { before: before[key], after: after[key] };
      }
    }
  }

  await logAuditAction(req, {
    centerId: req.user?.centerId,
    action: candidate,
    resourceType,
    resourceId,
    changes: Object.keys(changes).length > 0 ? changes : undefined,
    success: true,
  }, supabaseAdmin);
}

/**
 * Audit log for sensitive administrative actions
 */
export async function logAdminAction(
  req: Request,
  action: string,
  details: Record<string, unknown>,
  supabaseAdmin?: Db
) {
  if (!supabaseAdmin) return;

  await logAuditAction(req, {
    action: 'admin_action',
    changes: { details: { after: details } },
  }, supabaseAdmin);
}

/**
 * Audit log for authentication events
 */
export async function logAuthEvent(
  req: Request,
  eventType: 'login' | 'logout' | 'password_reset',
  success: boolean,
  errorMessage?: string,
  supabaseAdmin?: Db
) {
  if (!supabaseAdmin) return;

  const actionMap = {
    login: 'user_login',
    logout: 'user_logout',
    password_reset: 'password_reset',
  } as const;

  await logAuditAction(req, {
    action: actionMap[eventType],
    success,
    errorMessage,
  }, supabaseAdmin);
}

/**
 * Audit log for data exports (for GDPR compliance)
 */
export async function logDataExport(
  req: Request,
  dataType: string, // 'user_data', 'student_records', etc.
  recordCount: number,
  supabaseAdmin?: Db
) {
  if (!supabaseAdmin) return;

  await logAuditAction(req, {
    action: 'data_export',
    resourceType: dataType,
    changes: { export_count: { after: recordCount } },
  }, supabaseAdmin);
}
