import { supabaseAdmin } from './supabase';

export interface TierLimits {
  maxStudents: number;
  maxTeachers: number;
  maxStorageGb: number;
  apiRpsLimit: number;
  concurrentLimit: number;
  canBulkUpload: boolean;
  canScheduleReports: boolean;
  canApiAccess: boolean;
  maxApiTokens: number;
}

export interface TierUsage {
  students: number;
  teachers: number;
  storageGb: number;
  apiTokensUsed: number;
}

/**
 * Fetch tier config and current usage for a center
 */
export async function fetchCenterTierInfo(centerId: string): Promise<{
  limits: TierLimits;
  usage: TierUsage;
  tier: string;
}> {
  const { data: tierRow, error: tierError } = await supabaseAdmin
    .from('center_subscription_tiers')
    .select('*')
    .eq('center_id', centerId)
    .single();
  if (tierError) throw tierError;
  if (!tierRow) throw new Error('tier_not_found');

  const [{ count: teacherCount }, { count: studentCount }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', centerId).in('role', ['teacher', 'center_admin']),
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', centerId).eq('role', 'student'),
  ]);

  return {
    tier: tierRow.tier,
    limits: {
      maxStudents: tierRow.max_students_allowed,
      maxTeachers: tierRow.max_teachers_allowed,
      maxStorageGb: tierRow.storage_limit_gb,
      apiRpsLimit: tierRow.api_rps_limit,
      concurrentLimit: tierRow.concurrent_request_limit,
      canBulkUpload: tierRow.can_bulk_upload,
      canScheduleReports: tierRow.can_schedule_reports,
      canApiAccess: tierRow.can_api_access,
      maxApiTokens: tierRow.max_api_tokens ?? 0,
    },
    usage: {
      students: studentCount ?? 0,
      teachers: teacherCount ?? 0,
      storageGb: tierRow.storage_used_gb ?? 0,
      apiTokensUsed: 0, // TODO: count from auth_tokens or sessions
    },
  };
}

/**
 * Check if adding a new student would exceed tier limit
 */
export async function validateStudentLimit(centerId: string): Promise<{ valid: boolean; reason?: string }> {
  const info = await fetchCenterTierInfo(centerId);
  if (info.usage.students >= info.limits.maxStudents) {
    return {
      valid: false,
      reason: `o'quv markaz o'quvchi limitiga yetdi (${info.usage.students}/${info.limits.maxStudents}). Yanada ko'p o'quvchi qo'shish uchun yangi paketga o'tish kerak.`,
    };
  }
  return { valid: true };
}

/**
 * Check if adding a new teacher would exceed tier limit
 */
export async function validateTeacherLimit(centerId: string): Promise<{ valid: boolean; reason?: string }> {
  const info = await fetchCenterTierInfo(centerId);
  if (info.usage.teachers >= info.limits.maxTeachers) {
    return {
      valid: false,
      reason: `o'quv markaz o'qituvchi limitiga yetdi (${info.usage.teachers}/${info.limits.maxTeachers}). Yanada ko'p o'qituvchi qo'shish uchun yangi paketga o'tish kerak.`,
    };
  }
  return { valid: true };
}

/**
 * Check if feature is enabled in tier
 */
export async function validateFeatureAccess(
  centerId: string,
  feature: 'bulk_upload' | 'schedule_reports' | 'api_access'
): Promise<{ valid: boolean; reason?: string }> {
  const info = await fetchCenterTierInfo(centerId);

  const featureMap: Record<string, keyof TierLimits> = {
    bulk_upload: 'canBulkUpload',
    schedule_reports: 'canScheduleReports',
    api_access: 'canApiAccess',
  };

  const allowed = info.limits[featureMap[feature]];
  if (!allowed) {
    return {
      valid: false,
      reason: `bu xususiyat sizning paketda mavjud emas. Yukshatirish uchun Professional yoki Enterprise paketga o'tish kerak.`,
    };
  }
  return { valid: true };
}

/**
 * Update storage usage for a center
 */
export async function updateStorageUsage(centerId: string, deltaGb: number): Promise<void> {
  const { data, error: fetchError } = await supabaseAdmin
    .from('center_subscription_tiers')
    .select('storage_used_gb')
    .eq('center_id', centerId)
    .single();
  if (fetchError) throw fetchError;

  const newUsage = Math.max(0, (data?.storage_used_gb ?? 0) + deltaGb);
  const { error: updateError } = await supabaseAdmin
    .from('center_subscription_tiers')
    .update({ storage_used_gb: newUsage })
    .eq('center_id', centerId);
  if (updateError) throw updateError;
}
