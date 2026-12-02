import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { readFile } from 'node:fs/promises';
import nodePath from 'node:path';
import { supabaseAdmin, supabaseForUser } from '../lib/supabase';
import type { TableUpdate } from '../lib/supabase';
import type { Database } from '../types/database.types';
import { normalizePhone } from '../lib/phone';
import { notifyUsers } from '../lib/notify';

/**
 * Notifies every center_admin of a center.
 *
 * notifications.user_id is a FK to profiles(id), so the *center* id cannot
 * be passed there — it matches no profile and the insert just fails. The
 * admins have to be resolved first. Wrapped here because the tier-overage
 * paths below both need it.
 */
async function notifyCenterAdmins(centerId: string | null, title: string, message: string): Promise<void> {
  if (!centerId) return;
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('center_id', centerId)
    .eq('role', 'center_admin');
  if (error) {
    console.error('[notify] failed to resolve center admins:', error);
    return;
  }
  const adminIds = (data ?? []).map((r) => r.id as string);
  if (adminIds.length === 0) return;
  await notifyUsers({
    userIds: adminIds,
    title,
    message,
    type: 'b2b',
    telegramText: `⚠️ ${title}\n\n${message}`,
  });
}
import { requireAuth, requireRole, getBearerToken } from '../auth/session';
import { logAuditAction } from '../lib/auditLog';
import { invalidateCurriculumCaches } from './student';
import { revokeAllCenterSessions, revokeAllUserSessions } from './auth';
import { enforce, RateLimitedError } from '../auth/rateLimit';
import {
  mapCenterRowToB2BCenter,
  mapTierRow,
  mapGroupRowToB2BGroup,
  mapGroupStudentJoinToB2BGroupStudent,
  mapMockExamDefinitionRow,
  mapProfileRowToB2BTeacher,
  mapQuestionRow,
  type CenterRow,
  type GroupRow,
  type GroupStudentJoinRow,
  type MockExamDefinitionRow,
  type QuestionRow,
  type StudentStats,
  type TeacherProfileRow,
} from '../lib/mappers';
import type { QuestionAuthoringContext, SubjectId } from '../../types';
import { SUBJECTS_DATA } from '../../data/subjects';

export const b2bRouter = Router();

const groupCoverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
  },
});

const SUBJECT_IDS: SubjectId[] = [
  'mathematics',
  'english',
  'physics',
  'chemistry',
  'biology',
  'uzbek',
  'history',
  'geography',
  'computer_science',
  'russian',
  'uzbekistan_history',
];
const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
const QUESTION_TYPES = ['multiple_choice', 'short_answer', 'essay'] as const;
const ENGLISH_MODULES = ['reading', 'listening', 'writing'] as const;
const DIAGRAM_TYPES = ['geometry_triangle', 'physics_circuit', 'chemistry_molecule', 'biology_cell', 'math_function', 'physics_vectors'] as const;
const ENGLISH_AUDIO_BUCKET = 'english-audio';
const ENGLISH_AUDIO_MAX_BYTES = 25 * 1024 * 1024;
const ENGLISH_AUDIO_TYPES: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
};

function englishAudioPrefix(userId: string, centerId: string | null): string {
  return `${centerId ?? 'platform'}/${userId}/english-audio/`;
}

function isOwnEnglishAudioPath(path: unknown, userId: string, centerId: string | null): path is string {
  return typeof path === 'string'
    && path.length <= 300
    && path.startsWith(englishAudioPrefix(userId, centerId))
    && /^[a-z0-9-]+\/(?:[0-9a-f-]+)\/english-audio\/[0-9a-f-]+\.(?:mp3|m4a|wav|ogg|webm)$/i.test(path);
}

const QUESTION_IMAGE_BUCKET = 'question-images';
const QUESTION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const QUESTION_IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

function questionImagePrefix(userId: string, centerId: string | null): string {
  return `${centerId ?? 'platform'}/${userId}/question-images/`;
}

function isOwnQuestionImagePath(path: unknown, userId: string, centerId: string | null): path is string {
  return typeof path === 'string'
    && path.length <= 300
    && path.startsWith(questionImagePrefix(userId, centerId))
    && /^[a-z0-9-]+\/(?:[0-9a-f-]+)\/question-images\/[0-9a-f-]+\.(?:png|jpg|webp)$/i.test(path);
}

function expectedEnglishTopic(module: QuestionAuthoringContext['module']): string | null {
  if (module === 'reading') return 'eng_reading';
  if (module === 'listening') return 'eng_listening';
  if (module === 'writing') return 'eng_writing';
  return null;
}

function validateOptionalHttpUrl(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string' || value.length > 2_000) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateQuestionOptions(value: unknown): value is Array<{ id: 'A' | 'B' | 'C' | 'D'; text: string }> {
  if (!Array.isArray(value) || value.length < 2 || value.length > 4) return false;
  const ids = new Set<string>();
  return value.every((option) => {
    if (!option || typeof option !== 'object') return false;
    const candidate = option as { id?: unknown; text?: unknown };
    if (!(OPTION_IDS as readonly unknown[]).includes(candidate.id)) return false;
    if (typeof candidate.text !== 'string' || !candidate.text.trim() || candidate.text.length > 2_000) return false;
    if (ids.has(candidate.id as string)) return false;
    ids.add(candidate.id as string);
    return true;
  });
}

function validateAuthoringContext(value: unknown, subjectId: SubjectId): value is QuestionAuthoringContext | undefined {
  if (value === undefined || value === null) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const context = value as Record<string, unknown>;
  if (subjectId !== 'english') {
    if (context.questionType !== undefined && context.questionType !== 'short_answer') return false;
    if (context.acceptedAnswers !== undefined && (!Array.isArray(context.acceptedAnswers) || context.acceptedAnswers.some((answer) => typeof answer !== 'string' || !answer.trim() || answer.length > 500))) return false;
    return Object.keys(context).every((key) => key === 'questionType' || key === 'acceptedAnswers');
  }
  if (!(ENGLISH_MODULES as readonly unknown[]).includes(context.module)) return false;
  if (!(QUESTION_TYPES as readonly unknown[]).includes(context.questionType)) return false;
  const allowedKeys = new Set(['module', 'questionType', 'title', 'instructions', 'passageText', 'audioStoragePath', 'transcript', 'taskType', 'minWords', 'maxWords', 'rubric', 'acceptedAnswers']);
  if (Object.keys(context).some((key) => !allowedKeys.has(key))) return false;
  for (const field of ['title', 'instructions', 'passageText', 'audioStoragePath', 'transcript', 'taskType', 'rubric']) {
    if (context[field] !== undefined && (typeof context[field] !== 'string' || (context[field] as string).length > 50_000)) return false;
  }
  // Audio is always a server-minted private Storage reference.  Never accept
  // a teacher-provided URL: it could disappear, track students, or point to
  // unreviewed content outside the platform.
  if (context.audioUrl !== undefined) return false;
  if (context.module === 'reading' && !String(context.passageText ?? '').trim()) return false;
  if (context.module === 'listening' && !String(context.audioStoragePath ?? '').trim()) return false;
  if (context.module !== 'writing' && context.questionType === 'essay') return false;
  if (context.module === 'writing' && (
    !String(context.rubric ?? '').trim()
    || context.questionType !== 'essay'
    || !Number.isInteger(context.minWords)
    || !Number.isInteger(context.maxWords)
    || (context.minWords as number) > (context.maxWords as number)
  )) return false;
  for (const field of ['minWords', 'maxWords']) {
    if (context[field] !== undefined && (!Number.isInteger(context[field]) || (context[field] as number) < 1 || (context[field] as number) > 10_000)) return false;
  }
  if (context.acceptedAnswers !== undefined && (!Array.isArray(context.acceptedAnswers) || context.acceptedAnswers.some((answer) => typeof answer !== 'string' || !answer.trim() || answer.length > 500))) return false;
  return true;
}

// Helper: format seconds to human-readable time
function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}

const GROUP_SELECT =
  '*, centers(name), profiles(name), group_students(*, profiles(name, phone_number, telegram_username))';
const GROUP_STUDENT_SELECT = '*, profiles(name, phone_number, telegram_username)';

// Same pattern as routes/student.ts's userClient: getBearerToken exposes
// session.ts's own bearer-extraction logic so this file never diverges from
// what requireAuth already validated. Routes need the raw JWT (not just the
// decoded claims on req.user) to build a per-request supabaseForUser client,
// so RLS applies as defense-in-depth on top of the requireRole checks below.
function userClient(req: Request) {
  const token = getBearerToken(req);
  if (!token) {
    // Unreachable in practice — requireAuth already validated this exact
    // header before any b2b.ts handler runs. Fail closed just in case.
    throw Object.assign(new Error('missing_token'), { status: 401 });
  }
  return supabaseForUser(token);
}

function isSubjectId(value: unknown): value is SubjectId {
  return typeof value === 'string' && (SUBJECT_IDS as string[]).includes(value);
}

async function validateEnglishContextOwnership(
  context: QuestionAuthoringContext | undefined,
  subjectId: SubjectId,
  topicId: string,
  ownerId: string,
  ownerCenterId: string | null
): Promise<string | null> {
  if (subjectId !== 'english' || !context) return null;
  const expectedTopic = expectedEnglishTopic(context.module);
  if (!expectedTopic || topicId !== expectedTopic) return 'english_module_topic_mismatch';
  if (context.module === 'listening' && !isOwnEnglishAudioPath(context.audioStoragePath, ownerId, ownerCenterId)) {
    return 'invalid_english_audio_reference';
  }
  if (context.module === 'listening') {
    const path = context.audioStoragePath!;
    const slash = path.lastIndexOf('/');
    const { data, error } = await supabaseAdmin.storage
      .from(ENGLISH_AUDIO_BUCKET)
      .list(path.slice(0, slash), { limit: 10, search: path.slice(slash + 1) });
    if (error || !(data ?? []).some((item) => item.name === path.slice(slash + 1))) {
      return 'english_audio_not_uploaded';
    }
  }
  return null;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function sevenDaysAgoISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 6); // 7-day window inclusive of today
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

// Seven day-buckets ending today, oldest first, all zeroed. Shared by the
// empty-group branch and buildWeeklyTrend so the trend array is always the
// same 7-length shape the chart expects.
function emptyWeeklyTrend(): Array<{ day: string; count: number; accuracy: number }> {
  const days: Array<{ day: string; count: number; accuracy: number }> = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    days.push({ day: WEEKDAY_LABELS[d.getDay()], count: 0, accuracy: 0 });
  }
  return days;
}

function buildWeeklyTrend(
  results: { total_questions: number; correct_answers: number; completed_at: string }[]
): Array<{ day: string; count: number; accuracy: number }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // dayKey (YYYY-MM-DD) -> bucket index 0..6
  const indexByKey = new Map<string, number>();
  const buckets = emptyWeeklyTrend().map((b) => ({ ...b, correct: 0 }));
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    indexByKey.set(dayKey(d), 6 - i);
  }
  for (const r of results) {
    const idx = indexByKey.get(dayKey(new Date(r.completed_at)));
    if (idx === undefined) continue;
    buckets[idx].count += r.total_questions;
    buckets[idx].correct += r.correct_answers;
  }
  return buckets.map((b) => ({
    day: b.day,
    count: b.count,
    accuracy: b.count > 0 ? Math.round((b.correct / b.count) * 100) : 0,
  }));
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Derives B2BGroupStudent.totalSolved / accuracy / lastActive from
 * practice_results (group_students itself only stores mock_score — see
 * 0001_init.sql's comment on that table). Queried through the caller's
 * RLS-scoped client: practice_results grants teachers read access to their
 * own students' rows and superadmins read access to their center's rows
 * (0002_rls.sql practice_results_select_teacher / _superadmin), so no
 * extra route-level filtering is needed here.
 */
async function loadStudentStats(
  db: ReturnType<typeof supabaseForUser>,
  studentIds: string[]
): Promise<Map<string, StudentStats>> {
  const stats = new Map<string, StudentStats>();
  if (studentIds.length === 0) return stats;

  const { data, error } = await db
    .from('practice_results')
    .select('user_id, total_questions, correct_answers, completed_at')
    .in('user_id', studentIds);
  if (error) throw error;

  const byStudent = new Map<string, { total: number; correct: number; lastActive: string | null }>();
  for (const row of data ?? []) {
    const entry = byStudent.get(row.user_id) ?? { total: 0, correct: 0, lastActive: null as string | null };
    entry.total += row.total_questions;
    entry.correct += row.correct_answers;
    if (!entry.lastActive || row.completed_at > entry.lastActive) entry.lastActive = row.completed_at;
    byStudent.set(row.user_id, entry);
  }

  for (const id of studentIds) {
    const entry = byStudent.get(id);
    stats.set(id, {
      totalSolved: entry?.total ?? 0,
      accuracy: entry && entry.total > 0 ? Math.round((entry.correct / entry.total) * 100) : 0,
      lastActive: entry?.lastActive ?? 'Just added',
    });
  }
  return stats;
}

// ============================================================================
// B2B — Centers
// ============================================================================

// GET /api/superadmin/analytics — Auth: superadmin. Platform-wide usage
// analytics for the dashboard's graphs. Every field is a COUNT/SUM/AVG
// computed inside Postgres (superadmin_analytics_snapshot() —
// 0022_superadmin_analytics_snapshot_rpc.sql) — no student name, id, or
// individual record is ever included, by construction of the aggregate
// query itself, not by filtering afterward. Replaces the fully-fabricated
// literals SuperadminVisualAnalytics.tsx used to render.
b2bRouter.get('/superadmin/analytics', requireAuth, requireRole('superadmin'), async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin.rpc('superadmin_analytics_snapshot');
    if (error) throw error;
    res.json(data);
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/centers — Auth: superadmin. Cross-tenant listing.
//
// RLS's centers_select_own policy (0002_rls.sql) scopes even a superadmin's
// JWT to their own center row only — there is no policy that lets any
// authenticated role list every center. This endpoint's whole point is a
// cross-tenant listing, so it necessarily uses the service-role client;
// requireRole('superadmin') below is the only gate protecting it.
b2bRouter.get('/b2b/centers', requireAuth, requireRole('superadmin'), async (_req, res, next) => {
  try {
    const { data: centers, error } = await supabaseAdmin.from('centers').select('*').order('created_at', { ascending: false });
    if (error) throw error;

    const rows = (centers ?? []) as unknown as CenterRow[];
    const centerIds = rows.map((c) => c.id);

    const counts = new Map<string, { teachers: number; students: number }>();
    if (centerIds.length > 0) {
      const { data: profileRows, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('center_id, role')
        .in('center_id', centerIds)
        .in('role', ['teacher', 'center_admin', 'student']);
      if (profileError) throw profileError;
      for (const p of profileRows ?? []) {
        const key = p.center_id as string;
        const entry = counts.get(key) ?? { teachers: 0, students: 0 };
        if (p.role === 'teacher' || p.role === 'center_admin') entry.teachers += 1;
        else if (p.role === 'student') entry.students += 1;
        counts.set(key, entry);
      }
    }

    // Tier per center. SuperadminCenterManagement renders a tier badge, the
    // RPS figure and an overage warning off `center.tier`, but this endpoint
    // never sent one — so every one of those silently rendered its fallback
    // and the overage warning could never appear.
    const tiersByCenter = new Map<string, ReturnType<typeof mapTierRow>>();
    if (centerIds.length > 0) {
      const { data: tierRows, error: tierListError } = await supabaseAdmin
        .from('center_subscription_tiers')
        .select('*')
        .in('center_id', centerIds);
      if (tierListError) throw tierListError;
      for (const t of tierRows ?? []) {
        tiersByCenter.set(t.center_id, mapTierRow(t));
      }
    }

    res.json({
      items: rows.map((row) => ({
        ...mapCenterRowToB2BCenter(row, counts.get(row.id)?.teachers ?? 0, counts.get(row.id)?.students ?? 0),
        tier: tiersByCenter.get(row.id),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/b2b/centers — Auth: superadmin. Mirrors addB2BCenter(...).
//
// Center creation has zero RLS insert policy for `authenticated` by design
// (0002_rls.sql: a superadmin JWT is already scoped to one center, so it has
// nothing to "create under" — provisioning brand-new tenants is a
// service-role/platform-admin operation). Service role is therefore the
// only client that can perform this write; requireRole above is the sole
// application-level gate.
//
// Requires tier selection (starter|professional|enterprise) and optional customPlan
// for enterprise tier. Enforces resource limits: max_students_allowed, max_teachers_allowed,
// storage_limit_gb, api_rps_limit, etc. — all exactly as specified in the tier.
b2bRouter.post('/b2b/centers', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { centerName, city, contactPhone, telegramAdmin, tier, customPlan } = req.body ?? {};
    if (typeof centerName !== 'string' || !centerName.trim()) {
      res.status(400).json({ error: 'invalid_center_name' });
      return;
    }
    if (typeof city !== 'string' || !city.trim()) {
      res.status(400).json({ error: 'invalid_city' });
      return;
    }

    // Validate tier selection
    const validTiers = ['starter', 'professional', 'enterprise'];
    if (typeof tier !== 'string' || !validTiers.includes(tier)) {
      res.status(400).json({ error: 'invalid_tier', message: 'tier must be starter, professional, or enterprise' });
      return;
    }

    // For enterprise tier, validate custom plan if provided
    let tierConfig: {
      tier: Database['public']['Enums']['center_tier'];
      max_students_allowed: number;
      max_teachers_allowed: number;
      storage_limit_gb: number;
      api_rps_limit: number;
      concurrent_request_limit: number;
      can_bulk_upload: boolean;
      can_schedule_reports: boolean;
      can_api_access: boolean;
      max_api_tokens: number;
    };

    if (tier === 'enterprise' && customPlan) {
      // Allow custom limits for enterprise
      const cp = customPlan as Record<string, unknown>;
      tierConfig = {
        tier: 'enterprise',
        max_students_allowed: Math.max(100, parseInt(String(cp.maxStudents)) || 999999),
        max_teachers_allowed: Math.max(5, parseInt(String(cp.maxTeachers)) || 999999),
        storage_limit_gb: Math.max(10, parseInt(String(cp.storageLimitGb)) || 1000),
        api_rps_limit: Math.max(10, parseInt(String(cp.apiRpsLimit)) || 100),
        concurrent_request_limit: Math.max(50, parseInt(String(cp.concurrentLimit)) || 1000),
        can_bulk_upload: true,
        can_schedule_reports: true,
        can_api_access: true,
        max_api_tokens: Math.max(5, parseInt(String(cp.maxApiTokens)) || 10),
      };
    } else if (tier === 'starter') {
      tierConfig = {
        tier: 'starter',
        max_students_allowed: 100,
        max_teachers_allowed: 5,
        storage_limit_gb: 10,
        api_rps_limit: 10,
        concurrent_request_limit: 50,
        can_bulk_upload: false,
        can_schedule_reports: false,
        can_api_access: false,
        max_api_tokens: 0,
      };
    } else if (tier === 'professional') {
      tierConfig = {
        tier: 'professional',
        max_students_allowed: 500,
        max_teachers_allowed: 15,
        storage_limit_gb: 100,
        api_rps_limit: 50,
        concurrent_request_limit: 500,
        can_bulk_upload: true,
        can_schedule_reports: true,
        can_api_access: true,
        max_api_tokens: 3,
      };
    } else {
      res.status(400).json({ error: 'invalid_tier_config' });
      return;
    }

    // Create center
    const { data: centerData, error: centerError } = await supabaseAdmin
      .from('centers')
      .insert({
        name: centerName.trim(),
        city: city.trim(),
        status: 'active',
        contact_phone: typeof contactPhone === 'string' ? contactPhone : null,
        telegram_admin: typeof telegramAdmin === 'string' ? telegramAdmin : null,
      })
      .select('*')
      .single();
    if (centerError) throw centerError;

    const centerRow = centerData as unknown as CenterRow;

    // Update tier with custom config (the trigger will have already created a default Starter tier)
    const { error: tierError } = await supabaseAdmin
      .from('center_subscription_tiers')
      .update({
        tier: tierConfig.tier,
        max_students_allowed: tierConfig.max_students_allowed,
        max_teachers_allowed: tierConfig.max_teachers_allowed,
        storage_limit_gb: tierConfig.storage_limit_gb,
        api_rps_limit: tierConfig.api_rps_limit,
        concurrent_request_limit: tierConfig.concurrent_request_limit,
        can_bulk_upload: tierConfig.can_bulk_upload,
        can_schedule_reports: tierConfig.can_schedule_reports,
        can_api_access: tierConfig.can_api_access,
        max_api_tokens: tierConfig.max_api_tokens,
      })
      .eq('center_id', centerRow.id);
    if (tierError) throw tierError;

    res.status(201).json(mapCenterRowToB2BCenter(centerRow, 0, 0));
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/centers/:id — Auth: superadmin, or teacher/student whose own
// centerId === :id.
b2bRouter.get('/b2b/centers/:id', requireAuth, async (req, res, next) => {
  try {
    const db = userClient(req);
    // RLS's centers_select_own policy already restricts every role to the
    // caller's own center_id (0002_rls.sql) — a request for a foreign
    // center resolves to zero rows here, which becomes a 404 below. That
    // naturally implements "cross-center access returns 404, not 403"
    // without the route needing to distinguish "doesn't exist" from "not
    // yours" itself.
    const { data, error } = await db.from('centers').select('*').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const row = data as unknown as CenterRow;
    // Counts are derived stats, not exposed by any RLS-scoped policy on
    // `profiles` for a non-owning caller shape (a student's own profile
    // read doesn't help here); the service-role client is used for the two
    // count-only reads below purely as an aggregate query, gated by the
    // RLS-authorized center lookup that already happened above.
    const [{ count: teacherCount, error: teacherError }, { count: studentCount, error: studentError }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', row.id).in('role', ['teacher', 'center_admin']),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', row.id).eq('role', 'student'),
    ]);
    if (teacherError) throw teacherError;
    if (studentError) throw studentError;

    res.json(mapCenterRowToB2BCenter(row, teacherCount ?? 0, studentCount ?? 0));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/b2b/centers/:id — Auth: platform superadmin only. Business
// profile (name/city/contact/status) — deliberately NOT exposed to
// center_admin, who manages their team/content but not the center's
// contractual relationship with the platform.
b2bRouter.patch('/b2b/centers/:id', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const patch: TableUpdate<'centers'> = {};
    if ('centerName' in body) {
      if (typeof body.centerName !== 'string' || !body.centerName.trim()) {
        res.status(400).json({ error: 'invalid_center_name' });
        return;
      }
      patch.name = body.centerName.trim();
    }
    if ('city' in body) {
      if (typeof body.city !== 'string' || !body.city.trim()) {
        res.status(400).json({ error: 'invalid_city' });
        return;
      }
      patch.city = body.city.trim();
    }
    if ('contactPhone' in body) patch.contact_phone = typeof body.contactPhone === 'string' ? body.contactPhone : null;
    if ('telegramAdmin' in body) patch.telegram_admin = typeof body.telegramAdmin === 'string' ? body.telegramAdmin : null;
    if ('status' in body) {
      if (body.status !== 'active' && body.status !== 'pending' && body.status !== 'suspended') {
        res.status(400).json({ error: 'invalid_status' });
        return;
      }
      patch.status = body.status;
    }

    const { data, error } = await supabaseAdmin.from('centers').update(patch).eq('id', req.params.id).select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const row = data as unknown as CenterRow;

    // Suspending a center has to end its members' sessions, exactly as
    // suspending an individual account does (see the student/teacher suspend
    // handlers below). Without this, assertAccountActive on /refresh is the
    // only thing standing between a suspended center and a live session.
    // Deliberately awaited before responding and not swallowed: a superadmin
    // must not see "suspended" while sessions are still minting tokens.
    if (patch.status === 'suspended') {
      await revokeAllCenterSessions(row.id);
    }

    const [{ count: teacherCount }, { count: studentCount }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', row.id).in('role', ['teacher', 'center_admin']),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', row.id).eq('role', 'student'),
    ]);

    res.json(mapCenterRowToB2BCenter(row, teacherCount ?? 0, studentCount ?? 0));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/b2b/centers/:id — Auth: platform superadmin only. Blocked if
// the center still has any teacher/student/center_admin members, so
// deleting a center can never silently orphan real accounts/data.
b2bRouter.delete('/b2b/centers/:id', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { count, error: countError } = await supabaseAdmin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('center_id', req.params.id);
    if (countError) throw countError;
    if ((count ?? 0) > 0) {
      res.status(409).json({ error: 'center_has_members' });
      return;
    }

    const { data: deleted, error } = await supabaseAdmin.from('centers').delete().eq('id', req.params.id).select('id');
    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/centers/:id/tier — Auth: superadmin, or center_admin/teacher of that center.
// Returns tier info + resource usage (students, teachers, storage, API quota).
b2bRouter.get('/b2b/centers/:id/tier', requireAuth, async (req, res, next) => {
  try {
    const db = userClient(req);
    const centerId = req.params.id;

    // Verify user has access to this center (RLS will handle it below)
    const { data: center, error: centerError } = await db.from('centers').select('*').eq('id', centerId).maybeSingle();
    if (centerError) throw centerError;
    if (!center) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    // Get tier info (RLS will enforce access — teachers/center_admin can only see their own center's tier)
    const { data: tierData, error: tierError } = await db
      .from('center_subscription_tiers')
      .select('*')
      .eq('center_id', centerId)
      .single();
    if (tierError) throw tierError;
    if (!tierData) {
      res.status(404).json({ error: 'tier_not_found' });
      return;
    }

    // Get resource usage counts
    const [{ count: teacherCount }, { count: studentCount }, { count: groupCount }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', centerId).in('role', ['teacher', 'center_admin']),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', centerId).eq('role', 'student'),
      supabaseAdmin.from('groups').select('id', { count: 'exact', head: true }).eq('center_id', centerId),
    ]);

    res.json({
      tier: tierData,
      usage: {
        teachers: teacherCount ?? 0,
        students: studentCount ?? 0,
        groups: groupCount ?? 0,
        storageGb: tierData?.storage_used_gb ?? 0,
      },
      limits: {
        maxTeachers: tierData?.max_teachers_allowed,
        maxStudents: tierData?.max_students_allowed,
        maxStorageGb: tierData?.storage_limit_gb,
        apiRpsLimit: tierData?.api_rps_limit,
        concurrentLimit: tierData?.concurrent_request_limit,
      },
      features: {
        bulkUpload: tierData?.can_bulk_upload,
        scheduleReports: tierData?.can_schedule_reports,
        apiAccess: tierData?.can_api_access,
        maxApiTokens: tierData?.max_api_tokens,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/tier — Auth: teacher/center_admin. Returns THEIR OWN center's tier info.
// Convenience endpoint for teacher/center_admin dashboards (no need to know center_id).
// Path is relative to the router's '/api' mount point (see app.ts) — spelling
// it '/api/b2b/tier' here resolved to '/api/api/b2b/tier' and 404'd every caller.
b2bRouter.get('/b2b/tier', requireAuth, requireRole('teacher', 'center_admin'), async (req, res, next) => {
  try {
    const db = userClient(req);

    // Get user's profile to find their center
    const { data: profile, error: profileError } = await db.from('profiles').select('center_id').eq('id', req.user!.id).single();
    if (profileError) throw profileError;
    if (!profile?.center_id) {
      res.status(403).json({ error: 'not_in_center' });
      return;
    }

    // Get tier info for this user's center (RLS already enforced by the policy above)
    const { data: tierData, error: tierError } = await db
      .from('center_subscription_tiers')
      .select('*')
      .eq('center_id', profile.center_id)
      .single();
    if (tierError) throw tierError;
    if (!tierData) {
      res.status(404).json({ error: 'tier_not_found' });
      return;
    }

    // Get resource usage
    const [{ count: teacherCount }, { count: studentCount }, { count: groupCount }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', profile.center_id).in('role', ['teacher', 'center_admin']),
      supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).eq('center_id', profile.center_id).eq('role', 'student'),
      supabaseAdmin.from('groups').select('id', { count: 'exact', head: true }).eq('center_id', profile.center_id),
    ]);

    res.json({
      centerId: profile.center_id,
      tier: tierData,
      usage: {
        teachers: teacherCount ?? 0,
        students: studentCount ?? 0,
        groups: groupCount ?? 0,
        storageGb: tierData?.storage_used_gb ?? 0,
      },
      limits: {
        maxTeachers: tierData?.max_teachers_allowed,
        maxStudents: tierData?.max_students_allowed,
        maxStorageGb: tierData?.storage_limit_gb,
        apiRpsLimit: tierData?.api_rps_limit,
        concurrentLimit: tierData?.concurrent_request_limit,
      },
      features: {
        bulkUpload: tierData?.can_bulk_upload,
        scheduleReports: tierData?.can_schedule_reports,
        apiAccess: tierData?.can_api_access,
        maxApiTokens: tierData?.max_api_tokens,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/b2b/centers/:id/tier — Auth: superadmin only. Update tier or custom plan.
// Allows upgrading/downgrading and customizing enterprise tier limits.
b2bRouter.patch('/b2b/centers/:id/tier', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { tier, customPlan } = req.body ?? {};

    if (tier && typeof tier === 'string' && !['starter', 'professional', 'enterprise'].includes(tier)) {
      res.status(400).json({ error: 'invalid_tier' });
      return;
    }

    const tierConfig: TableUpdate<'center_subscription_tiers'> = {};

    if (tier === 'starter') {
      Object.assign(tierConfig, {
        tier: 'starter',
        max_students_allowed: 100,
        max_teachers_allowed: 5,
        storage_limit_gb: 10,
        api_rps_limit: 10,
        concurrent_request_limit: 50,
        can_bulk_upload: false,
        can_schedule_reports: false,
        can_api_access: false,
        max_api_tokens: 0,
      });
    } else if (tier === 'professional') {
      Object.assign(tierConfig, {
        tier: 'professional',
        max_students_allowed: 500,
        max_teachers_allowed: 15,
        storage_limit_gb: 100,
        api_rps_limit: 50,
        concurrent_request_limit: 500,
        can_bulk_upload: true,
        can_schedule_reports: true,
        can_api_access: true,
        max_api_tokens: 3,
      });
    } else if (tier === 'enterprise' && customPlan) {
      const cp = customPlan as Record<string, unknown>;
      Object.assign(tierConfig, {
        tier: 'enterprise',
        max_students_allowed: Math.max(100, parseInt(String(cp.maxStudents)) || 999999),
        max_teachers_allowed: Math.max(5, parseInt(String(cp.maxTeachers)) || 999999),
        storage_limit_gb: Math.max(10, parseInt(String(cp.storageLimitGb)) || 1000),
        api_rps_limit: Math.max(10, parseInt(String(cp.apiRpsLimit)) || 100),
        concurrent_request_limit: Math.max(50, parseInt(String(cp.concurrentLimit)) || 1000),
        can_bulk_upload: true,
        can_schedule_reports: true,
        can_api_access: true,
        max_api_tokens: Math.max(5, parseInt(String(cp.maxApiTokens)) || 10),
      });
    } else if (tier === 'enterprise') {
      Object.assign(tierConfig, {
        tier: 'enterprise',
        max_students_allowed: 999999,
        max_teachers_allowed: 999999,
        storage_limit_gb: 1000,
        api_rps_limit: 100,
        concurrent_request_limit: 1000,
        can_bulk_upload: true,
        can_schedule_reports: true,
        can_api_access: true,
        max_api_tokens: 10,
      });
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('center_subscription_tiers')
      .update(tierConfig)
      .eq('center_id', req.params.id)
      .select('*')
      .single();
    if (updateError) throw updateError;
    if (!updated) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// B2B — Groups
// ============================================================================

// GET /api/b2b/groups — Auth: teacher/superadmin. Mirrors b2bGroups.
b2bRouter.get('/b2b/groups', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    // groups_select (0002_rls.sql) already gives a teacher only groups
    // where teacher_id = auth.uid(), and a superadmin every group in
    // auth_center_id() — exactly the split the endpoint doc asks for — so
    // no extra role branching is needed in the query itself.
    const { data, error } = await db.from('groups').select(GROUP_SELECT).order('created_at', { ascending: false });
    if (error) throw error;

    const rows = (data ?? []) as unknown as GroupRow[];
    const studentIds = Array.from(new Set(rows.flatMap((g) => (g.group_students ?? []).map((gs) => gs.student_id))));
    const stats = await loadStudentStats(db, studentIds);

    res.json({ items: rows.map((row) => mapGroupRowToB2BGroup(row, stats)) });
  } catch (err) {
    next(err);
  }
});

// POST /api/b2b/groups — Auth: teacher/superadmin. Mirrors
// createB2BGroup(name, subjectId).
b2bRouter.post('/b2b/groups', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const { name, subjectId } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'invalid_name' });
      return;
    }
    if (!isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (!req.user!.centerId) {
      res.status(400).json({ error: 'no_center' });
      return;
    }

    const db = userClient(req);
    // AppContext.createB2BGroup has no separate teacherId parameter — the
    // caller always becomes the owning teacher, superadmin included. This
    // also satisfies groups_insert's `teacher_id = auth.uid()` branch for
    // teacher callers; for superadmin callers the policy only requires
    // center_id = auth_center_id(), which stamping teacher_id = caller
    // still satisfies.
    const { data, error } = await db
      .from('groups')
      .insert({ name: name.trim(), subject_id: subjectId, teacher_id: req.user!.id, center_id: req.user!.centerId })
      .select(GROUP_SELECT)
      .single();
    if (error) throw error;

    res.status(201).json(mapGroupRowToB2BGroup(data as unknown as GroupRow, new Map()));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/b2b/groups/:groupId — rename. RLS-scoped (groups_update:
// owning teacher or center_admin/superadmin) is the whole gate.
b2bRouter.patch('/b2b/groups/:groupId', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const { name } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'invalid_name' });
      return;
    }

    const db = userClient(req);
    const { data, error } = await db.from('groups').update({ name: name.trim() }).eq('id', req.params.groupId).select(GROUP_SELECT).maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const row = data as unknown as GroupRow;
    const stats = await loadStudentStats(db, (row.group_students ?? []).map((gs) => gs.student_id));
    res.json(mapGroupRowToB2BGroup(row, stats));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/b2b/groups/:groupId — RLS-scoped (groups_delete). Cascades to
// group_students/homework_assignment_groups via FK ON DELETE CASCADE.
b2bRouter.delete('/b2b/groups/:groupId', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    const { data: deleted, error } = await db.from('groups').delete().eq('id', req.params.groupId).select('id');
    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/groups/:groupId — not in API_CONTRACT.md's B2B section
// explicitly, but requested by the migration task ("Groups: ... get-by-id")
// as a natural CRUD completion, same spirit as the documented-but-deferred
// DELETE /students/:studentId route below.
b2bRouter.get('/b2b/groups/:groupId', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    const { data, error } = await db.from('groups').select(GROUP_SELECT).eq('id', req.params.groupId).maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const row = data as unknown as GroupRow;
    const stats = await loadStudentStats(db, (row.group_students ?? []).map((gs) => gs.student_id));
    res.json(mapGroupRowToB2BGroup(row, stats));
  } catch (err) {
    next(err);
  }
});

// POST /api/b2b/groups/:groupId/cover — multipart upload of a group cover
// photo for the Classroom-style tile grid. RLS-scoped existence/ownership
// check first (same 404-not-403 pattern as everywhere else in this file),
// then a service-role Storage upload — same reasoning as
// telegramAvatar.ts's avatar upload: the client never sees a service-role
// key, only the resulting public URL.
b2bRouter.post(
  '/b2b/groups/:groupId/cover',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  groupCoverUpload.single('cover'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'missing_file' });
        return;
      }

      const db = userClient(req);
      const { data: group, error: groupError } = await db.from('groups').select('id').eq('id', req.params.groupId).maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const ext = req.file.mimetype === 'image/png' ? 'png' : req.file.mimetype === 'image/webp' ? 'webp' : 'jpg';
      const storagePath = `${req.params.groupId}.${ext}`;
      const { error: uploadError } = await supabaseAdmin.storage
        .from('group-covers')
        .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabaseAdmin.storage.from('group-covers').getPublicUrl(storagePath);
      const coverImageUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

      const { error: updateError } = await db.from('groups').update({ cover_image_url: coverImageUrl }).eq('id', req.params.groupId);
      if (updateError) throw updateError;

      res.json({ coverImageUrl });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Group Students
// ============================================================================

// GET /api/b2b/groups/:groupId/students — not documented explicitly in
// API_CONTRACT.md (B2BGroup.students is embedded in GET /b2b/groups), but
// requested by the migration task as a standalone roster read.
b2bRouter.get(
  '/b2b/groups/:groupId/students',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      // RLS-scoped existence check first: a foreign-center/foreign-teacher
      // group id resolves to zero rows, surfaced as 404 per the
      // tenant-isolation convention.
      const { data: group, error: groupError } = await db.from('groups').select('id').eq('id', req.params.groupId).maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data, error } = await db
        .from('group_students')
        .select(GROUP_STUDENT_SELECT)
        .eq('group_id', req.params.groupId)
        .order('joined_at', { ascending: true });
      if (error) throw error;

      const rows = (data ?? []) as unknown as GroupStudentJoinRow[];
      const stats = await loadStudentStats(db, rows.map((r) => r.student_id));
      res.json({ items: rows.map((r) => mapGroupStudentJoinToB2BGroupStudent(r, stats.get(r.student_id))) });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/b2b/groups/:groupId/students — Auth: teacher/superadmin.
// Mirrors addStudentToGroup(groupId, phoneNumber, name, telegramUsername).
b2bRouter.post(
  '/b2b/groups/:groupId/students',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { phoneNumber, name, telegramUsername } = req.body ?? {};
      if (typeof phoneNumber !== 'string' || !phoneNumber.trim()) {
        res.status(400).json({ error: 'invalid_phone_number' });
        return;
      }
      if (!req.user!.centerId) {
        res.status(400).json({ error: 'no_center' });
        return;
      }

      const db = userClient(req);
      // RLS-scoped existence + ownership check, same 404-not-403 pattern as
      // every other cross-center lookup in this file.
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id, center_id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // Canonical +<cc><subscriber> form; null means it isn't a usable
      // number at all, which must be rejected rather than stored as null.
      const formattedPhone = normalizePhone(phoneNumber);
      if (!formattedPhone) {
        res.status(400).json({ error: 'invalid_phone_number' });
        return;
      }

      // The capacity check and every seat-consuming write happen inside one
      // Postgres transaction. Locking the center tier row removes the
      // check-then-write race across concurrent server processes; a
      // transaction advisory lock also prevents the same phone being linked
      // to two centers concurrently.
      const { data: allocation, error: allocationError } = await supabaseAdmin
        .rpc('b2b_add_student_to_group_atomic', {
          p_group_id: req.params.groupId,
          p_phone_number: formattedPhone,
          p_name: typeof name === 'string' ? name : 'Student',
          p_telegram_username: typeof telegramUsername === 'string' ? telegramUsername : null,
          p_placeholder_telegram_id: -(Date.now() * 1000 + Math.floor(Math.random() * 1000)),
          p_require_bulk_upload: false,
        })
        .single();
      if (allocationError) throw allocationError;

      if (allocation.status === 'student_in_another_center' || allocation.status === 'profile_is_not_student') {
        res.status(409).json({ error: allocation.status });
        return;
      }
      if (allocation.status === 'already_in_group') {
        res.status(409).json({ error: 'already_in_group' });
        return;
      }
      if (allocation.status === 'tier_limit_exceeded') {
        res.status(429).json({ error: 'tier_limit_exceeded' });
        return;
      }
      if (allocation.status !== 'ok' || !allocation.profile_id || !allocation.group_student_id) {
        throw new Error(`Unexpected student allocation status: ${allocation.status}`);
      }

      const studentId = allocation.profile_id;
      const { data: inserted, error: insertedError } = await db
        .from('group_students')
        .select(GROUP_STUDENT_SELECT)
        .eq('id', allocation.group_student_id)
        .single();
      if (insertedError) throw insertedError;

      if (allocation.first_overage) {
        await notifyCenterAdmins(group.center_id, `O'quvchi limitiga yetildi`, `Qo'shimcha o'quvchilar overage hisobiga qo'shilmoqda. Iltimos, paketni yangilang.`);
      }

      // Fire-and-forget on purpose: notifyUsers never throws, and a Telegram
      // outage must not fail an add that already succeeded in the DB.
      const { data: groupInfo } = await supabaseAdmin
        .from('groups')
        .select('name, centers:center_id(name)')
        .eq('id', req.params.groupId)
        .maybeSingle();
      const groupName = (groupInfo as { name?: string } | null)?.name ?? 'guruh';
      const centerLabel = (groupInfo as { centers?: { name?: string } } | null)?.centers?.name ?? '';
      await notifyUsers({
        userIds: [studentId],
        title: 'Siz guruhga qo\'shildingiz',
        message: `Siz "${groupName}" guruhiga qo'shildingiz.`,
        type: 'b2b',
        telegramText:
          `🎓 Siz "${groupName}" guruhiga qo'shildingiz${centerLabel ? ` (${centerLabel})` : ''}.\n\n` +
          `Endi "Kurslaringiz" bo'limida guruhingizni va "Uy vazifa" bo'limida topshiriqlaringizni ko'rishingiz mumkin.`,
      });

      res.status(201).json(mapGroupStudentJoinToB2BGroupStudent(inserted as unknown as GroupStudentJoinRow));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/b2b/groups/:groupId/students/:studentId — Auth:
// teacher/superadmin. Not present in current AppContext; included per
// API_CONTRACT.md for CRUD completeness. :studentId is the profile id exposed
// as B2BGroupStudent.id by the public mapper.
b2bRouter.delete(
  '/b2b/groups/:groupId/students/:studentId',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data, error } = await db
        .from('group_students')
        .delete()
        .eq('group_id', req.params.groupId)
        .eq('student_id', req.params.studentId)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/b2b/groups/:groupId/students/:studentId/reassign — Auth:
// teacher/superadmin. Reassign a student to a different group in the same center.
// :studentId is the profile id exposed as B2BGroupStudent.id.
// Body: { newGroupId }
b2bRouter.patch(
  '/b2b/groups/:groupId/students/:studentId/reassign',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { newGroupId } = req.body ?? {};
      if (typeof newGroupId !== 'string' || !newGroupId) {
        res.status(400).json({ error: 'invalid_new_group_id' });
        return;
      }

      const db = userClient(req);

      // Verify the current group exists and belongs to this teacher/center
      const { data: currentGroup, error: currentGroupError } = await db
        .from('groups')
        .select('id, center_id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (currentGroupError) throw currentGroupError;
      if (!currentGroup) {
        res.status(404).json({ error: 'source_group_not_found' });
        return;
      }

      // Verify the new group exists and belongs to the same center
      const { data: newGroup, error: newGroupError } = await db
        .from('groups')
        .select('id, center_id')
        .eq('id', newGroupId)
        .maybeSingle();
      if (newGroupError) throw newGroupError;
      if (!newGroup) {
        res.status(404).json({ error: 'destination_group_not_found' });
        return;
      }

      // Both groups must be in the same center
      if (currentGroup.center_id !== newGroup.center_id) {
        res.status(409).json({ error: 'groups_different_centers' });
        return;
      }

      // Get the group_students row to verify it exists
      const { data: groupStudent, error: gsError } = await db
        .from('group_students')
        .select('id, student_id, group_id, joined_at')
        .eq('group_id', req.params.groupId)
        .eq('student_id', req.params.studentId)
        .maybeSingle();
      if (gsError) throw gsError;
      if (!groupStudent) {
        res.status(404).json({ error: 'student_not_found' });
        return;
      }

      // Check if student already exists in destination group
      const { data: existingInNew, error: checkError } = await db
        .from('group_students')
        .select('id')
        .eq('group_id', newGroupId)
        .eq('student_id', groupStudent.student_id)
        .maybeSingle();
      if (checkError) throw checkError;
      if (existingInNew) {
        res.status(409).json({ error: 'already_in_group' });
        return;
      }

      // Update the group_students row to point to new group
      // Keep joined_at and other metadata intact
      const { data: updated, error: updateError } = await db
        .from('group_students')
        .update({ group_id: newGroupId })
        .eq('id', groupStudent.id)
        .select(GROUP_STUDENT_SELECT)
        .single();
      if (updateError) throw updateError;

      const stats = await loadStudentStats(db, [groupStudent.student_id]);
      res.json(mapGroupStudentJoinToB2BGroupStudent(updated as unknown as GroupStudentJoinRow, stats.get(groupStudent.student_id)));
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Bulk Student Import (Feature #1)
// ============================================================================

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 }, // 1MB max
  fileFilter: (_req, file, cb) => {
    cb(null, file.mimetype === 'text/csv' || file.mimetype === 'application/vnd.ms-excel');
  },
});

// Simple CSV parser: phone_number,first_name,last_name
function parseStudentCSV(csvText: string): Array<{ phoneNumber: string; firstName: string; lastName: string; error?: string }> {
  const lines = csvText.split('\n').filter((line) => line.trim());
  const rows: Array<{ phoneNumber: string; firstName: string; lastName: string; error?: string }> = [];

  // Skip header if present (phone_number,first_name,last_name)
  let startIdx = 0;
  if (lines.length > 0 && lines[0].toLowerCase().includes('phone')) {
    startIdx = 1;
  }

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const parts = line.split(',').map((p) => p.trim().replace(/^["']|["']$/g, ''));
    if (parts.length < 1) continue;

    const phoneNumber = parts[0];
    const firstName = parts[1] || '';
    const lastName = parts[2] || '';

    if (!phoneNumber) {
      rows.push({ phoneNumber: '', firstName, lastName, error: 'missing_phone' });
      continue;
    }

    rows.push({ phoneNumber, firstName, lastName });
  }

  return rows;
}

function isValidUzbekPhone(phone: string): boolean {
  // Accept formats: 900000000, +998900000000, +998 90 000 00 00, etc.
  const digits = phone.replace(/\D/g, '');
  return digits.length === 9 || (digits.length === 12 && digits.startsWith('998'));
}

// POST /api/b2b/groups/:groupId/students/bulk-import — CSV upload
b2bRouter.post(
  '/b2b/groups/:groupId/students/bulk-import',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  csvUpload.single('csv'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'missing_file' });
        return;
      }

      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id, center_id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: tierData, error: tierError } = await supabaseAdmin
        .from('center_subscription_tiers')
        .select('can_bulk_upload')
        .eq('center_id', group.center_id)
        .single();
      if (tierError) throw tierError;
      if (!tierData.can_bulk_upload) {
        res.status(403).json({ error: 'bulk_upload_not_available' });
        return;
      }
      const csvText = req.file.buffer.toString('utf-8');
      const rows = parseStudentCSV(csvText);

      const results = {
        successful: 0,
        failed: 0,
        errors: [] as Array<{ row: number; reason: string; phone?: string }>,
      };

      const phoneSet = new Set<string>();
      const toInsert: Array<{ phoneNumber: string; firstName: string; lastName: string; rowNumber: number }> = [];
      const addedStudentIds: string[] = [];
      let firstOverageReached = false;

      // Validation pass
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNum = i + 2; // +2 because rows are 0-indexed but CSV is 1-indexed + header

        if (row.error === 'missing_phone') {
          results.failed++;
          results.errors.push({ row: rowNum, reason: 'missing_phone_number' });
          continue;
        }

        if (!isValidUzbekPhone(row.phoneNumber)) {
          results.failed++;
          results.errors.push({ row: rowNum, reason: 'invalid_phone_format', phone: row.phoneNumber });
          continue;
        }

        // Check for duplicates in this CSV — on the canonical form, so the
        // same person written two ways ("+998900000000" and "998900000000")
        // is caught here rather than failing later against the DB's
        // unique-phone index.
        const canonical = normalizePhone(row.phoneNumber);
        if (!canonical) {
          results.failed++;
          results.errors.push({ row: rowNum, reason: 'invalid_phone_format', phone: row.phoneNumber });
          continue;
        }
        if (phoneSet.has(canonical)) {
          results.failed++;
          results.errors.push({ row: rowNum, reason: 'duplicate_in_csv', phone: row.phoneNumber });
          continue;
        }

        phoneSet.add(canonical);
        toInsert.push({ ...row, rowNumber: rowNum });
      }

      // Insert pass: for each valid row, find-or-create profile and add to group
      for (let i = 0; i < toInsert.length; i++) {
        const row = toInsert[i];
        const formattedPhone = normalizePhone(row.phoneNumber);
        const name = `${row.firstName} ${row.lastName}`.trim() || 'Student';
        if (!formattedPhone) {
          // Unreachable given the validation pass above, but a null here
          // would insert a phone-less profile rather than failing the row.
          results.failed++;
          results.errors.push({ row: row.rowNumber, reason: 'invalid_phone_format', phone: row.phoneNumber });
          continue;
        }

        try {
          const { data: allocation, error: allocationError } = await supabaseAdmin
            .rpc('b2b_add_student_to_group_atomic', {
              p_group_id: req.params.groupId,
              p_phone_number: formattedPhone,
              p_name: name,
              p_telegram_username: null,
              p_placeholder_telegram_id: -(Date.now() * 1000 + Math.floor(Math.random() * 1000)),
              p_require_bulk_upload: true,
            })
            .single();
          if (allocationError) throw allocationError;

          if (allocation.status !== 'ok' || !allocation.profile_id) {
            const expectedStatuses = new Set([
              'student_in_another_center',
              'profile_is_not_student',
              'tier_limit_exceeded',
              'already_in_group',
              'bulk_upload_not_available',
            ]);
            const reason = expectedStatuses.has(allocation.status) ? allocation.status : 'insert_error';
            results.failed++;
            results.errors.push({ row: row.rowNumber, reason, phone: row.phoneNumber });
            continue;
          }

          results.successful++;
          addedStudentIds.push(allocation.profile_id);
          firstOverageReached ||= allocation.first_overage;
        } catch {
          results.failed++;
          results.errors.push({ row: row.rowNumber, reason: 'insert_error', phone: row.phoneNumber });
        }
      }

      if (firstOverageReached) {
        await notifyCenterAdmins(group.center_id, `O'quvchi limitiga yetildi`, `CSV import overage limitidan foydalandi. Iltimos, paketni yangilang.`);
      }

      // One batched notification pass for everyone actually added, same
      // in-app + Telegram delivery as the single-add route above.
      if (addedStudentIds.length > 0) {
        const { data: groupInfo } = await supabaseAdmin
          .from('groups')
          .select('name, centers:center_id(name)')
          .eq('id', req.params.groupId)
          .maybeSingle();
        const groupName = (groupInfo as { name?: string } | null)?.name ?? 'guruh';
        const centerLabel = (groupInfo as { centers?: { name?: string } } | null)?.centers?.name ?? '';
        await notifyUsers({
          userIds: addedStudentIds,
          title: 'Siz guruhga qo\'shildingiz',
          message: `Siz "${groupName}" guruhiga qo'shildingiz.`,
          type: 'b2b',
          telegramText:
            `🎓 Siz "${groupName}" guruhiga qo'shildingiz${centerLabel ? ` (${centerLabel})` : ''}.\n\n` +
            `Endi "Kurslaringiz" bo'limida guruhingizni va "Uy vazifa" bo'limida topshiriqlaringizni ko'rishingiz mumkin.`,
        });
      }

      res.json(results);
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Attendance Tracking (Feature #2)
// ============================================================================

// POST /api/b2b/groups/:groupId/sessions — schedule a class session
b2bRouter.post(
  '/b2b/groups/:groupId/sessions',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { scheduledAt } = req.body ?? {};
      if (typeof scheduledAt !== 'string') {
        res.status(400).json({ error: 'invalid_scheduled_at' });
        return;
      }

      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id, teacher_id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: session, error: insertError } = await db
        .from('group_class_sessions')
        .insert({
          group_id: req.params.groupId,
          teacher_id: req.user!.id,
          scheduled_at: scheduledAt,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;

      res.status(201).json({
        id: session.id,
        groupId: session.group_id,
        teacherId: session.teacher_id,
        scheduledAt: session.scheduled_at,
        heldAt: session.held_at,
        cancelledAt: session.cancelled_at,
        createdAt: session.created_at,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/groups/:groupId/sessions — list sessions for a group
b2bRouter.get(
  '/b2b/groups/:groupId/sessions',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: sessions, error } = await db
        .from('group_class_sessions')
        .select('*')
        .eq('group_id', req.params.groupId)
        .order('scheduled_at', { ascending: false });
      if (error) throw error;

      res.json({
        items: (sessions ?? []).map((s) => ({
          id: s.id,
          groupId: s.group_id,
          teacherId: s.teacher_id,
          scheduledAt: s.scheduled_at,
          heldAt: s.held_at,
          cancelledAt: s.cancelled_at,
          createdAt: s.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/b2b/groups/:groupId/sessions/:sessionId/attendance — mark attendance for a session
b2bRouter.patch(
  '/b2b/groups/:groupId/sessions/:sessionId/attendance',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { attendance } = req.body ?? {}; // { [studentId]: attended boolean }
      if (typeof attendance !== 'object' || !attendance || Array.isArray(attendance)) {
        res.status(400).json({ error: 'invalid_attendance' });
        return;
      }

      const db = userClient(req);

      // SECURITY: Verify group exists and belongs to user's center (RLS-scoped lookup)
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id, center_id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'group_not_found' });
        return;
      }

      // SECURITY: Verify session exists, belongs to this group, and is not cancelled.
      const { data: session, error: sessionError } = await db
        .from('group_class_sessions')
        .select('id, group_id, held_at, cancelled_at')
        .eq('id', req.params.sessionId)
        .eq('group_id', req.params.groupId)
        .maybeSingle();
      if (sessionError) throw sessionError;
      if (!session) {
        res.status(404).json({ error: 'session_not_found' });
        return;
      }
      if (session.cancelled_at) {
        res.status(409).json({ error: 'session_cancelled' });
        return;
      }

      // SECURITY: Verify all student IDs belong to this group before upserting attendance
      const studentIds = Object.keys(attendance);
      if (studentIds.length === 0 || studentIds.some((id) => typeof attendance[id] !== 'boolean')) {
        res.status(400).json({ error: 'invalid_attendance' });
        return;
      }
      const { data: groupMembers, error: membersError } = await db
        .from('group_students')
        .select('student_id')
        .eq('group_id', req.params.groupId)
        .in('student_id', studentIds);
      if (membersError) throw membersError;
      const validStudentIds = new Set(groupMembers?.map(m => m.student_id) ?? []);
      const invalidIds = studentIds.filter(id => !validStudentIds.has(id));
      if (invalidIds.length > 0) {
        res.status(400).json({ error: 'invalid_students', details: { invalidIds } });
        return;
      }

      // Upsert attendance records
      const records = studentIds.map((studentId) => ({
        session_id: req.params.sessionId,
        student_id: studentId,
        attended: Boolean(attendance[studentId]),
        marked_by: req.user!.id,
      }));

      const { error: upsertError } = await db
        .from('group_class_attendance')
        .upsert(records, { onConflict: 'session_id,student_id' });
      if (upsertError) throw upsertError;

      // A session becomes held only after every attendance row validates and
      // the atomic batch upsert succeeds.
      if (!session.held_at) {
        const { error: heldError } = await db
          .from('group_class_sessions')
          .update({ held_at: new Date().toISOString() })
          .eq('id', req.params.sessionId)
          .is('cancelled_at', null);
        if (heldError) throw heldError;
      }

      // Return attendance stats
      const { data: attendanceRecords } = await db
        .from('group_class_attendance')
        .select('attended')
        .eq('session_id', req.params.sessionId);

      const attended = (attendanceRecords ?? []).filter((a) => a.attended).length;
      const total = attendanceRecords?.length ?? 0;

      res.json({
        sessionId: req.params.sessionId,
        presentCount: attended,
        totalCount: total,
        percentage: total > 0 ? Math.round((attended / total) * 100) : 0,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Payment/Subscription Tracking (Feature #3)
// ============================================================================

// POST /api/b2b/groups/:groupId/subscriptions — add/renew a subscription
b2bRouter.post(
  '/b2b/groups/:groupId/subscriptions',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { studentId, amountPaid, expiresAt, renewalType, notes } = req.body ?? {};
      if (typeof studentId !== 'string') {
        res.status(400).json({ error: 'invalid_student_id' });
        return;
      }

      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // SECURITY: Verify student belongs to this group
      const { data: groupStudent, error: groupStudentError } = await db
        .from('group_students')
        .select('student_id')
        .eq('group_id', req.params.groupId)
        .eq('student_id', studentId)
        .maybeSingle();
      if (groupStudentError) throw groupStudentError;
      if (!groupStudent) {
        res.status(400).json({ error: 'student_not_in_group' });
        return;
      }

      const { data: subscription, error: insertError } = await db
        .from('subscriptions')
        .insert({
          group_id: req.params.groupId,
          student_id: studentId,
          status: 'active',
          amount_paid: typeof amountPaid === 'number' ? amountPaid : null,
          paid_at: new Date().toISOString(),
          expires_at: typeof expiresAt === 'string' ? expiresAt : null,
          renewal_type: typeof renewalType === 'string' ? renewalType : 'manual',
          notes: typeof notes === 'string' ? notes : null,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;

      res.status(201).json({
        id: subscription.id,
        groupId: subscription.group_id,
        studentId: subscription.student_id,
        status: subscription.status,
        amountPaid: subscription.amount_paid,
        paidAt: subscription.paid_at,
        expiresAt: subscription.expires_at,
        renewalType: subscription.renewal_type,
        notes: subscription.notes,
        createdAt: subscription.created_at,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/groups/:groupId/subscriptions — list subscriptions for a group
b2bRouter.get(
  '/b2b/groups/:groupId/subscriptions',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: subscriptions, error } = await db
        .from('subscriptions')
        .select('*')
        .eq('group_id', req.params.groupId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      res.json({
        items: (subscriptions ?? []).map((s) => ({
          id: s.id,
          groupId: s.group_id,
          studentId: s.student_id,
          status: s.status,
          amountPaid: s.amount_paid,
          paidAt: s.paid_at,
          expiresAt: s.expires_at,
          renewalType: s.renewal_type,
          notes: s.notes,
          createdAt: s.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/b2b/students/:studentId/subscriptions/:subId — update subscription
b2bRouter.patch(
  '/b2b/students/:studentId/subscriptions/:subId',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { status, amountPaid, expiresAt, renewalType, notes } = req.body ?? {};

      const db = userClient(req);
      const { data: subscription, error: findError } = await db
        .from('subscriptions')
        .select('id, group_id')
        .eq('id', req.params.subId)
        .eq('student_id', req.params.studentId)
        .maybeSingle();
      if (findError) throw findError;
      if (!subscription) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const patch: TableUpdate<'subscriptions'> = {};
      if (status) patch.status = status;
      if (amountPaid !== undefined) patch.amount_paid = amountPaid;
      if (expiresAt) patch.expires_at = expiresAt;
      if (renewalType) patch.renewal_type = renewalType;
      if (notes !== undefined) patch.notes = notes;

      const { data: updated, error: updateError } = await db
        .from('subscriptions')
        .update(patch)
        .eq('id', req.params.subId)
        .select('*')
        .single();
      if (updateError) throw updateError;

      res.json({
        id: updated.id,
        groupId: updated.group_id,
        studentId: updated.student_id,
        status: updated.status,
        amountPaid: updated.amount_paid,
        paidAt: updated.paid_at,
        expiresAt: updated.expires_at,
        renewalType: updated.renewal_type,
        notes: updated.notes,
        createdAt: updated.created_at,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Classroom: schedule edits, attendance readback, announcements,
// materials (migration 0043).
//
// Isolation for every route below follows the file's existing shape: the
// first thing each handler does is read `groups` through the RLS-scoped
// userClient. A group belonging to another teacher/center resolves to zero
// rows there, so the caller gets 404 (not 403) and never learns the group
// exists. The writes underneath are additionally gated by the 0034/0035/0043
// insert/update policies, which re-check ownership in the database.
// ============================================================================

// Shared ownership gate. Returns the group row, or null when this caller
// cannot see the group at all (foreign teacher, foreign center, bad id) —
// callers turn null into a 404.
async function loadOwnedGroup(req: Request, groupId: string) {
  const db = userClient(req);
  const { data, error } = await db
    .from('groups')
    .select('id, name, center_id, teacher_id')
    .eq('id', groupId)
    .maybeSingle();
  if (error) throw error;
  return data as { id: string; name: string; center_id: string; teacher_id: string } | null;
}

// Student ids for a group. Uses the service-role client deliberately: this
// only ever runs AFTER loadOwnedGroup has proven the caller owns the group,
// and it is filtered to that one group id — the filter IS the authorization.
// It exists because group_students has no select policy that covers the
// "list every member" case for notification fan-out.
async function groupStudentIds(groupId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from('group_students').select('student_id').eq('group_id', groupId);
  if (error) throw error;
  return (data ?? []).map((r) => r.student_id as string);
}

function mapSessionRow(s: Record<string, unknown>) {
  return {
    id: s.id as string,
    groupId: s.group_id as string,
    teacherId: s.teacher_id as string,
    scheduledAt: s.scheduled_at as string,
    heldAt: (s.held_at ?? null) as string | null,
    cancelledAt: (s.cancelled_at ?? null) as string | null,
    createdAt: s.created_at as string,
  };
}

// PATCH /api/b2b/groups/:groupId/sessions/:sessionId — reschedule, cancel or
// un-cancel a class session. Cancelling is a soft flag (cancelled_at) rather
// than a delete so the attendance already marked against it survives.
b2bRouter.patch(
  '/b2b/groups/:groupId/sessions/:sessionId',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { scheduledAt, cancelled } = req.body ?? {};
      if (scheduledAt !== undefined && (typeof scheduledAt !== 'string' || Number.isNaN(Date.parse(scheduledAt)))) {
        res.status(400).json({ error: 'invalid_scheduled_at' });
        return;
      }
      if (cancelled !== undefined && typeof cancelled !== 'boolean') {
        res.status(400).json({ error: 'invalid_cancelled' });
        return;
      }
      if (scheduledAt === undefined && cancelled === undefined) {
        res.status(400).json({ error: 'nothing_to_update' });
        return;
      }

      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const patch: TableUpdate<'group_class_sessions'> = {};
      if (scheduledAt !== undefined) patch.scheduled_at = scheduledAt;
      if (cancelled !== undefined) patch.cancelled_at = cancelled ? new Date().toISOString() : null;

      const { data: updated, error } = await db
        .from('group_class_sessions')
        .update(patch)
        .eq('id', req.params.sessionId)
        .eq('group_id', req.params.groupId)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      if (!updated) {
        res.status(404).json({ error: 'session_not_found' });
        return;
      }

      res.json(mapSessionRow(updated));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/groups/:groupId/sessions/:sessionId/attendance — what was
// already marked for this session, so the teacher UI opens pre-filled
// instead of silently resetting everyone to absent.
b2bRouter.get(
  '/b2b/groups/:groupId/sessions/:sessionId/attendance',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data: session, error: sessionError } = await db
        .from('group_class_sessions')
        .select('id')
        .eq('id', req.params.sessionId)
        .eq('group_id', req.params.groupId)
        .maybeSingle();
      if (sessionError) throw sessionError;
      if (!session) {
        res.status(404).json({ error: 'session_not_found' });
        return;
      }

      const { data, error } = await db
        .from('group_class_attendance')
        .select('student_id, attended, marked_at')
        .eq('session_id', req.params.sessionId);
      if (error) throw error;

      const attendance: Record<string, boolean> = {};
      for (const row of data ?? []) attendance[row.student_id as string] = Boolean(row.attended);

      res.json({ sessionId: req.params.sessionId, attendance, markedCount: (data ?? []).length });
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

const ANNOUNCEMENT_MAX_LENGTH = 2000;

// GET /api/b2b/groups/:groupId/announcements
b2bRouter.get(
  '/b2b/groups/:groupId/announcements',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data, error } = await db
        .from('group_announcements')
        .select('id, group_id, author_id, body, created_at, profiles:author_id(name)')
        .eq('group_id', req.params.groupId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      res.json({ items: (data ?? []).map(mapAnnouncementRow) });
    } catch (err) {
      next(err);
    }
  }
);

/** A group_announcements / group_materials row with its `profiles` author embed. */
type RowWithAuthor = Record<string, unknown> & { profiles?: { name?: string | null } | null };

function mapAnnouncementRow(row: RowWithAuthor) {
  return {
    id: row.id as string,
    groupId: row.group_id as string,
    authorId: row.author_id as string,
    authorName: (row.profiles?.name ?? null) as string | null,
    body: row.body as string,
    createdAt: row.created_at as string,
  };
}

// POST /api/b2b/groups/:groupId/announcements — post a notice to the whole
// group. Every member also gets an in-app notification + Telegram DM, which
// is the point of the feature (it replaces the teacher's Telegram group).
b2bRouter.post(
  '/b2b/groups/:groupId/announcements',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      if (!body) {
        res.status(400).json({ error: 'invalid_body' });
        return;
      }
      if (body.length > ANNOUNCEMENT_MAX_LENGTH) {
        res.status(400).json({ error: 'body_too_long' });
        return;
      }

      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data: created, error } = await db
        .from('group_announcements')
        .insert({ group_id: req.params.groupId, author_id: req.user!.id, body })
        .select('id, group_id, author_id, body, created_at, profiles:author_id(name)')
        .single();
      if (error) throw error;

      const studentIds = await groupStudentIds(req.params.groupId);
      const authorName = (created as RowWithAuthor).profiles?.name ?? "O'qituvchi";
      await notifyUsers({
        userIds: studentIds,
        title: 'Yangi e\'lon',
        message: `${group.name}: ${body}`,
        type: 'b2b',
        telegramText: `📢 ${group.name} — yangi e'lon\n\n${body}\n\n— ${authorName}`,
      });

      res.status(201).json(mapAnnouncementRow(created as RowWithAuthor));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/b2b/groups/:groupId/announcements/:announcementId
b2bRouter.delete(
  '/b2b/groups/:groupId/announcements/:announcementId',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data: deleted, error } = await db
        .from('group_announcements')
        .delete()
        .eq('id', req.params.announcementId)
        .eq('group_id', req.params.groupId)
        .select('id');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

// Mirrors the `homework-files` bucket's own allowed_mime_types and 15 MB
// file_size_limit exactly (see migration 0016/0036). Anything wider is
// rejected by storage itself with a confusing 400, so reject it here where
// we can say why.
const MATERIAL_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const materialUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, MATERIAL_MIME_TYPES.includes(file.mimetype));
  },
});

function mapMaterialRow(row: RowWithAuthor) {
  return {
    id: row.id as string,
    groupId: row.group_id as string,
    uploadedBy: row.uploaded_by as string,
    uploadedByName: (row.profiles?.name ?? null) as string | null,
    title: row.title as string,
    fileType: (row.file_type ?? null) as string | null,
    createdAt: row.created_at as string,
  };
}

// GET /api/b2b/groups/:groupId/materials
b2bRouter.get(
  '/b2b/groups/:groupId/materials',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data, error } = await db
        .from('group_materials')
        .select('id, group_id, uploaded_by, title, file_type, created_at, profiles:uploaded_by(name)')
        .eq('group_id', req.params.groupId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      res.json({ items: (data ?? []).map(mapMaterialRow) });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/b2b/groups/:groupId/materials — multipart upload of one file
// into the existing private `homework-files` bucket, same pattern as
// routes/homework.ts.
//
// `file_url` stores the STORAGE PATH, not a signed URL. Migration 0043's
// comment suggested a signed URL, but any signed URL we could bake in
// expires, which would silently break every material a few days after
// upload. Downloads go through GET /api/b2b/materials/:id/download instead,
// which re-checks access and mints a short-lived signed URL on demand.
b2bRouter.post(
  '/b2b/groups/:groupId/materials',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  materialUpload.single('file'),
  async (req, res, next) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!title) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      if (!req.file) {
        // multer's fileFilter silently drops a rejected file rather than
        // erroring, so "no file" and "wrong type" arrive here identically.
        res.status(400).json({ error: 'missing_or_unsupported_file' });
        return;
      }

      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const ext = (req.file.originalname.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
      const storagePath = `${group.center_id}/materials/${req.params.groupId}/${Date.now()}_${crypto
        .randomUUID()
        .slice(0, 8)}.${ext}`;
      const { error: uploadError } = await supabaseAdmin.storage
        .from('homework-files')
        .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype });
      if (uploadError) throw uploadError;

      const db = userClient(req);
      const { data: created, error } = await db
        .from('group_materials')
        .insert({
          group_id: req.params.groupId,
          uploaded_by: req.user!.id,
          title,
          file_url: storagePath,
          file_type: req.file.mimetype,
        })
        .select('id, group_id, uploaded_by, title, file_type, created_at, profiles:uploaded_by(name)')
        .single();
      if (error) {
        // Don't leave an orphan object behind if the row insert was refused.
        await supabaseAdmin.storage.from('homework-files').remove([storagePath]);
        throw error;
      }

      const studentIds = await groupStudentIds(req.params.groupId);
      await notifyUsers({
        userIds: studentIds,
        title: 'Yangi material',
        message: `${group.name}: ${title}`,
        type: 'b2b',
        telegramText: `📎 ${group.name} — yangi material qo'shildi\n\n${title}\n\nIlovadagi "Kurslaringiz" bo'limidan yuklab oling.`,
      });

      res.status(201).json(mapMaterialRow(created as RowWithAuthor));
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/b2b/groups/:groupId/materials/:materialId
b2bRouter.delete(
  '/b2b/groups/:groupId/materials/:materialId',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const group = await loadOwnedGroup(req, req.params.groupId);
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const db = userClient(req);
      const { data: deleted, error } = await db
        .from('group_materials')
        .delete()
        .eq('id', req.params.materialId)
        .eq('group_id', req.params.groupId)
        .select('id, file_url');
      if (error) throw error;
      if (!deleted || deleted.length === 0) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const path = deleted[0].file_url as string;
      if (path && !/^https?:\/\//i.test(path)) {
        await supabaseAdmin.storage.from('homework-files').remove([path]);
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/materials/:materialId/download — returns { url } with a
// short-lived signed URL. Deliberately NOT role-gated: students need it too,
// and 0043's group_materials select policy is the actual gate (teacher of
// the group, its center_admin, or an enrolled student). A caller outside
// those three sees zero rows and gets 404.
b2bRouter.get('/b2b/materials/:materialId/download', requireAuth, async (req, res, next) => {
  try {
    // A non-uuid id would make PostgREST throw a 500-shaped cast error;
    // "not a real id" is a 404 like any other unreachable row.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.materialId)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const db = userClient(req);
    const { data: material, error } = await db
      .from('group_materials')
      .select('id, title, file_url')
      .eq('id', req.params.materialId)
      .maybeSingle();
    if (error) throw error;
    if (!material) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const path = material.file_url as string;
    if (/^https?:\/\//i.test(path)) {
      res.json({ url: path, title: material.title });
      return;
    }

    const { data: signed, error: signError } = await supabaseAdmin.storage
      .from('homework-files')
      .createSignedUrl(path, 5 * 60);
    if (signError) throw signError;

    res.json({ url: signed.signedUrl, title: material.title });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// B2B — Telegram Broadcast (Feature #4)
// ============================================================================

// POST /api/b2b/groups/:groupId/broadcast — send message to all group members
b2bRouter.post(
  '/b2b/groups/:groupId/broadcast',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const { message, attachHomeworkId } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'invalid_message' });
        return;
      }

      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('*, profiles(name)')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // Get all students in the group
      const { data: groupStudents, error: studentsError } = await db
        .from('group_students')
        .select('student_id, profiles(telegram_id, name)')
        .eq('group_id', req.params.groupId);
      if (studentsError) throw studentsError;

      const teacherName = (group as unknown as { profiles: { name: string } }).profiles.name;
      const studentTelegramIds = ((groupStudents ?? []) as unknown as Array<{ student_id: string; profiles: { telegram_id: number; name: string } }>)
        .filter((gs) => gs.profiles?.telegram_id && gs.profiles.telegram_id > 0)
        .map((gs) => gs.profiles.telegram_id);

      if (studentTelegramIds.length === 0) {
        res.status(200).json({ sent: 0, failed: 0, message: 'no_students_with_telegram' });
        return;
      }

      // Build message text
      let fullMessage = `📢 ${teacherName}\n\n${message}`;
      if (typeof attachHomeworkId === 'string') {
        fullMessage += `\n\nUy vazifasi: /homework_${attachHomeworkId}`;
      }

      // Send to each student (rate limit: 30 per hour per group)
      let sent = 0;
      let failed = 0;

      // Simple rate limiting: reject if we've already sent 30 in the last hour
      // (In production, this would be stored in Redis or similar)
      // For now, just proceed with a warning
      for (const telegramId of studentTelegramIds) {
        try {
          // Import sendTelegramMessage from bot runtime
          const { sendTelegramMessage } = await import('../bot/runtime');
          await sendTelegramMessage(telegramId, fullMessage);
          sent++;
        } catch {
          failed++;
        }
      }

      res.json({ sent, failed, total: studentTelegramIds.length });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/groups/:groupId/analytics — Auth: teacher/superadmin.
//
// Single call that backs every real number on the teacher dashboard: each
// student's weakest/strongest topic + average answer speed, the group-wide
// topic breakdown, the last-7-days solved trend, and group aggregates.
//
// Isolation: the RLS-scoped userClient read of `groups` below is the
// ownership gate — a foreign-teacher/foreign-center group id resolves to
// zero rows (404), exactly like every other lookup in this file. Only after
// that gate proves this teacher owns the group do we touch per-student
// practice data with the service-role client, and strictly for the
// student_ids that belong to THIS group. A teacher can never read a student
// outside their own group through this route.
b2bRouter.get(
  '/b2b/groups/:groupId/analytics',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id')
        .eq('id', req.params.groupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // group_students still RLS-scoped: maps the join-row id (the id the
      // frontend holds as B2BGroupStudent.id) to the underlying profile id.
      const { data: gsRows, error: gsError } = await db
        .from('group_students')
        .select('id, student_id')
        .eq('group_id', req.params.groupId);
      if (gsError) throw gsError;

      const rows = (gsRows ?? []) as { id: string; student_id: string }[];
      const studentIds = rows.map((r) => r.student_id);
      const rowIdByStudent = new Map(rows.map((r) => [r.student_id, r.id]));

      // Empty group: return honest zeros, never fabricated defaults.
      if (studentIds.length === 0) {
        res.json({
          perStudent: {},
          topicBreakdown: [],
          weeklyTrend: emptyWeeklyTrend(),
          groupAvgAccuracy: null,
          groupPassRate: null,
          activeStudents7d: 0,
          totalSolved: 0,
        });
        return;
      }

      // Per-topic, per-student answer aggregates. Same projection shape as
      // student.ts's /topics/stats, extended with time_spent_seconds for the
      // average-speed metric. Service-role, but bounded to this group's
      // student_ids (proven above).
      const { data: answers, error: answersError } = await supabaseAdmin
        .from('practice_session_answers')
        .select('is_correct, time_spent_seconds, questions!inner(topic_id), practice_sessions!inner(user_id)')
        .in('practice_sessions.user_id', studentIds);
      if (answersError) throw answersError;

      type AnsRow = {
        is_correct: boolean;
        time_spent_seconds: number | null;
        questions: { topic_id: string };
        practice_sessions: { user_id: string };
      };

      // studentId -> topicId -> { attempted, correct, timeSum, timeCount }
      const byStudent = new Map<string, Map<string, { attempted: number; correct: number; timeSum: number; timeCount: number }>>();
      // group-wide topic accumulation
      const byTopic = new Map<string, { attempted: number; correct: number }>();

      for (const raw of (answers ?? []) as unknown as AnsRow[]) {
        const uid = raw.practice_sessions.user_id;
        const tid = raw.questions.topic_id;

        let topics = byStudent.get(uid);
        if (!topics) {
          topics = new Map();
          byStudent.set(uid, topics);
        }
        const t = topics.get(tid) ?? { attempted: 0, correct: 0, timeSum: 0, timeCount: 0 };
        t.attempted += 1;
        if (raw.is_correct) t.correct += 1;
        if (typeof raw.time_spent_seconds === 'number') {
          t.timeSum += Math.min(300, Math.max(0, raw.time_spent_seconds));
          t.timeCount += 1;
        }
        topics.set(tid, t);

        const g = byTopic.get(tid) ?? { attempted: 0, correct: 0 };
        g.attempted += 1;
        if (raw.is_correct) g.correct += 1;
        byTopic.set(tid, g);
      }

      // Per-student weak/strong topic + avg speed. A topic needs a minimum
      // sample before it can be called weak or strong (mirrors the student
      // dashboard's MIN_ATTEMPTS_FOR_WEAK_TOPIC guard).
      const MIN_ATTEMPTS = 3;
      const perStudent: Record<string, unknown> = {};
      for (const [studentId, rowId] of rowIdByStudent) {
        const topics = byStudent.get(studentId);
        if (!topics || topics.size === 0) {
          perStudent[rowId] = { weakTopic: null, strongTopic: null, avgSpeedSeconds: null, totalAnswered: 0 };
          continue;
        }
        let totalAnswered = 0;
        let totalTime = 0;
        let totalTimeCount = 0;
        const ranked: Array<{ topicId: string; accuracy: number; attempted: number }> = [];
        for (const [topicId, s] of topics) {
          totalAnswered += s.attempted;
          totalTime += s.timeSum;
          totalTimeCount += s.timeCount;
          if (s.attempted >= MIN_ATTEMPTS) {
            ranked.push({ topicId, accuracy: Math.round((s.correct / s.attempted) * 100), attempted: s.attempted });
          }
        }
        const byAccAsc = [...ranked].sort((a, b) => a.accuracy - b.accuracy);
        perStudent[rowId] = {
          weakTopic: byAccAsc[0] ?? null,
          strongTopic: byAccAsc[byAccAsc.length - 1] ?? null,
          avgSpeedSeconds: totalTimeCount > 0 ? Math.round(totalTime / totalTimeCount) : null,
          totalAnswered,
        };
      }

      const topicBreakdown = Array.from(byTopic.entries())
        .map(([topicId, s]) => ({
          topicId,
          attempted: s.attempted,
          accuracy: s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : 0,
        }))
        .sort((a, b) => b.attempted - a.attempted);

      // Last-7-days solved trend from practice_results (same table
      // loadStudentStats reads), bucketed by local day.
      const [practiceTrendResult, mockTrendResult] = await Promise.all([
        supabaseAdmin
          .from('practice_results')
          .select('user_id, total_questions, correct_answers, completed_at')
          .in('user_id', studentIds)
          .gte('completed_at', sevenDaysAgoISO()),
        supabaseAdmin
          .from('mock_exam_results')
          .select('user_id, correct_answers, wrong_answers, unanswered, completed_at')
          .in('user_id', studentIds)
          .gte('completed_at', sevenDaysAgoISO()),
      ]);
      if (practiceTrendResult.error) throw practiceTrendResult.error;
      if (mockTrendResult.error) throw mockTrendResult.error;

      const recentPractice = practiceTrendResult.data ?? [];
      const recentMocks = mockTrendResult.data ?? [];

      const weeklyTrend = buildWeeklyTrend(
        [
          ...recentPractice,
          ...recentMocks.map((r) => ({
            total_questions: r.correct_answers + r.wrong_answers + r.unanswered,
            correct_answers: r.correct_answers,
            completed_at: r.completed_at,
          })),
        ] as { total_questions: number; correct_answers: number; completed_at: string }[]
      );

      // Group aggregates over ALL practice_results (not just the 7-day
      // window) so the headline numbers match the roster's per-student stats.
      const [allPracticeResult, allMockResult] = await Promise.all([
        supabaseAdmin
          .from('practice_results')
          .select('user_id, total_questions, correct_answers')
          .in('user_id', studentIds),
        supabaseAdmin
          .from('mock_exam_results')
          .select('user_id, correct_answers, wrong_answers, unanswered')
          .in('user_id', studentIds),
      ]);
      if (allPracticeResult.error) throw allPracticeResult.error;
      if (allMockResult.error) throw allMockResult.error;

      const allResults = [
        ...(allPracticeResult.data ?? []),
        ...(allMockResult.data ?? []).map((r) => ({
          user_id: r.user_id,
          total_questions: r.correct_answers + r.wrong_answers + r.unanswered,
          correct_answers: r.correct_answers,
        })),
      ];

      const perStudentTotals = new Map<string, { total: number; correct: number }>();
      let groupTotal = 0;
      let groupCorrect = 0;
      for (const r of allResults as { user_id: string; total_questions: number; correct_answers: number }[]) {
        const e = perStudentTotals.get(r.user_id) ?? { total: 0, correct: 0 };
        e.total += r.total_questions;
        e.correct += r.correct_answers;
        perStudentTotals.set(r.user_id, e);
        groupTotal += r.total_questions;
        groupCorrect += r.correct_answers;
      }

      const participatingStudents = Array.from(perStudentTotals.values()).filter((e) => e.total > 0);
      const passed = participatingStudents.filter((e) => e.correct / e.total >= 0.75).length;
      const activeStudents7d = new Set([
        ...recentPractice.map((r) => r.user_id),
        ...recentMocks.map((r) => r.user_id),
      ]).size;

      res.json({
        perStudent,
        topicBreakdown,
        weeklyTrend,
        groupAvgAccuracy: groupTotal > 0 ? Math.round((groupCorrect / groupTotal) * 100) : null,
        groupPassRate: participatingStudents.length > 0 ? Math.round((passed / participatingStudents.length) * 100) : null,
        activeStudents7d,
        totalSolved: groupTotal,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Performance (student drill-down + teacher's own aggregate rating)
// ============================================================================

// GET /api/b2b/students/:studentId/performance — Auth: teacher/center_admin/
// superadmin. Real subject -> topic -> individual-attempt drill-down.
//
// Access check first, via the RLS-scoped client: group_students_select
// already restricts a teacher to students in groups they teach and a
// center_admin/superadmin to their whole center (0002_rls.sql /
// 0011_teacher_subject_and_mock_visibility.sql) — a caller with no
// relationship to this student gets zero rows here, surfaced as 404. Only
// after that gate do we touch this student's individual answers with the
// service-role client, exactly like GET /b2b/groups/:groupId/analytics
// already does for a whole group.
b2bRouter.get(
  '/b2b/students/:studentId/performance',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data: relationship, error: relError } = await db
        .from('group_students')
        .select('id, group_id')
        .eq('student_id', req.params.studentId);
      if (relError) throw relError;
      if (!relationship || relationship.length === 0) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: student, error: studentError } = await supabaseAdmin
        .from('profiles')
        .select('id, name')
        .eq('id', req.params.studentId)
        .single();
      if (studentError) throw studentError;

      const { data: answers, error: answersError } = await supabaseAdmin
        .from('practice_session_answers')
        .select(
          'question_id, selected_option_id, is_correct, time_spent_seconds, answered_at, questions!inner(topic_id, subject_id, question_text), practice_sessions!inner(user_id)'
        )
        .eq('practice_sessions.user_id', req.params.studentId);
      if (answersError) throw answersError;

      type AnsRow = {
        question_id: string;
        selected_option_id: string | null;
        is_correct: boolean;
        time_spent_seconds: number | null;
        answered_at: string;
        questions: { topic_id: string; subject_id: SubjectId; question_text: string };
      };

      const topicIds = new Set<string>();
      for (const a of (answers ?? []) as unknown as AnsRow[]) topicIds.add(a.questions.topic_id);
      const { data: topicRows } = await supabaseAdmin.from('topics').select('id, name').in('id', Array.from(topicIds));
      const topicNameById = new Map((topicRows ?? []).map((t) => [t.id, t.name as string]));

      // subjectId -> topicId -> attempts[]
      const bySubject = new Map<SubjectId, Map<string, AnsRow[]>>();
      for (const a of (answers ?? []) as unknown as AnsRow[]) {
        const subjectId = a.questions.subject_id;
        const topicId = a.questions.topic_id;
        let topics = bySubject.get(subjectId);
        if (!topics) {
          topics = new Map();
          bySubject.set(subjectId, topics);
        }
        const list = topics.get(topicId) ?? [];
        list.push(a);
        topics.set(topicId, list);
      }

      const subjects = Array.from(bySubject.entries()).map(([subjectId, topics]) => {
        const topicList = Array.from(topics.entries()).map(([topicId, attempts]) => {
          const correct = attempts.filter((a) => a.is_correct).length;
          return {
            topicId,
            topicName: topicNameById.get(topicId) ?? topicId,
            attempted: attempts.length,
            accuracy: attempts.length > 0 ? Math.round((correct / attempts.length) * 100) : 0,
            attempts: attempts
              .sort((a, b) => (a.answered_at < b.answered_at ? 1 : -1))
              .map((a) => ({
                questionId: a.question_id,
                questionText: a.questions.question_text,
                selectedOptionId: a.selected_option_id,
                isCorrect: a.is_correct,
                timeSpentSeconds: a.time_spent_seconds,
                answeredAt: a.answered_at,
              })),
          };
        });
        const totalAttempted = topicList.reduce((sum, t) => sum + t.attempted, 0);
        // Count the raw attempts directly. Reconstructing correct answers from
        // an already-rounded topic percentage can move the subject total by
        // one or more answers on small samples.
        const totalCorrect = Array.from(topics.values()).reduce(
          (sum, attempts) => sum + attempts.filter((attempt) => attempt.is_correct).length,
          0
        );
        return {
          subjectId,
          subjectName: SUBJECTS_DATA[subjectId]?.name ?? subjectId,
          attempted: totalAttempted,
          accuracy: totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : 0,
          topics: topicList.sort((a, b) => a.accuracy - b.accuracy),
        };
      });

      const answerRows = (answers ?? []) as unknown as AnsRow[];
      const correctAnswers = answerRows.filter((answer) => answer.is_correct).length;
      const timedAnswers = answerRows
        .map((answer) => answer.time_spent_seconds)
        .filter((seconds): seconds is number => typeof seconds === 'number' && Number.isFinite(seconds))
        .map((seconds) => Math.min(300, Math.max(0, seconds)));
      const totalTimeSpentSeconds = timedAnswers.reduce((sum, seconds) => sum + seconds, 0);
      const activeDays = new Set(answerRows.map((answer) => answer.answered_at.slice(0, 10))).size;
      const lastActiveAt = answerRows.reduce<string | null>(
        (latest, answer) => (!latest || answer.answered_at > latest ? answer.answered_at : latest),
        null
      );

      // Compare the selected student only with students in the same groups
      // that this caller is authorized to see. This keeps the comparison
      // useful without leaking another teacher's roster or center results.
      const authorizedGroupIds = Array.from(new Set((relationship ?? []).map((row) => row.group_id as string)));
      const { data: cohortMemberships, error: cohortMembershipError } = await supabaseAdmin
        .from('group_students')
        .select('student_id')
        .in('group_id', authorizedGroupIds);
      if (cohortMembershipError) throw cohortMembershipError;
      const cohortIds = Array.from(new Set((cohortMemberships ?? []).map((row) => row.student_id as string)));
      const { data: cohortAnswerRows, error: cohortAnswersError } = cohortIds.length > 0
        ? await supabaseAdmin
            .from('practice_session_answers')
            .select('is_correct, practice_sessions!inner(user_id)')
            .in('practice_sessions.user_id', cohortIds)
        : { data: [], error: null };
      if (cohortAnswersError) throw cohortAnswersError;
      const cohortPerStudent = new Map<string, { answered: number; correct: number }>();
      for (const row of (cohortAnswerRows ?? []) as unknown as Array<{ is_correct: boolean; practice_sessions: { user_id: string } }>) {
        const studentId = row.practice_sessions.user_id;
        const totals = cohortPerStudent.get(studentId) ?? { answered: 0, correct: 0 };
        totals.answered += 1;
        if (row.is_correct) totals.correct += 1;
        cohortPerStudent.set(studentId, totals);
      }
      const cohortAccuracies = Array.from(cohortPerStudent.values())
        .filter((totals) => totals.answered > 0)
        .map((totals) => (totals.correct / totals.answered) * 100);
      const cohortAverageAccuracy = cohortAccuracies.length > 0
        ? Math.round(cohortAccuracies.reduce((sum, value) => sum + value, 0) / cohortAccuracies.length)
        : null;
      const accuracy = answerRows.length > 0 ? Math.round((correctAnswers / answerRows.length) * 100) : null;

      res.json({
        studentId: student.id,
        studentName: student.name,
        totalAnswered: answerRows.length,
        correctAnswers,
        accuracy,
        totalTimeSpentSeconds,
        averageTimePerAnswerSeconds: timedAnswers.length > 0 ? Math.round(totalTimeSpentSeconds / timedAnswers.length) : null,
        activeDays,
        lastActiveAt,
        cohortAverageAccuracy,
        accuracyVsCohort: accuracy !== null && cohortAverageAccuracy !== null ? accuracy - cohortAverageAccuracy : null,
        cohortStudentCount: cohortAccuracies.length,
        subjects: subjects.sort((a, b) => a.accuracy - b.accuracy),
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/teachers/me/performance — Auth: teacher/center_admin/
// superadmin. Aggregate rating derived from real student results: avg
// accuracy, avg pass rate (>=75%), active-student count, 7-day trend.
// A teacher's scope is their own groups; a center_admin/superadmin's scope
// is every group in the center (RLS on `groups` already draws that line —
// same as GET /b2b/groups).
b2bRouter.get(
  '/b2b/teachers/me/performance',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);
      const { data: groupRows, error: groupsError } = await db.from('groups').select('id');
      if (groupsError) throw groupsError;
      const groupIds = (groupRows ?? []).map((g) => g.id as string);

      if (groupIds.length === 0) {
        res.json({ groupCount: 0, activeStudents: 0, avgAccuracy: null, passRate: null, weeklyTrend: emptyWeeklyTrend(), totalSolved: 0 });
        return;
      }

      const { data: gsRows, error: gsError } = await supabaseAdmin.from('group_students').select('student_id').in('group_id', groupIds);
      if (gsError) throw gsError;
      const studentIds = Array.from(new Set((gsRows ?? []).map((r) => r.student_id as string)));

      if (studentIds.length === 0) {
        res.json({ groupCount: groupIds.length, activeStudents: 0, avgAccuracy: null, passRate: null, weeklyTrend: emptyWeeklyTrend(), totalSolved: 0 });
        return;
      }

      const [practiceResult, mockResult] = await Promise.all([
        supabaseAdmin
          .from('practice_results')
          .select('user_id, total_questions, correct_answers, completed_at, topic_name')
          .in('user_id', studentIds),
        supabaseAdmin
          .from('mock_exam_results')
          .select('user_id, correct_answers, wrong_answers, unanswered, completed_at')
          .in('user_id', studentIds),
      ]);
      if (practiceResult.error) throw practiceResult.error;
      if (mockResult.error) throw mockResult.error;

      // practice_results has no topic_id column (only topic_name, a
      // pre-formatted display string — see mapPracticeResultRow) — this used
      // to select a nonexistent `topic_id` column, which 500'd this whole
      // endpoint for every teacher, permanently spinnering the "Mening
      // natijadorligim" analytics tab (TeacherPerformance.tsx gates its
      // entire render on this call succeeding). The response field below
      // stays named `topicId` to match the existing frontend contract
      // (TeacherVisualAnalytics.tsx's TopicBreakdownPoint), just sourced
      // from the real column now.
      const practiceRows = (practiceResult.data ?? []) as { user_id: string; total_questions: number; correct_answers: number; completed_at: string; topic_name?: string }[];
      const mockRows = (mockResult.data ?? []).map((r) => ({
        user_id: r.user_id,
        total_questions: r.correct_answers + r.wrong_answers + r.unanswered,
        correct_answers: r.correct_answers,
        completed_at: r.completed_at,
      }));
      const rows: Array<{ user_id: string; total_questions: number; correct_answers: number; completed_at: string; topic_name?: string }> = [
        ...practiceRows,
        ...mockRows,
      ];
      const perStudentTotals = new Map<string, { total: number; correct: number }>();
      const topicStats = new Map<string, { total: number; correct: number }>();
      let groupTotal = 0;
      let groupCorrect = 0;
      for (const r of rows) {
        const e = perStudentTotals.get(r.user_id) ?? { total: 0, correct: 0 };
        e.total += r.total_questions;
        e.correct += r.correct_answers;
        perStudentTotals.set(r.user_id, e);
        groupTotal += r.total_questions;
        groupCorrect += r.correct_answers;

        // Track per-topic stats
        if (r.topic_name) {
          const t = topicStats.get(r.topic_name) ?? { total: 0, correct: 0 };
          t.total += r.total_questions;
          t.correct += r.correct_answers;
          topicStats.set(r.topic_name, t);
        }
      }
      const participatingStudents = Array.from(perStudentTotals.values()).filter((e) => e.total > 0);
      const passed = participatingStudents.filter((e) => e.correct / e.total >= 0.75).length;

      const weeklyTrend = buildWeeklyTrend(rows.filter((r) => new Date(r.completed_at) >= new Date(sevenDaysAgoISO())));
      const activeStudents7d = new Set(
        rows
          .filter((r) => new Date(r.completed_at) >= new Date(sevenDaysAgoISO()))
          .map((r) => r.user_id)
      ).size;

      // Build topic breakdown
      const topicBreakdown = Array.from(topicStats.entries())
        .map(([topicId, stats]) => ({
          topicId,
          accuracy: Math.round((stats.correct / stats.total) * 100),
          attempted: stats.total,
        }))
        .sort((a, b) => b.attempted - a.attempted); // Sort by attempted count descending

      res.json({
        groupCount: groupIds.length,
        activeStudents: activeStudents7d,
        avgAccuracy: groupTotal > 0 ? Math.round((groupCorrect / groupTotal) * 100) : null,
        passRate: participatingStudents.length > 0 ? Math.round((passed / participatingStudents.length) * 100) : null,
        weeklyTrend,
        topicBreakdown: topicBreakdown.length > 0 ? topicBreakdown : undefined,
        totalSolved: groupTotal,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/groups/:groupId/question-time-analytics — Auth: teacher/center_admin/
// superadmin. Shows average time per question across all students in a group.
// Helps identify which questions are confusing or time-consuming.
b2bRouter.get(
  '/b2b/groups/:groupId/question-time-analytics',
  requireAuth,
  requireRole('teacher', 'center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const db = userClient(req);

      // Verify group ownership (RLS will handle it)
      const { data: group, error: groupError } = await db.from('groups').select('id').eq('id', req.params.groupId).maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      // Get all students in this group
      const { data: gsRows, error: gsError } = await supabaseAdmin
        .from('group_students')
        .select('student_id')
        .eq('group_id', req.params.groupId);
      if (gsError) throw gsError;
      const studentIds = (gsRows ?? []).map((r) => r.student_id as string);

      if (studentIds.length === 0) {
        res.json({ questions: [], groupStudentCount: 0 });
        return;
      }

      // NOTE: an earlier revision tried to build this with .join(...) chained
      // onto the query builder. PostgREST has no such method — that is raw-SQL
      // thinking — so the call threw synchronously and this endpoint 500'd
      // before ever reaching the RPC below, which is what actually computes
      // the aggregate. Removed; the RPC is the real implementation.

      // Aggregate per-question timings in Postgres (see the
      // get_group_question_time_stats function).
      const { data: timeData, error: timeError } = await supabaseAdmin
        .rpc('get_group_question_time_stats', { p_group_id: req.params.groupId });

      if (timeError) throw timeError;

      // The RPC returns snake_case columns; the client expects camelCase and
      // a preformatted duration string. Mapped here rather than in SQL — an
      // earlier revision formatted in Postgres with round(avg/60), which
      // rounds the minutes component instead of truncating (90s -> "2m 30s").
      //
      // There used to be a "fallback if the RPC doesn't exist" branch here
      // that selected practice_session_answers with NO group filter at all.
      // That was unreachable (the .rpc() call above used .throwOnError(), so
      // timeError was never populated) and, had it ever run, would have
      // aggregated timings across EVERY student on the platform and served
      // another center's data to this teacher. Deleted rather than repaired:
      // the RPC is the single implementation, and a genuine failure should
      // surface as a 500, not silently return cross-tenant numbers.
      const rows = (timeData ?? []) as {
        question_id: string;
        average_time_seconds: number;
        max_time_seconds: number;
        min_time_seconds: number;
        attempt_count: number;
      }[];

      res.json({
        groupId: req.params.groupId,
        groupStudentCount: studentIds.length,
        timeCapSeconds: 300,
        questions: rows.map((r) => ({
          questionId: r.question_id,
          averageTimeSeconds: r.average_time_seconds,
          averageTimeFormatted: formatSeconds(r.average_time_seconds),
          maxTimeSeconds: r.max_time_seconds,
          minTimeSeconds: r.min_time_seconds,
          attemptCount: Number(r.attempt_count),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ============================================================================
// B2B — Teachers (center team management)
// ============================================================================

const TEACHER_SELECT = '*, centers(name)';

function isTeacherRole(value: unknown): value is 'teacher' | 'center_admin' {
  return value === 'teacher' || value === 'center_admin';
}

// GET /api/b2b/teachers — Auth: teacher/center_admin/superadmin. Real
// roster of the caller's own center (RLS-scoped: profiles_select already
// grants center_admin/superadmin every profile in their center — a plain
// teacher's read is narrower in practice since the UI only renders this
// for center_admin, but the route itself doesn't need to special-case that;
// RLS is the actual boundary).
b2bRouter.get('/b2b/teachers', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    let query = db
      .from('profiles')
      .select(TEACHER_SELECT)
      .in('role', ['teacher', 'center_admin'])
      .order('created_at', { ascending: true });
    // A superadmin has no centerId; filtering on `center_id = null` matched no
    // rows and returned them an empty teacher list. Scope to a center only when
    // the caller actually belongs to one — RLS is the boundary either way.
    const centerId = req.user!.centerId;
    if (centerId) query = query.eq('center_id', centerId);
    const { data, error } = await query;
    if (error) throw error;

    res.json({ items: (data ?? []).map((row) => mapProfileRowToB2BTeacher(row as unknown as TeacherProfileRow)) });
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/teachers/all — Auth: platform superadmin only. Cross-tenant
// listing, same pattern as GET /api/b2b/centers (service-role client,
// requireRole gate is the only protection since RLS scopes any JWT to one
// center).
b2bRouter.get('/b2b/teachers/all', requireAuth, requireRole('superadmin'), async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select(TEACHER_SELECT)
      .in('role', ['teacher', 'center_admin'])
      .order('created_at', { ascending: false });
    if (error) throw error;

    res.json({ items: (data ?? []).map((row) => mapProfileRowToB2BTeacher(row as unknown as TeacherProfileRow)) });
  } catch (err) {
    next(err);
  }
});

type ProfileScopeFilters<Q> = {
  eq(column: string, value: unknown): Q;
  neq(column: string, value: unknown): Q;
  in(column: string, values: readonly unknown[]): Q;
};

type ProfileSearchRow = {
  id: string;
  name: string;
  phone_number: string | null;
  telegram_username: string | null;
  role: string;
  center_id: string | null;
  centers: { name: string } | null;
};

// GET /api/b2b/users/search?q= — Auth: teacher/center_admin/superadmin.
// Live name-or-phone search within the caller's authorized center, used
// by the "add teacher"/"add student" forms so the admin picks an actual
// existing account from the database instead of blindly typing a phone
// number that may or may not match what's stored (see findProfileByPhone
// for why an exact-typed number is unreliable) — same underlying
// reconciliation the invite endpoints already do, just surfaced as a real
// picker instead of a guess. Two separate ilike queries (name, phone)
// merged in JS rather than one .or() filter string built from raw user
// input, which would be a PostgREST filter-injection risk.
b2bRouter.get('/b2b/users/search', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    // Results contain phone numbers, so never let a browser/CDN cache them.
    res.setHeader('Cache-Control', 'private, no-store');

    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    // `%` and `_` are SQL LIKE wildcards. They are not useful search input
    // here and allowing them makes a three-character query such as `%%%`
    // enumerate the caller's whole authorized scope ten rows at a time.
    const literalNameQuery = q.replace(/[%_]/g, '').trim();
    const digits = q.replace(/\D/g, '');
    if (literalNameQuery.length < 3 && digits.length < 3) {
      res.json({ items: [] });
      return;
    }

    try {
      await enforce(`b2b-user-search:${req.user!.id}`, 30, 60);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
        res.status(429).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const SEARCH_SELECT = 'id, name, phone_number, telegram_username, role, center_id, centers(name)';
    const centerId = req.user!.centerId;
    if (req.user!.role !== 'superadmin' && !centerId) {
      res.status(403).json({ error: 'no_center' });
      return;
    }

    // Excludes profiles with no phone on file — the entire point of this
    // search is picking someone to invite/add BY phone number (it's the
    // only field the invite/add-student routes accept and the only thing
    // the login-time reconciliation matches on), so a result the admin
    // can't actually act on just reads as "selecting did nothing."
    // Generic over the builder, and `queries` typed by its resolved shape —
    // mixing a query chain that has an extra .not() with one that doesn't
    // sends TS's structural inference into a runaway "excessively deep"
    // instantiation for no functional reason.
    const scope = <Q extends ProfileScopeFilters<Q>>(query: Q): Q => {
      const withoutSuperadmins = query.neq('role', 'superadmin');
      if (req.user!.role === 'superadmin') return withoutSuperadmins;
      const inCenter = withoutSuperadmins.eq('center_id', centerId);
      return req.user!.role === 'teacher' ? inCenter.eq('role', 'student') : inCenter.in('role', ['student', 'teacher', 'center_admin']);
    };
    const queries: PromiseLike<{ data: ProfileSearchRow[] | null; error: unknown }>[] = [];
    if (literalNameQuery.length >= 3) {
      queries.push(
        scope(
          supabaseAdmin
            .from('profiles')
            .select(SEARCH_SELECT)
            .ilike('name', `%${literalNameQuery}%`)
            .not('phone_number', 'is', null)
        ).limit(10)
      );
    }
    if (digits.length >= 3) {
      queries.push(scope(supabaseAdmin.from('profiles').select(SEARCH_SELECT).ilike('phone_number', `%${digits}%`)).limit(10));
    }

    // A full exact phone is the only cross-center exception: an unassigned
    // B2C account can legitimately be invited into this center. Partial
    // queries never expose platform-wide people or phone numbers.
    const canonicalPhone = normalizePhone(q);
    if (req.user!.role !== 'superadmin' && canonicalPhone && digits.length >= 9) {
      queries.push(
        supabaseAdmin
          .from('profiles')
          .select(SEARCH_SELECT)
          .eq('phone_number', canonicalPhone)
          .is('center_id', null)
          .eq('role', 'student')
          .limit(1)
      );
    }

    const results = await Promise.all(queries);
    for (const r of results) if (r.error) throw r.error;

    const byId = new Map<string, ProfileSearchRow>();
    for (const r of results) for (const row of r.data ?? []) byId.set(row.id, row);

    const items = Array.from(byId.values())
      .slice(0, 15)
      .map((row) => ({
        id: row.id,
        name: row.name,
        phoneNumber: row.phone_number,
        telegramUsername: row.telegram_username || null,
        role: row.role,
        centerName: row.centers?.name ?? null,
      }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// GET /api/b2b/centers/me/teachers/metrics — Auth: center_admin/superadmin.
// Teacher comparison leaderboard: per-teacher statistics for this center.
b2bRouter.get(
  '/b2b/centers/me/teachers/metrics',
  requireAuth,
  requireRole('center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const centerId = req.user!.centerId;
      if (!centerId) {
        res.status(400).json({ error: 'no_center' });
        return;
      }

      // Get all teachers in this center
      const { data: teachers, error: teachersError } = await supabaseAdmin
        .from('profiles')
        .select('id, name')
        .in('role', ['teacher', 'center_admin'])
        .eq('center_id', centerId);
      if (teachersError) throw teachersError;

      const teacherIds = (teachers ?? []).map((t) => t.id as string);
      const metrics = await Promise.all(
        teacherIds.map(async (teacherId) => {
          // Count groups owned by this teacher
          const { count: groupsCount, error: groupsError } = await supabaseAdmin
            .from('groups')
            .select('id', { count: 'exact', head: true })
            .eq('teacher_id', teacherId);
          if (groupsError) throw groupsError;

          // Count students in those groups
          const { data: groups, error: groupsDetailError } = await supabaseAdmin
            .from('groups')
            .select('id')
            .eq('teacher_id', teacherId);
          if (groupsDetailError) throw groupsDetailError;

          const groupIds = (groups ?? []).map((g) => g.id as string);
          let studentsManaged = 0;
          let avgGroupAccuracy: number | null = null;
          let nIncompleteHomework = 0;

          if (groupIds.length > 0) {
            const { count: studentCount, error: studentCountError } = await supabaseAdmin
              .from('group_students')
              .select('student_id', { count: 'exact', head: true })
              .in('group_id', groupIds);
            if (studentCountError) throw studentCountError;
            studentsManaged = studentCount ?? 0;

            // Get student IDs for accuracy calculation
            const { data: groupStudents } = await supabaseAdmin
              .from('group_students')
              .select('student_id')
              .in('group_id', groupIds);
            const studentIds = Array.from(new Set((groupStudents ?? []).map((gs) => gs.student_id as string)));

            if (studentIds.length > 0) {
              // Calculate average accuracy across all students in this teacher's groups
              const { data: results } = await supabaseAdmin
                .from('practice_results')
                .select('total_questions, correct_answers')
                .in('user_id', studentIds);

              if ((results ?? []).length > 0) {
                const totalQuestions = (results ?? []).reduce((sum, r) => sum + (r.total_questions as number), 0);
                const totalCorrect = (results ?? []).reduce((sum, r) => sum + (r.correct_answers as number), 0);
                avgGroupAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : null;
              }
            }

            // Count incomplete homework (assigned but not completed in last 7 days)
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
            const { data: recentHomework } = await supabaseAdmin
              .from('homework_assignment_groups')
              .select('assignment_id, homework_assignments(id, kind)')
              .in('group_id', groupIds)
              .gte('homework_assignments.created_at', sevenDaysAgo.toISOString());

            if ((recentHomework ?? []).length > 0) {
              const homeworkIds = Array.from(
                new Set((recentHomework ?? []).map((h) => h.assignment_id as string))
              );
              for (const hwId of homeworkIds) {
                const hw = (recentHomework ?? []).find((h) => h.assignment_id === hwId)!;
                const table = hw.homework_assignments?.kind === 'topic_practice' ? 'practice_results' : 'mock_exam_results';
                const { data: completions } = await supabaseAdmin
                  .from(table)
                  .select('user_id')
                  .eq('homework_assignment_id', hwId);
                const completedStudents = new Set((completions ?? []).map((c) => c.user_id as string));
                nIncompleteHomework += (studentsManaged ?? 0) - completedStudents.size;
              }
            }
          }

          // Count active groups (with at least one student active in last 7 days)
          const { data: activeGroups, error: activeError } = await supabaseAdmin
            .from('groups')
            .select('id, group_students(student_id)')
            .eq('teacher_id', teacherId);
          if (activeError) throw activeError;

          let groupsActive7d = 0;
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
          for (const g of activeGroups ?? []) {
            const studentIds = (g.group_students ?? []).map((gs) => gs.student_id as string);
            if (studentIds.length > 0) {
              const { count } = await supabaseAdmin
                .from('practice_results')
                .select('id', { count: 'exact', head: true })
                .in('user_id', studentIds)
                .gte('completed_at', sevenDaysAgo.toISOString());
              if ((count ?? 0) > 0) groupsActive7d++;
            }
          }

          const teacherName = teachers!.find((t) => t.id === teacherId)?.name ?? 'Teacher';
          return {
            teacherId,
            name: teacherName,
            studentsManaged,
            groupsOwned: groupsCount ?? 0,
            avgGroupAccuracy,
            groupsActive7d,
            nIncompleteHomework,
          };
        })
      );

      res.json({ items: metrics });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/b2b/analytics/center-summary — Auth: center_admin/superadmin.
// Center-wide analytics: total active students, groups, teachers, platform
// adoption %, avg accuracy, top subjects, and weekly trend.
b2bRouter.get(
  '/b2b/analytics/center-summary',
  requireAuth,
  requireRole('center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const centerId = req.user!.centerId;
      if (!centerId) {
        res.status(400).json({ error: 'no_center' });
        return;
      }

      // Total counts
      const { count: studentCount } = await supabaseAdmin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('center_id', centerId)
        .eq('role', 'student');

      const { count: groupCount } = await supabaseAdmin
        .from('groups')
        .select('id', { count: 'exact', head: true })
        .eq('center_id', centerId);

      const { count: teacherCount } = await supabaseAdmin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('center_id', centerId)
        .in('role', ['teacher', 'center_admin']);

      const { data: centerStudentRows, error: centerStudentsError } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('center_id', centerId)
        .eq('role', 'student');
      if (centerStudentsError) throw centerStudentsError;
      const centerStudentIds = (centerStudentRows ?? []).map((row) => row.id as string);

      const [practiceResult, mockResult] = centerStudentIds.length > 0
        ? await Promise.all([
            supabaseAdmin
              .from('practice_results')
              .select('user_id, subject_id, total_questions, correct_answers, completed_at')
              .in('user_id', centerStudentIds),
            supabaseAdmin
              .from('mock_exam_results')
              .select('user_id, subject_id, correct_answers, wrong_answers, unanswered, completed_at')
              .in('user_id', centerStudentIds),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (practiceResult.error) throw practiceResult.error;
      if (mockResult.error) throw mockResult.error;

      const practiceRows = practiceResult.data ?? [];
      const mockRows = mockResult.data ?? [];
      const sevenDaysAgo = new Date(sevenDaysAgoISO());
      const activeStudentIds = new Set<string>();
      for (const row of practiceRows) {
        if (new Date(row.completed_at) >= sevenDaysAgo) activeStudentIds.add(row.user_id);
      }
      for (const row of mockRows) {
        if (new Date(row.completed_at) >= sevenDaysAgo) activeStudentIds.add(row.user_id);
      }
      const activeStudents = activeStudentIds.size;

      // Active groups (with at least one student active)
      const { data: groupData } = await supabaseAdmin
        .from('groups')
        .select('id, group_students(student_id)')
        .eq('center_id', centerId);

      let groupsActive7d = 0;
      for (const g of groupData ?? []) {
        const groupStudentIds = (g.group_students ?? []).map((gs) => gs.student_id as string);
        if (groupStudentIds.some((id: string) => activeStudentIds.has(id))) groupsActive7d++;
      }

      // Platform adoption %
      const adoptionPercent = studentCount && studentCount > 0 ? Math.round((activeStudents / studentCount) * 100) : 0;

      let avgAccuracy: number | null = null;
      let totalQuestions = 0;
      let totalCorrect = 0;

      for (const r of practiceRows) {
        totalQuestions += r.total_questions;
        totalCorrect += r.correct_answers;
      }
      for (const r of mockRows) {
        totalQuestions += r.correct_answers + r.wrong_answers + r.unanswered;
        totalCorrect += r.correct_answers;
      }
      avgAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : null;

      // Top 5 subjects by attempts
      const subjectStats = new Map<string, number>();
      for (const r of practiceRows) {
        subjectStats.set(r.subject_id, (subjectStats.get(r.subject_id) ?? 0) + r.total_questions);
      }
      for (const r of mockRows) {
        if (!r.subject_id) continue;
        const attempts = r.correct_answers + r.wrong_answers + r.unanswered;
        subjectStats.set(r.subject_id, (subjectStats.get(r.subject_id) ?? 0) + attempts);
      }

      const topSubjects = Array.from(subjectStats.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([subjectId, attempts]) => ({ subjectId, attempts }));

      const weeklyTrend = buildWeeklyTrend(
        [
          ...practiceRows.map((r) => ({
            total_questions: r.total_questions,
            correct_answers: r.correct_answers,
            completed_at: r.completed_at,
          })),
          ...mockRows.map((r) => ({
            total_questions: r.correct_answers + r.wrong_answers + r.unanswered,
            correct_answers: r.correct_answers,
            completed_at: r.completed_at,
          })),
        ].filter((r) => new Date(r.completed_at) >= sevenDaysAgo)
      );

      res.json({
        totalStudents: studentCount ?? 0,
        activeStudents,
        totalGroups: groupCount ?? 0,
        groupsActive7d,
        totalTeachers: teacherCount ?? 0,
        adoptionPercent,
        avgAccuracy,
        topSubjects,
        weeklyTrend,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/b2b/teachers — invite a teacher into a center by phone. Callable
// by a center_admin (implicit own center — the centerId body field, if any,
// is ignored) or the platform superadmin (must pass centerId explicitly,
// since they have none of their own). This is how a center's first
// center_admin gets created too: the platform superadmin registers them
// with role: 'center_admin'.
//
// Reuses the exact same phone-lookup -> reconcile-existing-B2C -> ghost-
// create fallback as addStudentToGroup above (including its bug fix) so a
// teacher invite for a phone number that already has a real B2C student
// account links it instead of duplicating it.
b2bRouter.post('/b2b/teachers', requireAuth, requireRole('center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (typeof body.phoneNumber !== 'string' || !body.phoneNumber.trim()) {
      res.status(400).json({ error: 'invalid_phone_number' });
      return;
    }
    const role = body.role !== undefined ? body.role : 'teacher';
    if (!isTeacherRole(role)) {
      res.status(400).json({ error: 'invalid_role' });
      return;
    }

    let centerId: string | null;
    if (req.user!.role === 'superadmin') {
      if (typeof body.centerId !== 'string' || !body.centerId) {
        res.status(400).json({ error: 'invalid_center_id' });
        return;
      }
      centerId = body.centerId;
    } else {
      centerId = req.user!.centerId;
    }
    if (!centerId) {
      res.status(400).json({ error: 'no_center' });
      return;
    }

    // Only the platform superadmin may set a subject at invite time — a
    // center_admin inviting a peer can't also pick their sharing scope.
    let teachingSubject: SubjectId | null | undefined;
    if (req.user!.role === 'superadmin' && 'teachingSubject' in body) {
      if (body.teachingSubject !== null && !isSubjectId(body.teachingSubject)) {
        res.status(400).json({ error: 'invalid_teaching_subject' });
        return;
      }
      teachingSubject = body.teachingSubject;
    }

    const formattedPhone = normalizePhone(body.phoneNumber);
    if (!formattedPhone) {
      res.status(400).json({ error: 'invalid_phone_number' });
      return;
    }

    const { data: allocation, error: allocationError } = await supabaseAdmin
      .rpc('b2b_invite_teacher_atomic', {
        p_center_id: centerId,
        p_phone_number: formattedPhone,
        p_name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Teacher',
        p_telegram_username: typeof body.telegramUsername === 'string' ? body.telegramUsername : null,
        p_role: role,
        p_teaching_subject: teachingSubject ?? null,
        p_teaching_subject_provided: teachingSubject !== undefined,
        p_placeholder_telegram_id: -(Date.now() * 1000 + Math.floor(Math.random() * 1000)),
      })
      .single();
    if (allocationError) throw allocationError;

    if (allocation.status === 'user_in_another_center') {
      res.status(409).json({ error: 'user_in_another_center' });
      return;
    }
    if (allocation.status === 'tier_limit_exceeded') {
      res.status(429).json({ error: 'tier_limit_exceeded' });
      return;
    }
    if (allocation.status !== 'ok' || !allocation.profile_id) {
      throw new Error(`Unexpected teacher allocation status: ${allocation.status}`);
    }

    const teacherId = allocation.profile_id;
    if (allocation.first_overage) {
      await notifyCenterAdmins(centerId, `O'qituvchi limitiga yetildi`, `Qo'shimcha o'qituvchilar overage hisobiga qo'shilmoqda. Iltimos, paketni yangilang.`);
    }

    const { data: teacherRow, error: teacherError } = await supabaseAdmin
      .from('profiles')
      .select(TEACHER_SELECT)
      .eq('id', teacherId)
      .single();
    if (teacherError) throw teacherError;

    await notifyUsers({
      userIds: [teacherId],
      title: role === 'center_admin' ? "Markaz administratori sifatida qo'shildingiz" : "Markazga o'qituvchi sifatida qo'shildingiz",
      message: "Ta'lim markazingizdagi guruhlar va ish maydoni endi hisobingizda mavjud.",
      type: 'b2b',
      linkTo: 'dashboard',
      telegramText: role === 'center_admin'
        ? "🏫 Siz Milliy Sertifikat markaz administratori sifatida qo'shildingiz. Ilovani ochib markaz jamoasi va guruhlarini boshqarishingiz mumkin."
        : "🏫 Siz Milliy Sertifikat markaziga o'qituvchi sifatida qo'shildingiz. Ilovani ochib guruhlaringizni ko'rishingiz mumkin.",
    });

    res.status(201).json(mapProfileRowToB2BTeacher(teacherRow as unknown as TeacherProfileRow));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/b2b/teachers/:id/role — promote/demote between teacher and
// center_admin, within the same center only.
b2bRouter.patch(
  '/b2b/teachers/:id/role',
  requireAuth,
  requireRole('center_admin', 'superadmin'),
  async (req, res, next) => {
    try {
      const role = req.body?.role;
      if (!isTeacherRole(role)) {
        res.status(400).json({ error: 'invalid_role' });
        return;
      }

      const { data: target, error: findError } = await supabaseAdmin
        .from('profiles')
        .select('id, role, center_id')
        .eq('id', req.params.id)
        .maybeSingle();
      if (findError) throw findError;
      if (!target || !isTeacherRole(target.role)) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      if (req.user!.role !== 'superadmin' && target.center_id !== req.user!.centerId) {
        res.status(404).json({ error: 'not_found' });
        return;
      }

      const { data: updated, error: updateError } = await supabaseAdmin
        .from('profiles')
        .update({ role })
        .eq('id', req.params.id)
        .select(TEACHER_SELECT)
        .single();
      if (updateError) throw updateError;

      // user_role is a claim inside the access token, so a demotion only
      // takes effect once the old session can no longer be refreshed.
      if (role !== target.role) await revokeAllUserSessions(req.params.id);

      res.json(mapProfileRowToB2BTeacher(updated as unknown as TeacherProfileRow));
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/b2b/teachers/:id/subject — Auth: platform superadmin ONLY.
// Teachers do not pick their own subject (that used to be self-serve on the
// dashboard) — a teacher's subject is what scopes same-subject question/mock
// sharing (0011_teacher_subject_and_mock_visibility.sql), so it's assigned
// centrally rather than left to the teacher to game.
b2bRouter.patch('/b2b/teachers/:id/subject', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const subjectId = req.body?.teachingSubject;
    if (subjectId !== null && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_teaching_subject' });
      return;
    }
    const normalizedSubjectId = subjectId === null ? null : subjectId as SubjectId;

    const { data: target, error: findError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, name, teaching_subject')
      .eq('id', req.params.id)
      .maybeSingle();
    if (findError) throw findError;
    if (!target || !isTeacherRole(target.role)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({ teaching_subject: normalizedSubjectId })
      .eq('id', req.params.id)
      .select(TEACHER_SELECT)
      .single();
    if (updateError) throw updateError;

    if ((target.teaching_subject ?? null) !== normalizedSubjectId) {
      const oldSubjectName = target.teaching_subject
        ? (SUBJECTS_DATA[target.teaching_subject as SubjectId]?.name ?? target.teaching_subject)
        : 'belgilanmagan';
      const newSubjectName = normalizedSubjectId ? SUBJECTS_DATA[normalizedSubjectId]?.name ?? normalizedSubjectId : 'belgilanmagan';
      await notifyUsers({
        userIds: [target.id],
        title: "O'qitish faningiz yangilandi",
        message: `Platforma administratori faningizni ${oldSubjectName} dan ${newSubjectName} ga o'zgartirdi.`,
        type: 'b2b',
        linkTo: 'profile',
        telegramText: `📚 O'qitish faningiz yangilandi\n\n${oldSubjectName} → ${newSubjectName}\n\nBu o'zgarish siz ko'radigan va ulashadigan markaz savollarini yangilaydi.`,
      });
    }

    res.json(mapProfileRowToB2BTeacher(updated as unknown as TeacherProfileRow));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/b2b/teachers/:id — revoke a teacher's center access
// (center_id -> null, role -> student — they become a plain B2C account
// again, not deleted). Blocked if they still own groups with students, so
// a roster/analytics history never gets silently orphaned.
b2bRouter.delete('/b2b/teachers/:id', requireAuth, requireRole('center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const { data: target, error: findError } = await supabaseAdmin
      .from('profiles')
      .select('id, role, center_id')
      .eq('id', req.params.id)
      .maybeSingle();
    if (findError) throw findError;
    if (!target || !isTeacherRole(target.role)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (req.user!.role !== 'superadmin' && target.center_id !== req.user!.centerId) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const { data: ownedGroups, error: groupsError } = await supabaseAdmin
      .from('groups')
      .select('id, group_students(id)')
      .eq('teacher_id', req.params.id);
    if (groupsError) throw groupsError;
    const hasStudents = (ownedGroups ?? []).some((g) => ((g as { group_students: unknown[] }).group_students ?? []).length > 0);
    if (hasStudents) {
      res.status(409).json({ error: 'owns_groups_with_students' });
      return;
    }

    const { error: revokeError } = await supabaseAdmin
      .from('profiles')
      .update({ center_id: null, role: 'student' })
      .eq('id', req.params.id);
    if (revokeError) throw revokeError;

    // Both role and center_id are access-token claims; without this the
    // demoted teacher keeps a token scoped to the center they just left.
    await revokeAllUserSessions(req.params.id);

    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Custom Question Bank (B2B-authored questions)
// ============================================================================

// POST /api/questions/english-audio-upload-intent
//
// The binary goes directly from the teacher's browser to private Supabase
// Storage using this short-lived, single-object upload URL.  This avoids
// Vercel's function request-body limits while still keeping teachers from
// choosing arbitrary bucket paths or public URLs.
b2bRouter.post('/questions/english-audio-upload-intent', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    if (!req.user!.centerId && req.user!.role !== 'superadmin') {
      res.status(400).json({ error: 'no_center' });
      return;
    }
    try {
      await enforce(`english-audio-upload:${req.user!.id}`, 12, 60);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const mimeType = req.body?.mimeType;
    const sizeBytes = req.body?.sizeBytes;
    if (typeof mimeType !== 'string' || !ENGLISH_AUDIO_TYPES[mimeType]) {
      res.status(400).json({ error: 'unsupported_audio_type' });
      return;
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > ENGLISH_AUDIO_MAX_BYTES) {
      res.status(400).json({ error: 'invalid_audio_size' });
      return;
    }

    const centerId = req.user!.role === 'superadmin' ? null : req.user!.centerId;
    const storagePath = `${englishAudioPrefix(req.user!.id, centerId)}${crypto.randomUUID()}.${ENGLISH_AUDIO_TYPES[mimeType]}`;
    const { data, error } = await supabaseAdmin.storage
      .from(ENGLISH_AUDIO_BUCKET)
      .createSignedUploadUrl(storagePath);
    if (error || !data?.signedUrl) throw error ?? new Error('signed_upload_url_missing');

    // Supabase currently returns an absolute signed URL, but normalise older
    // client responses too so the browser never needs the project's anon key.
    const uploadUrl = data.signedUrl.startsWith('http')
      ? data.signedUrl
      : `${process.env.SUPABASE_URL!.replace(/\/$/, '')}/storage/v1${data.signedUrl}`;
    res.status(201).json({ storagePath, uploadUrl, expiresInSeconds: 2 * 60 * 60, maxBytes: ENGLISH_AUDIO_MAX_BYTES });
  } catch (err) {
    next(err);
  }
});

// POST /api/questions/english-audio-delete — best-effort cleanup for a file
// uploaded while authoring but never attached to a saved question.  The path
// is constrained to the caller's own prefix; no user can delete another
// teacher's listening material.
b2bRouter.post('/questions/english-audio-delete', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const centerId = req.user!.role === 'superadmin' ? null : req.user!.centerId;
    if (!isOwnEnglishAudioPath(req.body?.storagePath, req.user!.id, centerId)) {
      res.status(400).json({ error: 'invalid_english_audio_reference' });
      return;
    }
    const { error } = await supabaseAdmin.storage.from(ENGLISH_AUDIO_BUCKET).remove([req.body.storagePath]);
    if (error) throw error;
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// POST /api/questions/image-upload-intent
//
// Same shape as the English audio intent above: the binary goes straight from
// the author's browser to Storage through a short-lived, single-object signed
// URL, so no teacher ever picks their own bucket path and the file never
// crosses the serverless function body limit.
//
// Unlike listening audio, the diagram bucket is public-read (see
// 20260922152000_add_question_image_storage.sql) — questions.image_url is a
// stored URL that has to keep working, and a signed one expires. The public
// URL is therefore returned here, at upload time.
b2bRouter.post('/questions/image-upload-intent', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    if (!req.user!.centerId && req.user!.role !== 'superadmin') {
      res.status(400).json({ error: 'no_center' });
      return;
    }
    try {
      await enforce(`question-image-upload:${req.user!.id}`, 30, 60);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const mimeType = req.body?.mimeType;
    const sizeBytes = req.body?.sizeBytes;
    if (typeof mimeType !== 'string' || !QUESTION_IMAGE_TYPES[mimeType]) {
      res.status(400).json({ error: 'unsupported_image_type' });
      return;
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > QUESTION_IMAGE_MAX_BYTES) {
      res.status(400).json({ error: 'invalid_image_size' });
      return;
    }

    const centerId = req.user!.role === 'superadmin' ? null : req.user!.centerId;
    const storagePath = `${questionImagePrefix(req.user!.id, centerId)}${crypto.randomUUID()}.${QUESTION_IMAGE_TYPES[mimeType]}`;
    const { data, error } = await supabaseAdmin.storage
      .from(QUESTION_IMAGE_BUCKET)
      .createSignedUploadUrl(storagePath);
    if (error || !data?.signedUrl) throw error ?? new Error('signed_upload_url_missing');

    const uploadUrl = data.signedUrl.startsWith('http')
      ? data.signedUrl
      : `${process.env.SUPABASE_URL!.replace(/\/$/, '')}/storage/v1${data.signedUrl}`;
    const { data: published } = supabaseAdmin.storage.from(QUESTION_IMAGE_BUCKET).getPublicUrl(storagePath);
    res.status(201).json({
      storagePath,
      uploadUrl,
      publicUrl: published.publicUrl,
      maxBytes: QUESTION_IMAGE_MAX_BYTES,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/questions/image-delete — best-effort cleanup for an image
// uploaded while authoring but never attached to a saved question. Scoped to
// the caller's own prefix.
b2bRouter.post('/questions/image-delete', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const centerId = req.user!.role === 'superadmin' ? null : req.user!.centerId;
    if (!isOwnQuestionImagePath(req.body?.storagePath, req.user!.id, centerId)) {
      res.status(400).json({ error: 'invalid_question_image_reference' });
      return;
    }
    const { error } = await supabaseAdmin.storage.from(QUESTION_IMAGE_BUCKET).remove([req.body.storagePath]);
    if (error) throw error;
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// GET /api/questions/:id/audio-url — a playable five-minute URL after the
// caller has passed the same RLS question visibility check as normal content
// delivery. Students must name their own practice session or mock attempt
// containing this question. The permanent Storage path is never returned to
// students.
b2bRouter.get('/questions/:id/audio-url', requireAuth, async (req, res, next) => {
  try {
    const db = userClient(req);
    // Visibility is still decided by the caller's own RLS view of the row.
    // authoring_context is not in the column grant for `authenticated`
    // (20260824103000_harden_client_data_boundaries.sql keeps answer-bearing
    // columns off the browser role), so asking for it on this client made the
    // route 500 for every student — the media path is read separately with
    // the service role only after the visibility check above has passed.
    const { data: visible, error } = await db
      .from('questions')
      .select('id, center_id, created_by')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!visible) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const { data: question, error: contextError } = await supabaseAdmin
      .from('questions')
      .select('id, center_id, created_by, authoring_context')
      .eq('id', visible.id)
      .maybeSingle();
    if (contextError) throw contextError;
    const context = question?.authoring_context as QuestionAuthoringContext | null;
    if (!question || !context || context.module !== 'listening'
      || !isOwnEnglishAudioPath(context.audioStoragePath, question.created_by ?? '', question.center_id)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    // A visible question is not enough to mint an audio URL. For students,
    // the file is available only while reviewing or taking a practice
    // session that actually contains that question. This prevents a logged-in
    // account from enumerating the question bank and turning it into a bulk
    // audio download endpoint. Staff retain access to their managed content.
    const isStaff = ['teacher', 'center_admin', 'superadmin'].includes(req.user!.role);
    if (!isStaff) {
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const practiceSessionId = typeof req.query.practiceSessionId === 'string' ? req.query.practiceSessionId : '';
      // A mock attempt is the other place a student is legitimately holding a
      // listening question: its question set is server-fixed at start and
      // owned by one user, so it grants exactly the same narrow entitlement
      // as a practice session containing the question — and no more.
      const mockAttemptId = typeof req.query.mockAttemptId === 'string' ? req.query.mockAttemptId : '';
      if (!UUID_RE.test(practiceSessionId) && !UUID_RE.test(mockAttemptId)) {
        res.status(400).json({ error: 'practice_session_required' });
        return;
      }
      let entitled = false;
      if (UUID_RE.test(practiceSessionId)) {
        const { data: session, error: sessionError } = await db
          .from('practice_sessions')
          .select('id')
          .eq('id', practiceSessionId)
          .eq('user_id', req.user!.id)
          .contains('question_ids', [question.id])
          .maybeSingle();
        if (sessionError) throw sessionError;
        entitled = Boolean(session);
      } else {
        // mock_exam_attempts is revoked from every browser role (see
        // 20260824064907_mock_exam_attempts.sql), so this ownership check
        // has to run on the service-role client.
        const { data: attempt, error: attemptError } = await supabaseAdmin
          .from('mock_exam_attempts')
          .select('id')
          .eq('id', mockAttemptId)
          .eq('user_id', req.user!.id)
          .contains('question_ids', [question.id])
          .maybeSingle();
        if (attemptError) throw attemptError;
        entitled = Boolean(attempt);
      }
      if (!entitled) {
        res.status(403).json({ error: 'audio_not_available_for_session' });
        return;
      }
      try {
        await enforce(`english-audio-read:${req.user!.id}`, 30, 300);
      } catch (err) {
        if (err instanceof RateLimitedError) {
          res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
          return;
        }
        throw err;
      }
    }
    const { data: signed, error: signError } = await supabaseAdmin.storage
      .from(ENGLISH_AUDIO_BUCKET)
      .createSignedUrl(context.audioStoragePath, 5 * 60);
    if (signError || !signed?.signedUrl) throw signError ?? new Error('signed_read_url_missing');
    res.json({ url: signed.signedUrl, expiresInSeconds: 5 * 60 });
  } catch (err) {
    next(err);
  }
});

// POST /api/questions — Auth: teacher/superadmin. Mirrors
// addCustomQuestion(question).
b2bRouter.post('/questions', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    if (!req.user!.centerId && req.user!.role !== 'superadmin') {
      res.status(400).json({ error: 'no_center' });
      return;
    }

    const body = req.body ?? {};
    if (!isSubjectId(body.subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (typeof body.topicId !== 'string' || !body.topicId) {
      res.status(400).json({ error: 'invalid_topic_id' });
      return;
    }
    const validatedSubjectId = body.subjectId as SubjectId;
    if (!SUBJECTS_DATA[validatedSubjectId].topics.some((topic) => topic.id === body.topicId)) {
      res.status(400).json({ error: 'topic_subject_mismatch' });
      return;
    }
    if (!(DIFFICULTIES as readonly string[]).includes(body.difficulty)) {
      res.status(400).json({ error: 'invalid_difficulty' });
      return;
    }
    if (typeof body.questionText !== 'string' || !body.questionText.trim() || body.questionText.length > 20_000) {
      res.status(400).json({ error: 'invalid_question_text' });
      return;
    }
    if (!validateAuthoringContext(body.authoringContext, body.subjectId)) {
      res.status(400).json({ error: 'invalid_authoring_context' });
      return;
    }
    const englishContextError = await validateEnglishContextOwnership(
      body.authoringContext,
      validatedSubjectId,
      body.topicId,
      req.user!.id,
      req.user!.role === 'superadmin' ? null : req.user!.centerId
    );
    if (englishContextError) {
      res.status(400).json({ error: englishContextError });
      return;
    }
    const isOpenQuestion = Boolean(body.isOpenQuestion);
    const authoredType = body.authoringContext?.questionType as QuestionAuthoringContext['questionType'] | undefined;
    if (validatedSubjectId === 'english' && authoredType && (isOpenQuestion !== (authoredType !== 'multiple_choice'))) {
      res.status(400).json({ error: 'english_question_type_shape_mismatch' });
      return;
    }
    const visibility = body.visibility === 'private' ? 'private' : 'center';
    if (!isOpenQuestion && !validateQuestionOptions(body.options)) {
      res.status(400).json({ error: 'invalid_options' });
      return;
    }
    if (!isOpenQuestion && (!(OPTION_IDS as readonly string[]).includes(body.correctOptionId) || !body.options.some((option: { id?: unknown }) => option.id === body.correctOptionId))) {
      res.status(400).json({ error: 'invalid_correct_option_id' });
      return;
    }
    if (body.explanation !== undefined && (typeof body.explanation !== 'string' || body.explanation.length > 20_000)) {
      res.status(400).json({ error: 'invalid_explanation' });
      return;
    }
    if (!validateOptionalHttpUrl(body.imageUrl)) {
      res.status(400).json({ error: 'invalid_image_url' });
      return;
    }
    if (body.formulaHint !== undefined && (typeof body.formulaHint !== 'string' || body.formulaHint.length > 5_000)) {
      res.status(400).json({ error: 'invalid_formula_hint' });
      return;
    }
    if (body.svgDiagramType !== undefined && body.svgDiagramType !== null && !(DIAGRAM_TYPES as readonly unknown[]).includes(body.svgDiagramType)) {
      res.status(400).json({ error: 'invalid_svg_diagram_type' });
      return;
    }

    // AppContext used `custom_q_${Date.now()}`; a random suffix is added
    // here to avoid same-millisecond collisions under concurrent PM2
    // workers (id is the text primary key, not a generated uuid).
    const id = `custom_q_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

    const isGlobalQuestion = req.user!.role === 'superadmin';
    // Direct question-table writes are intentionally unavailable to browser
    // clients. This route has already enforced role, center and content
    // validation, so the trusted server performs the narrowly scoped insert.
    const { data, error } = await supabaseAdmin
      .from('questions')
      .insert({
        id,
        subject_id: body.subjectId,
        topic_id: body.topicId,
        subtopic: body.subtopic ?? null,
        difficulty: body.difficulty,
        question_text: body.questionText,
        question_uz_text: body.questionUzText ?? null,
        image_url: body.imageUrl ?? null,
        svg_diagram_type: body.svgDiagramType ?? null,
        options: isOpenQuestion ? [] : body.options,
        correct_option_id: isOpenQuestion ? null : body.correctOptionId,
        explanation: body.explanation?.trim() ?? '',
        formula_hint: body.formulaHint ?? null,
        is_open_question: isOpenQuestion,
        open_answer_type: body.openAnswerType ?? null,
        sub_parts: body.subParts ?? null,
        authoring_context: body.authoringContext ?? {},
        is_b2b_custom: !isGlobalQuestion,
        visibility,
        created_by: req.user!.id,
        center_id: isGlobalQuestion ? null : req.user!.centerId,
      })
      .select('*')
      .single();
    if (error) throw error;

    res.status(201).json(mapQuestionRow(data as unknown as QuestionRow, true, true));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/questions/:id — Auth: teacher/superadmin. Mirrors
// deleteQuestion(questionId). Only allowed for custom questions owned by
// the caller's center.
b2bRouter.delete('/questions/:id', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    // Deliberate exception to the file's general 404-not-403
    // tenant-isolation convention: this endpoint's own doc in
    // API_CONTRACT.md explicitly specifies "403 if question is a
    // standard-bank (non-custom) question or belongs to another center" —
    // not 404. Standard-bank rows and other centers' custom questions are
    // invisible to the caller's RLS-scoped client either way
    // (questions_select only exposes is_b2b_custom=false OR
    // center_id=own), so a service-role lookup is needed first just to
    // distinguish "doesn't exist anywhere" (404) from "exists but isn't
    // this caller's to delete" (403, per the literal spec).
    const { data: existing, error: findError } = await supabaseAdmin
      .from('questions')
      .select('id, is_b2b_custom, center_id, created_by')
      .eq('id', req.params.id)
      .maybeSingle();
    if (findError) throw findError;

    if (!existing) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const canManagePlatformAuthored = req.user!.role === 'superadmin' && !existing.is_b2b_custom && existing.created_by !== null;
    const canManageCustom = existing.is_b2b_custom
      && (req.user!.role === 'superadmin'
        || (existing.center_id === req.user!.centerId
          && (req.user!.role === 'center_admin' || existing.created_by === req.user!.id)));
    if ((!existing.is_b2b_custom && !canManagePlatformAuthored) || (existing.is_b2b_custom && !canManageCustom)) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const { data: deleted, error: deleteError } = await supabaseAdmin.from('questions').delete().eq('id', req.params.id).select('id');
    if (deleteError) throw deleteError;
    if (!deleted || deleted.length === 0) {
      // A concurrent delete can make the validated row disappear here.
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// PATCH /api/questions/:id — Auth: teacher/superadmin. Update a custom question.
// Only allowed for custom questions owned by the caller's center.
// Supports the same validated shape as create, including English authoring
// context and open-answer questions.
b2bRouter.patch('/questions/:id', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const {
      subjectId,
      topicId,
      questionText,
      options,
      correctOptionId,
      difficulty,
      explanation,
      isOpenQuestion,
      openAnswerType,
      subParts,
      authoringContext,
      imageUrl,
      formulaHint,
      svgDiagramType,
      visibility,
    } = req.body;

    // Same ownership check as DELETE — service-role lookup first
    const { data: existing, error: findError } = await supabaseAdmin
      .from('questions')
      .select('id, is_b2b_custom, center_id, subject_id, topic_id, created_by, is_open_question')
      .eq('id', req.params.id)
      .maybeSingle();
    if (findError) throw findError;

    if (!existing) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const canManagePlatformAuthored = req.user!.role === 'superadmin' && !existing.is_b2b_custom && existing.created_by !== null;
    const canManageCustom = existing.is_b2b_custom
      && (req.user!.role === 'superadmin'
        || (existing.center_id === req.user!.centerId
          && (req.user!.role === 'center_admin' || existing.created_by === req.user!.id)));
    if ((!existing.is_b2b_custom && !canManagePlatformAuthored) || (existing.is_b2b_custom && !canManageCustom)) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    // Build update object with only provided fields
    const updates: TableUpdate<'questions'> = {};
    if (subjectId !== undefined) {
      if (!isSubjectId(subjectId)) {
        res.status(400).json({ error: 'invalid_subject_id' });
        return;
      }
      updates.subject_id = subjectId;
    }
    if (topicId !== undefined) {
      if (typeof topicId !== 'string' || !topicId) {
        res.status(400).json({ error: 'invalid_topic_id' });
        return;
      }
      updates.topic_id = topicId;
    }
    const effectiveSubject = (subjectId ?? existing.subject_id) as SubjectId;
    const effectiveTopic = topicId ?? existing.topic_id;
    if (!SUBJECTS_DATA[effectiveSubject].topics.some((topic) => topic.id === effectiveTopic)) {
      res.status(400).json({ error: 'topic_subject_mismatch' });
      return;
    }
    if (questionText !== undefined) {
      if (typeof questionText !== 'string' || !questionText.trim() || questionText.length > 20_000) {
        res.status(400).json({ error: 'invalid_question_text' });
        return;
      }
      updates.question_text = questionText.trim();
    }
    if (options !== undefined) {
      if (isOpenQuestion ? !Array.isArray(options) || options.length !== 0 : !validateQuestionOptions(options)) {
        res.status(400).json({ error: 'invalid_options' });
        return;
      }
      updates.options = options;
    }
    if (correctOptionId !== undefined || isOpenQuestion === true) {
      if (isOpenQuestion === true) updates.correct_option_id = null;
      else if (!(OPTION_IDS as readonly string[]).includes(correctOptionId)) {
        res.status(400).json({ error: 'invalid_correct_option_id' });
        return;
      } else updates.correct_option_id = correctOptionId;
    }
    if (difficulty !== undefined) {
      if (!(DIFFICULTIES as readonly string[]).includes(difficulty)) {
        res.status(400).json({ error: 'invalid_difficulty' });
        return;
      }
      updates.difficulty = difficulty;
    }
    if (explanation !== undefined) {
      if (typeof explanation !== 'string' || explanation.length > 20_000) {
        res.status(400).json({ error: 'invalid_explanation' });
        return;
      }
      updates.explanation = explanation;
    }
    if (imageUrl !== undefined) {
      if (!validateOptionalHttpUrl(imageUrl)) {
        res.status(400).json({ error: 'invalid_image_url' });
        return;
      }
      updates.image_url = imageUrl || null;
    }
    if (formulaHint !== undefined) {
      if (formulaHint !== null && (typeof formulaHint !== 'string' || formulaHint.length > 5_000)) {
        res.status(400).json({ error: 'invalid_formula_hint' });
        return;
      }
      updates.formula_hint = formulaHint || null;
    }
    if (svgDiagramType !== undefined) {
      if (svgDiagramType !== null && svgDiagramType !== '' && !(DIAGRAM_TYPES as readonly unknown[]).includes(svgDiagramType)) {
        res.status(400).json({ error: 'invalid_svg_diagram_type' });
        return;
      }
      updates.svg_diagram_type = svgDiagramType || null;
    }
    if (visibility !== undefined) {
      if (visibility !== 'private' && visibility !== 'center') {
        res.status(400).json({ error: 'invalid_visibility' });
        return;
      }
      updates.visibility = visibility;
    }
    if (isOpenQuestion !== undefined) updates.is_open_question = Boolean(isOpenQuestion);
    if (openAnswerType !== undefined) updates.open_answer_type = openAnswerType;
    if (subParts !== undefined) updates.sub_parts = subParts;
    if (authoringContext !== undefined) {
      if (!validateAuthoringContext(authoringContext, effectiveSubject)) {
        res.status(400).json({ error: 'invalid_authoring_context' });
        return;
      }
      const englishContextError = await validateEnglishContextOwnership(
        authoringContext,
        effectiveSubject,
        effectiveTopic,
        existing.created_by ?? '',
        existing.center_id
      );
      if (englishContextError) {
        res.status(400).json({ error: englishContextError });
        return;
      }
      const effectiveOpenQuestion = isOpenQuestion === undefined ? existing.is_open_question : Boolean(isOpenQuestion);
      const authoredType = (authoringContext as QuestionAuthoringContext).questionType;
      if (effectiveSubject === 'english' && authoredType && (effectiveOpenQuestion !== (authoredType !== 'multiple_choice'))) {
        res.status(400).json({ error: 'english_question_type_shape_mismatch' });
        return;
      }
      updates.authoring_context = authoringContext as Database['public']['Tables']['questions']['Update']['authoring_context'];
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from('questions')
      .update(updates)
      .eq('id', req.params.id)
      .select('*');
    if (updateError) throw updateError;
    if (!updated || updated.length === 0) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    res.json(mapQuestionRow(updated[0] as unknown as QuestionRow, true, true));
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Custom Mock Exam Creation (B2B-authored, teacher/superadmin)
// ============================================================================

// ============================================================================
// Moderation & Safety (superadmin only)
// ============================================================================

// GET /api/superadmin/question-reports — Auth: superadmin. Flagged questions
// and their report counts across the platform.
b2bRouter.get('/superadmin/question-reports', requireAuth, requireRole('superadmin'), async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('question_reports')
      .select('id, question_id, questions(id, question_text), user_id, comment, status, created_at')
      .eq('status', 'open')
      .order('created_at', { ascending: false });
    if (error) throw error;

    const items = (data ?? []).map((row) => ({
      id: row.id,
      questionId: row.question_id,
      questionText: row.questions?.question_text ?? '',
      reportedBy: row.user_id,
      reason: row.comment,
      flaggedAt: row.created_at,
      count: 1, // Aggregated count would require GROUP BY in the query
    }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/superadmin/question-reports/:id — mark report as resolved
b2bRouter.patch(
  '/superadmin/question-reports/:id',
  requireAuth,
  requireRole('superadmin'),
  async (req, res, next) => {
    try {
      const resolved = req.body?.resolved ?? true;
      const { error } = await supabaseAdmin
        .from('question_reports')
        .update({
          status: resolved ? 'resolved' : 'open',
          resolved_at: resolved ? new Date().toISOString() : null,
        })
        .eq('id', req.params.id);
      if (error) throw error;
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/superadmin/students/:studentId/suspend — suspend a student account
b2bRouter.patch(
  '/superadmin/students/:studentId/suspend',
  requireAuth,
  requireRole('superadmin'),
  async (req, res, next) => {
    try {
      const suspended = req.body?.suspended ?? true;
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({ suspended_at: suspended ? new Date().toISOString() : null })
        .eq('id', req.params.studentId)
        .select('id, name, suspended_at')
        .single();
      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      // Writing the column alone does not end the session: /api/auth/refresh
      // mints off a cookie. Un-suspending deliberately does not restore the
      // old tokens — the account logs in again.
      if (suspended) await revokeAllUserSessions(data.id);
      res.json({ id: data.id, name: data.name, suspendedAt: data.suspended_at });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/superadmin/teachers/:teacherId/suspend — suspend a teacher account
b2bRouter.patch(
  '/superadmin/teachers/:teacherId/suspend',
  requireAuth,
  requireRole('superadmin'),
  async (req, res, next) => {
    try {
      const suspended = req.body?.suspended ?? true;
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update({ suspended_at: suspended ? new Date().toISOString() : null })
        .eq('id', req.params.teacherId)
        .select('id, name, suspended_at')
        .single();
      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      if (suspended) await revokeAllUserSessions(data.id);
      res.json({ id: data.id, name: data.name, suspendedAt: data.suspended_at });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/superadmin/suspended-accounts — list all suspended users
b2bRouter.get('/superadmin/suspended-accounts', requireAuth, requireRole('superadmin'), async (_req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, name, role, suspended_at')
      .not('suspended_at', 'is', null)
      .order('suspended_at', { ascending: false });
    if (error) throw error;

    const items = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      role: row.role,
      suspendedAt: row.suspended_at,
    }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// POST /api/mock-exams — Auth: teacher/superadmin. Mirrors
// createCustomMockExam(def). Listed under "Mock Exams" in API_CONTRACT.md
// rather than the "B2B" section, but explicitly in scope for this route
// file per the migration task ("Custom mock exam creation").
b2bRouter.post('/mock-exams', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    if (!req.user!.centerId) {
      res.status(400).json({ error: 'no_center' });
      return;
    }

    const body = req.body ?? {};
    if (typeof body.title !== 'string' || !body.title.trim()) {
      res.status(400).json({ error: 'invalid_title' });
      return;
    }
    const subjectIdRaw = body.subjectId;
    if (subjectIdRaw !== 'all' && !isSubjectId(subjectIdRaw)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (typeof body.questionCount !== 'number' || body.questionCount <= 0) {
      res.status(400).json({ error: 'invalid_question_count' });
      return;
    }
    if (typeof body.durationMinutes !== 'number' || body.durationMinutes <= 0) {
      res.status(400).json({ error: 'invalid_duration_minutes' });
      return;
    }
    if (typeof body.passingScore !== 'number') {
      res.status(400).json({ error: 'invalid_passing_score' });
      return;
    }

    const rawFixedQuestionIds: unknown[] = Array.isArray(body.fixedQuestionIds) ? body.fixedQuestionIds : [];
    const fixedQuestionIds: string[] = Array.isArray(body.fixedQuestionIds)
      ? [...new Set<string>(rawFixedQuestionIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())))]
      : [];
    if (fixedQuestionIds.length > 100 || (body.fixedQuestionIds !== undefined && fixedQuestionIds.length !== body.fixedQuestionIds.length)) {
      res.status(400).json({ error: 'invalid_fixed_question_ids' });
      return;
    }
    if (fixedQuestionIds.length > 0) {
      const { data: questionRows, error: questionsError } = await supabaseAdmin
        .from('questions')
        .select('id, center_id, created_by, visibility, is_b2b_custom')
        .in('id', fixedQuestionIds);
      if (questionsError) throw questionsError;
      const manageable = (questionRows ?? []).filter((question) =>
        question.is_b2b_custom
        && question.center_id === req.user!.centerId
        && (question.visibility === 'center'
          || question.created_by === req.user!.id
          || req.user!.role === 'center_admin'
          || req.user!.role === 'superadmin')
      );
      if (manageable.length !== fixedQuestionIds.length) {
        res.status(400).json({ error: 'invalid_fixed_question_ids' });
        return;
      }
    }

    const db = userClient(req);

    if (body.assignedGroupId) {
      // "assignable to a group they own" — RLS-scoped lookup: a group id
      // outside this caller's ownership/center resolves to zero rows,
      // surfaced as 404 per the tenant-isolation convention rather than
      // silently assigning the mock to a group the caller can't see.
      const { data: group, error: groupError } = await db
        .from('groups')
        .select('id')
        .eq('id', body.assignedGroupId)
        .maybeSingle();
      if (groupError) throw groupError;
      if (!group) {
        res.status(404).json({ error: 'group_not_found' });
        return;
      }
    }

    const { data: caller, error: callerError } = await db.from('profiles').select('name').eq('id', req.user!.id).single();
    if (callerError) throw callerError;

    // AppContext used `custom_mock_${Date.now()}`; a random suffix is added
    // for the same same-millisecond-collision reason as the question id
    // above.
    const id = `custom_mock_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

    // mock_exam_definitions_insert (0002_rls.sql) requires type='b2b_custom',
    // center_id=auth_center_id(), created_by=auth.uid() — backed by RLS as
    // defense-in-depth on top of the requireRole check above.
    const { data, error } = await db
      .from('mock_exam_definitions')
      .insert({
        id,
        title: body.title.trim(),
        subject_id: subjectIdRaw === 'all' ? null : subjectIdRaw,
        type: 'b2b_custom',
        question_count: body.questionCount,
        fixed_question_ids: fixedQuestionIds,
        duration_minutes: body.durationMinutes,
        description: typeof body.description === 'string' ? body.description : '',
        passing_score: body.passingScore,
        assigned_group_id: body.assignedGroupId ?? null,
        created_by: req.user!.id,
        center_id: req.user!.centerId,
        is_public: Boolean(body.isPublic),
      })
      .select('*')
      .single();
    if (error) throw error;

    res.status(201).json(mapMockExamDefinitionRow(data as MockExamDefinitionRow, caller.name));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/mock-exams/:id — teacher-owned custom test settings and its
// ordered question set. The RLS-scoped lookup prevents cross-center access;
// the explicit owner check keeps one teacher from silently changing another
// teacher's private test.
b2bRouter.patch('/mock-exams/:id', requireAuth, requireRole('teacher', 'center_admin', 'superadmin'), async (req, res, next) => {
  try {
    const db = userClient(req);
    const { data: existing, error: existingError } = await db
      .from('mock_exam_definitions')
      .select('id, created_by, center_id, type')
      .eq('id', req.params.id)
      .eq('type', 'b2b_custom')
      .maybeSingle();
    if (existingError) throw existingError;
    if (!existing || existing.center_id !== req.user!.centerId) {
      res.status(404).json({ error: 'mock_not_found' });
      return;
    }
    if (req.user!.role === 'teacher' && existing.created_by !== req.user!.id) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }

    const body = req.body ?? {};
    const updates: TableUpdate<'mock_exam_definitions'> = {};
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        res.status(400).json({ error: 'invalid_title' });
        return;
      }
      updates.title = body.title.trim();
    }
    if (body.description !== undefined) {
      if (typeof body.description !== 'string') {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      updates.description = body.description;
    }
    if (body.durationMinutes !== undefined) {
      if (!Number.isInteger(body.durationMinutes) || body.durationMinutes < 1 || body.durationMinutes > 300) {
        res.status(400).json({ error: 'invalid_duration_minutes' });
        return;
      }
      updates.duration_minutes = body.durationMinutes;
    }
    if (body.fixedQuestionIds !== undefined) {
      if (!Array.isArray(body.fixedQuestionIds) || body.fixedQuestionIds.length < 1 || body.fixedQuestionIds.length > 100) {
        res.status(400).json({ error: 'invalid_fixed_question_ids' });
        return;
      }
      const rawIds = body.fixedQuestionIds as unknown[];
      const ids = [...new Set<string>(rawIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())))];
      if (ids.length !== body.fixedQuestionIds.length) {
        res.status(400).json({ error: 'invalid_fixed_question_ids' });
        return;
      }
      const { data: questionRows, error: questionsError } = await supabaseAdmin
        .from('questions')
        .select('id, center_id, created_by, visibility, is_b2b_custom')
        .in('id', ids);
      if (questionsError) throw questionsError;
      const allowed = (questionRows ?? []).filter((question) => question.is_b2b_custom && question.center_id === req.user!.centerId && (
        question.visibility === 'center' || question.created_by === req.user!.id || req.user!.role !== 'teacher'
      ));
      if (allowed.length !== ids.length) {
        res.status(400).json({ error: 'invalid_fixed_question_ids' });
        return;
      }
      updates.fixed_question_ids = ids;
      updates.question_count = ids.length;
    }
    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }
    const { data, error } = await db
      .from('mock_exam_definitions')
      .update(updates)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json(mapMockExamDefinitionRow(data as MockExamDefinitionRow, null));
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Darslar authoring — units, topic filing/ordering and lesson explanations.
//
// Auth: requireAuth + requireRole('superadmin') on every route below. That pair
// is the ONLY thing protecting these — `units` and `topics` have no client
// write policy and no write grant at all
// (20260920130000_add_curriculum_units_and_lessons.sql), so every mutation here
// runs on the service-role client after this gate has already established
// authorization. Nothing below may be relaxed to requireAuth alone.
//
// Mounted under /superadmin/ deliberately: app.ts's PRODUCT_MODE=b2c guard
// 404s that prefix, so a student-only deployment never exposes an authoring
// surface at all.
// ============================================================================

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOPIC_ID_RE = /^[a-z0-9_]{3,120}$/;
const UNIT_NAME_MAX = 200;
const UNIT_DESCRIPTION_MAX = 5000;
const TOPIC_EXPLANATION_MAX = 50_000;
const REORDER_MAX = 1000;

type CurriculumUnitRow = Database['public']['Tables']['units']['Row'];
type CurriculumTopicRow = Database['public']['Tables']['topics']['Row'];

function mapUnitRow(row: CurriculumUnitRow) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    name: row.name,
    description: row.description,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuthoredTopicRow(row: CurriculumTopicRow) {
  return {
    id: row.id,
    subjectId: row.subject_id,
    unitId: row.unit_id,
    name: row.name,
    description: row.description,
    iconName: row.icon_name,
    sortOrder: row.sort_order,
    explanation: row.explanation,
    explanationUpdatedAt: row.explanation_updated_at,
  };
}

function readTrimmedString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function readSortOrder(value: unknown): number | null {
  if (!Number.isInteger(value)) return null;
  const n = value as number;
  if (n < 0 || n > 100_000) return null;
  return n;
}

function readIdList(value: unknown, pattern: RegExp): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > REORDER_MAX) return null;
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !pattern.test(entry)) return null;
    ids.push(entry);
  }
  if (new Set(ids).size !== ids.length) return null;
  return ids;
}

async function auditCurriculum(
  req: Request,
  resourceType: 'curriculum_unit' | 'curriculum_topic',
  resourceId: string,
  resourceName: string,
  changes: Record<string, { before?: unknown; after?: unknown }>
): Promise<void> {
  // `admin_action` rather than a `${resourceType}_${op}` string: audit_action is
  // a closed Postgres enum with no curriculum members, and logAuditCRUD would
  // skip the write entirely rather than record it.
  await logAuditAction(
    req,
    { action: 'admin_action', resourceType, resourceId, resourceName, changes },
    supabaseAdmin
  );
}

// POST /api/superadmin/curriculum/units — Auth: superadmin. Create a unit.
b2bRouter.post('/superadmin/curriculum/units', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (!isSubjectId(body.subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    const name = readTrimmedString(body.name, UNIT_NAME_MAX);
    if (!name) {
      res.status(400).json({ error: 'invalid_name' });
      return;
    }
    let description = '';
    if ('description' in body && body.description !== null) {
      if (typeof body.description !== 'string' || body.description.length > UNIT_DESCRIPTION_MAX) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      description = body.description.trim();
    }
    let sortOrder = 0;
    if ('sortOrder' in body && body.sortOrder !== null && body.sortOrder !== undefined) {
      const parsed = readSortOrder(body.sortOrder);
      if (parsed === null) {
        res.status(400).json({ error: 'invalid_sort_order' });
        return;
      }
      sortOrder = parsed;
    }

    const { data, error } = await supabaseAdmin
      .from('units')
      .insert({ subject_id: body.subjectId, name, description, sort_order: sortOrder })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: 'unit_name_taken' });
        return;
      }
      throw error;
    }

    const row = data as CurriculumUnitRow;
    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_unit', row.id, row.name, {
      subjectId: { after: row.subject_id },
      name: { after: row.name },
    });
    res.status(201).json(mapUnitRow(row));
  } catch (err) {
    next(err);
  }
});

// POST /api/superadmin/curriculum/units/reorder — Auth: superadmin. Registered
// before the /:unitId routes so a literal "reorder" segment can never be read
// as a unit id. Every id must belong to `subjectId`, so a reorder can never
// drag a unit into another subject.
b2bRouter.post('/superadmin/curriculum/units/reorder', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (!isSubjectId(body.subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    const unitIds = readIdList(body.unitIds, UUID_RE);
    if (!unitIds) {
      res.status(400).json({ error: 'invalid_unit_ids' });
      return;
    }

    const { data: existing, error: readError } = await supabaseAdmin
      .from('units')
      .select('id')
      .eq('subject_id', body.subjectId)
      .in('id', unitIds);
    if (readError) throw readError;
    if ((existing ?? []).length !== unitIds.length) {
      res.status(409).json({ error: 'unit_subject_mismatch' });
      return;
    }

    for (const [index, unitId] of unitIds.entries()) {
      const { error } = await supabaseAdmin.from('units').update({ sort_order: index }).eq('id', unitId);
      if (error) throw error;
    }

    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_unit', body.subjectId, 'reorder', {
      unitIds: { after: unitIds },
    });
    res.json({ subjectId: body.subjectId, unitIds });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/superadmin/curriculum/units/:unitId — Auth: superadmin. Rename,
// re-describe or reposition. `subject_id` is deliberately not patchable: moving
// a unit between subjects would leave its topics — and therefore their
// questions — filed under a subject they do not belong to.
b2bRouter.patch('/superadmin/curriculum/units/:unitId', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { unitId } = req.params;
    if (!UUID_RE.test(unitId)) {
      res.status(404).json({ error: 'unit_not_found' });
      return;
    }
    const body = req.body ?? {};
    const patch: TableUpdate<'units'> = {};
    if ('name' in body) {
      const name = readTrimmedString(body.name, UNIT_NAME_MAX);
      if (!name) {
        res.status(400).json({ error: 'invalid_name' });
        return;
      }
      patch.name = name;
    }
    if ('description' in body) {
      if (typeof body.description !== 'string' || body.description.length > UNIT_DESCRIPTION_MAX) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      patch.description = body.description.trim();
    }
    if ('sortOrder' in body) {
      const parsed = readSortOrder(body.sortOrder);
      if (parsed === null) {
        res.status(400).json({ error: 'invalid_sort_order' });
        return;
      }
      patch.sort_order = parsed;
    }
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }

    const { data, error } = await supabaseAdmin.from('units').update(patch).eq('id', unitId).select('*').maybeSingle();
    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: 'unit_name_taken' });
        return;
      }
      throw error;
    }
    if (!data) {
      res.status(404).json({ error: 'unit_not_found' });
      return;
    }

    const row = data as CurriculumUnitRow;
    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_unit', row.id, row.name, {
      patch: { after: patch },
    });
    res.json(mapUnitRow(row));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/superadmin/curriculum/units/:unitId — Auth: superadmin.
//
// Topics are unfiled first and the unit is deleted second. Deleting a unit must
// never take topics with it: questions.topic_id is `on delete restrict`, so a
// cascade would either fail outright or (worse, if it ever succeeded) destroy
// the only row a student's answer history points at. Unfiled topics keep every
// question and simply render under the default unit in GET /api/curriculum.
b2bRouter.delete('/superadmin/curriculum/units/:unitId', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { unitId } = req.params;
    if (!UUID_RE.test(unitId)) {
      res.status(404).json({ error: 'unit_not_found' });
      return;
    }

    const { data: unfiled, error: unfileError } = await supabaseAdmin
      .from('topics')
      .update({ unit_id: null })
      .eq('unit_id', unitId)
      .select('id');
    if (unfileError) throw unfileError;

    const { data: deleted, error } = await supabaseAdmin.from('units').delete().eq('id', unitId).select('id, name');
    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      res.status(404).json({ error: 'unit_not_found' });
      return;
    }

    const unfiledTopicIds = (unfiled ?? []).map((r) => r.id as string);
    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_unit', unitId, (deleted[0] as { name: string }).name, {
      deleted: { after: true },
      unfiledTopicIds: { after: unfiledTopicIds },
    });
    res.json({ id: unitId, unfiledTopicIds });
  } catch (err) {
    next(err);
  }
});

// POST /api/superadmin/curriculum/topics — Auth: superadmin. Create a topic.
//
// The id is caller-supplied because it is the FK target for questions and is
// human-readable by convention throughout this schema. It is pinned to
// `<subjectId>_...` so a topic's id can never disagree with its subject.
b2bRouter.post('/superadmin/curriculum/topics', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    if (!isSubjectId(body.subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!TOPIC_ID_RE.test(id) || !id.startsWith(`${body.subjectId}_`)) {
      res.status(400).json({ error: 'invalid_topic_id' });
      return;
    }
    const name = readTrimmedString(body.name, UNIT_NAME_MAX);
    if (!name) {
      res.status(400).json({ error: 'invalid_name' });
      return;
    }
    let description = '';
    if ('description' in body && body.description !== null) {
      if (typeof body.description !== 'string' || body.description.length > UNIT_DESCRIPTION_MAX) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      description = body.description.trim();
    }
    let explanation = '';
    if ('explanation' in body && body.explanation !== null) {
      if (typeof body.explanation !== 'string' || body.explanation.length > TOPIC_EXPLANATION_MAX) {
        res.status(400).json({ error: 'invalid_explanation' });
        return;
      }
      explanation = body.explanation;
    }
    let sortOrder = 0;
    if ('sortOrder' in body && body.sortOrder !== null && body.sortOrder !== undefined) {
      const parsed = readSortOrder(body.sortOrder);
      if (parsed === null) {
        res.status(400).json({ error: 'invalid_sort_order' });
        return;
      }
      sortOrder = parsed;
    }
    let unitId: string | null = null;
    if (body.unitId !== null && body.unitId !== undefined) {
      if (typeof body.unitId !== 'string' || !UUID_RE.test(body.unitId)) {
        res.status(400).json({ error: 'invalid_unit_id' });
        return;
      }
      const { data: unit, error: unitError } = await supabaseAdmin
        .from('units')
        .select('id, subject_id')
        .eq('id', body.unitId)
        .maybeSingle();
      if (unitError) throw unitError;
      if (!unit) {
        res.status(404).json({ error: 'unit_not_found' });
        return;
      }
      if ((unit as { subject_id: SubjectId }).subject_id !== body.subjectId) {
        res.status(409).json({ error: 'unit_subject_mismatch' });
        return;
      }
      unitId = body.unitId;
    }

    const { data, error } = await supabaseAdmin
      .from('topics')
      .insert({
        id,
        subject_id: body.subjectId,
        unit_id: unitId,
        name,
        description,
        explanation,
        explanation_updated_at: explanation.trim() ? new Date().toISOString() : null,
        sort_order: sortOrder,
        icon_name: typeof body.iconName === 'string' ? body.iconName.trim() || null : null,
      })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        res.status(409).json({ error: 'topic_id_taken' });
        return;
      }
      throw error;
    }

    const row = data as CurriculumTopicRow;
    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_topic', row.id, row.name, {
      subjectId: { after: row.subject_id },
      unitId: { after: row.unit_id },
    });
    res.status(201).json(mapAuthoredTopicRow(row));
  } catch (err) {
    next(err);
  }
});

// POST /api/superadmin/curriculum/topics/reorder — Auth: superadmin. Registered
// before the /:topicId route. Scoped to one unit: every topic listed must
// already be filed there (or unfiled, for unitId: null), so a reorder can never
// be used as a back-door move between units or subjects.
b2bRouter.post('/superadmin/curriculum/topics/reorder', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const unitId: string | null = body.unitId ?? null;
    if (unitId !== null && (typeof unitId !== 'string' || !UUID_RE.test(unitId))) {
      res.status(400).json({ error: 'invalid_unit_id' });
      return;
    }
    const topicIds = readIdList(body.topicIds, TOPIC_ID_RE);
    if (!topicIds) {
      res.status(400).json({ error: 'invalid_topic_ids' });
      return;
    }

    let scope = supabaseAdmin.from('topics').select('id').in('id', topicIds);
    scope = unitId === null ? scope.is('unit_id', null) : scope.eq('unit_id', unitId);
    const { data: existing, error: readError } = await scope;
    if (readError) throw readError;
    if ((existing ?? []).length !== topicIds.length) {
      res.status(409).json({ error: 'topic_unit_mismatch' });
      return;
    }

    for (const [index, topicId] of topicIds.entries()) {
      const { error } = await supabaseAdmin.from('topics').update({ sort_order: index }).eq('id', topicId);
      if (error) throw error;
    }

    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_topic', unitId ?? 'unassigned', 'reorder', {
      topicIds: { after: topicIds },
    });
    res.json({ unitId, topicIds });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/superadmin/curriculum/topics/:topicId — Auth: superadmin. Rename,
// reposition, re-file under a unit, or write the lesson explanation.
//
// `subjectId` is NOT accepted, by design. questions.topic_id is an FK with
// `on delete restrict` and every question carries its own subject_id: silently
// moving a topic to another subject would leave its whole question bank filed
// under the old one, breaking enrolment gating, mock blueprints and subject
// readiness in a way nothing downstream would notice. Re-subjecting a topic is
// a data migration, not a PATCH.
//
// There is deliberately no DELETE twin either — a topic with questions cannot
// be deleted (`on delete restrict`), and one without is better left unfiled
// than removed out from under any practice_session_answers row pointing at it.
b2bRouter.patch('/superadmin/curriculum/topics/:topicId', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { topicId } = req.params;
    if (!TOPIC_ID_RE.test(topicId)) {
      res.status(404).json({ error: 'topic_not_found' });
      return;
    }
    const body = req.body ?? {};
    if ('subjectId' in body) {
      res.status(400).json({ error: 'subject_id_immutable' });
      return;
    }

    const { data: current, error: currentError } = await supabaseAdmin
      .from('topics')
      .select('id, subject_id, unit_id, name')
      .eq('id', topicId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) {
      res.status(404).json({ error: 'topic_not_found' });
      return;
    }
    const currentRow = current as { id: string; subject_id: SubjectId; unit_id: string | null; name: string };

    const patch: TableUpdate<'topics'> = {};
    if ('name' in body) {
      const name = readTrimmedString(body.name, UNIT_NAME_MAX);
      if (!name) {
        res.status(400).json({ error: 'invalid_name' });
        return;
      }
      patch.name = name;
    }
    if ('description' in body) {
      if (typeof body.description !== 'string' || body.description.length > UNIT_DESCRIPTION_MAX) {
        res.status(400).json({ error: 'invalid_description' });
        return;
      }
      patch.description = body.description.trim();
    }
    if ('iconName' in body) {
      patch.icon_name = typeof body.iconName === 'string' ? body.iconName.trim() || null : null;
    }
    if ('sortOrder' in body) {
      const parsed = readSortOrder(body.sortOrder);
      if (parsed === null) {
        res.status(400).json({ error: 'invalid_sort_order' });
        return;
      }
      patch.sort_order = parsed;
    }
    if ('explanation' in body) {
      if (typeof body.explanation !== 'string' || body.explanation.length > TOPIC_EXPLANATION_MAX) {
        res.status(400).json({ error: 'invalid_explanation' });
        return;
      }
      // Clearing a lesson is a supported edit, so an empty body is stored as
      // '' and the timestamp goes back to null rather than recording a write
      // that left nothing behind.
      patch.explanation = body.explanation;
      patch.explanation_updated_at = body.explanation.trim() ? new Date().toISOString() : null;
    }
    if ('unitId' in body) {
      if (body.unitId === null) {
        patch.unit_id = null;
      } else {
        if (typeof body.unitId !== 'string' || !UUID_RE.test(body.unitId)) {
          res.status(400).json({ error: 'invalid_unit_id' });
          return;
        }
        const { data: unit, error: unitError } = await supabaseAdmin
          .from('units')
          .select('id, subject_id')
          .eq('id', body.unitId)
          .maybeSingle();
        if (unitError) throw unitError;
        if (!unit) {
          res.status(404).json({ error: 'unit_not_found' });
          return;
        }
        if ((unit as { subject_id: SubjectId }).subject_id !== currentRow.subject_id) {
          res.status(409).json({ error: 'unit_subject_mismatch' });
          return;
        }
        patch.unit_id = body.unitId;
      }
    }
    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }

    const { data, error } = await supabaseAdmin.from('topics').update(patch).eq('id', topicId).select('*').maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'topic_not_found' });
      return;
    }

    const row = data as CurriculumTopicRow;
    invalidateCurriculumCaches();
    await auditCurriculum(req, 'curriculum_topic', row.id, row.name, {
      unitId: { before: currentRow.unit_id, after: row.unit_id },
      // The body itself can be tens of kilobytes; record that it changed and
      // how big it now is, not a second copy of it in audit_logs.
      explanationLength: 'explanation' in patch ? { after: (patch.explanation ?? '').length } : {},
    });
    res.json(mapAuthoredTopicRow(row));
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Imported question review (the 51 transcribed mathematics mock papers)
//
// Mounted under /superadmin/curriculum/ deliberately: that is the one prefix
// src/server/app.ts exempts from the b2c 404 gate, and this review job runs on
// the same deployment that serves students. Authorization is unchanged —
// every handler below is requireAuth + requireRole('superadmin').
//
// public.imported_questions is service-role only (no client grants, RLS
// forced), so supabaseAdmin is the only client that can read it at all.
// ============================================================================

const EXTRACTED_DIR = nodePath.join(process.cwd(), 'mock exams', 'extracted');
const IMPORTED_ASSET_RE = /^[A-Za-z0-9_-]+\.png$/;
const IMPORTED_IMAGE_PREFIX = 'imported/';

/**
 * Review state has no column of its own: answer_status is the promote gate
 * ('pending' | 'keyed' | 'rejected') and cannot also mean "a human has looked
 * at this", because a correct question approved today is still unkeyed. It is
 * therefore encoded as a marker line at the top of review_note, and never
 * leaves this module in that form — the API exposes `reviewState` and a clean
 * `reviewNote`.
 */
const REVIEW_MARKER_RE = /^@review:(approved|rejected)(?:\n([\s\S]*))?$/;
type ReviewState = 'pending' | 'approved' | 'rejected';

function parseReviewNote(stored: string | null): { state: ReviewState; note: string } {
  if (!stored) return { state: 'pending', note: '' };
  const match = REVIEW_MARKER_RE.exec(stored);
  if (!match) return { state: 'pending', note: stored };
  return { state: match[1] as ReviewState, note: match[2] ?? '' };
}

function buildReviewNote(state: ReviewState, note: string): string | null {
  if (state === 'pending') return note || null;
  return note ? `@review:${state}\n${note}` : `@review:${state}`;
}

interface ExtractedQuestion {
  number: number;
  imageNote?: string | null;
  hasImage?: boolean;
  repaired?: boolean;
  repairNote?: string;
  group?: { id: string; sharedOptions?: boolean; sharedImage?: boolean } | null;
  subParts?: { hasImage?: boolean }[] | null;
}

/**
 * The editorial annotations (repairNote, imageNote, the matching-block id) are
 * provenance about the transcription, not question content, so they were never
 * copied into the staging table. They are read back from the tracked JSON the
 * import came from. The extracted PNGs are gitignored bulk binaries and the
 * JSON is not, so this keeps working wherever the repo is checked out; a
 * missing file degrades to no annotations rather than failing the screen.
 */
const extractedMetaCache = new Map<number, Map<number, ExtractedQuestion>>();

async function extractedMeta(mockNumber: number): Promise<Map<number, ExtractedQuestion>> {
  const cached = extractedMetaCache.get(mockNumber);
  if (cached) return cached;
  const byNumber = new Map<number, ExtractedQuestion>();
  try {
    const raw = await readFile(nodePath.join(EXTRACTED_DIR, `mock-${mockNumber}.json`), 'utf8');
    const paper = JSON.parse(raw) as { questions: ExtractedQuestion[] };
    for (const question of paper.questions ?? []) byNumber.set(question.number, question);
  } catch {
    // No annotations available for this paper.
  }
  extractedMetaCache.set(mockNumber, byNumber);
  return byNumber;
}

const assetPage = (filename: string): number | null => {
  const match = /_p(\d+)_/.exec(filename);
  return match ? Number(match[1]) : null;
};

type ImportedQuestionRow = Database['public']['Tables']['imported_questions']['Row'];

function mapImportedQuestion(row: ImportedQuestionRow, meta: ExtractedQuestion | undefined) {
  const review = parseReviewNote(row.review_note);
  const needsImage = meta
    ? meta.hasImage === true || (meta.subParts ?? []).some((part) => part.hasImage === true)
    : row.image_assets.length > 0;
  return {
    id: row.id,
    sourceFile: row.source_file,
    mockNumber: row.mock_number,
    questionNumber: row.question_number,
    sourcePage: row.source_page,
    questionText: row.question_text,
    options: row.options,
    subParts: row.sub_parts,
    points: row.points,
    isOpenQuestion: row.is_open_question,
    topicId: row.topic_id,
    answerStatus: row.answer_status,
    correctOptionId: row.correct_option_id,
    promotedQuestionId: row.promoted_question_id,
    imageUrl: row.image_url,
    imageAssets: row.image_assets.map((file) => ({ file, page: assetPage(file) })),
    needsImage,
    reviewState: review.state,
    reviewNote: review.note,
    repaired: meta?.repaired === true,
    repairNote: meta?.repairNote ?? null,
    imageNote: meta?.imageNote ?? null,
    groupId: meta?.group?.id ?? null,
  };
}

async function limitImportedReview(req: Request, res: Response, bucket: string, max: number): Promise<boolean> {
  try {
    await enforce(`${bucket}:${req.user!.id}`, max, 60);
    return true;
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
      return false;
    }
    throw err;
  }
}

// GET /api/superadmin/curriculum/imported-questions/papers — Auth: superadmin.
// The picker, and the resume state: per-paper review progress.
b2bRouter.get('/superadmin/curriculum/imported-questions/papers', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    if (!(await limitImportedReview(req, res, 'imported-review', 120))) return;

    // PostgREST caps a response at 1,000 rows; there are 2,295 staged
    // questions, so an unpaged read silently reports progress over the first
    // paper-and-a-half only.
    const PAGE = 1000;
    const rows: { source_file: string; mock_number: number; review_note: string | null; image_url: string | null }[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabaseAdmin
        .from('imported_questions')
        .select('source_file, mock_number, review_note, image_url')
        .order('mock_number', { ascending: true })
        .order('question_number', { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE) break;
    }

    const papers = new Map<string, {
      sourceFile: string; mockNumber: number; total: number;
      approved: number; rejected: number; pending: number; withImage: number;
    }>();
    for (const row of rows) {
      const key = row.source_file;
      let paper = papers.get(key);
      if (!paper) {
        paper = { sourceFile: key, mockNumber: row.mock_number, total: 0, approved: 0, rejected: 0, pending: 0, withImage: 0 };
        papers.set(key, paper);
      }
      paper.total += 1;
      paper[parseReviewNote(row.review_note).state] += 1;
      if (row.image_url) paper.withImage += 1;
    }

    const items = [...papers.values()].sort((a, b) => a.mockNumber - b.mockNumber);
    res.json({
      items,
      totals: items.reduce(
        (acc, paper) => ({
          total: acc.total + paper.total,
          approved: acc.approved + paper.approved,
          rejected: acc.rejected + paper.rejected,
          pending: acc.pending + paper.pending,
        }),
        { total: 0, approved: 0, rejected: 0, pending: 0 }
      ),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/superadmin/curriculum/imported-questions?sourceFile=… — Auth:
// superadmin. One paper, in paper order, with its editorial annotations.
b2bRouter.get('/superadmin/curriculum/imported-questions', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    if (!(await limitImportedReview(req, res, 'imported-review', 120))) return;

    const sourceFile = typeof req.query.sourceFile === 'string' ? req.query.sourceFile : '';
    if (!sourceFile || sourceFile.length > 200) {
      res.status(400).json({ error: 'invalid_source_file' });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('imported_questions')
      .select('*')
      .eq('source_file', sourceFile)
      .order('question_number', { ascending: true });
    if (error) throw error;

    const rows = (data ?? []) as ImportedQuestionRow[];
    if (rows.length === 0) {
      res.status(404).json({ error: 'paper_not_found' });
      return;
    }
    const meta = await extractedMeta(rows[0].mock_number);
    res.json({
      sourceFile,
      mockNumber: rows[0].mock_number,
      items: rows.map((row) => mapImportedQuestion(row, meta.get(row.question_number))),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/superadmin/curriculum/imported-questions/assets/:file — Auth:
// superadmin. Streams one candidate diagram straight off disk so it can be
// compared against the question before anything is uploaded. The PNGs are
// gitignored, so on a deployment that has no extraction directory this is a
// clean 404 the screen can explain, not a broken image.
b2bRouter.get('/superadmin/curriculum/imported-questions/assets/:file', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { file } = req.params;
    if (!IMPORTED_ASSET_RE.test(file)) {
      res.status(400).json({ error: 'invalid_asset_name' });
      return;
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(nodePath.join(EXTRACTED_DIR, file));
    } catch {
      res.status(404).json({ error: 'candidate_file_unavailable' });
      return;
    }
    res.set('Content-Type', 'image/png').set('Cache-Control', 'private, max-age=3600').send(bytes);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/superadmin/curriculum/imported-questions/:id — Auth: superadmin.
// Review decision and editorial fixes. A rejection also sets answer_status
// 'rejected', which is what actually keeps the row out of promotion; approval
// leaves answer_status alone, because approving a transcription is not the
// same as supplying the answer key it still lacks.
b2bRouter.patch('/superadmin/curriculum/imported-questions/:id', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: 'imported_question_not_found' });
      return;
    }
    if (!(await limitImportedReview(req, res, 'imported-review-write', 120))) return;

    const body = req.body ?? {};
    const { data: current, error: readError } = await supabaseAdmin
      .from('imported_questions')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) {
      res.status(404).json({ error: 'imported_question_not_found' });
      return;
    }
    const row = current as ImportedQuestionRow;

    const patch: TableUpdate<'imported_questions'> = {};

    if ('questionText' in body) {
      const text = typeof body.questionText === 'string' ? body.questionText.trim() : '';
      if (!text || text.length > 20_000) {
        res.status(400).json({ error: 'invalid_question_text' });
        return;
      }
      patch.question_text = text;
    }

    if ('options' in body && body.options !== undefined) {
      if (!Array.isArray(body.options) || body.options.length > 6) {
        res.status(400).json({ error: 'invalid_options' });
        return;
      }
      const options: { id: string; text: string }[] = [];
      for (const option of body.options) {
        const optionId = typeof option?.id === 'string' ? option.id.trim().toUpperCase() : '';
        const text = typeof option?.text === 'string' ? option.text.trim() : '';
        if (!/^[A-F]$/.test(optionId) || !text || text.length > 5000) {
          res.status(400).json({ error: 'invalid_options' });
          return;
        }
        options.push({ id: optionId, text });
      }
      if (new Set(options.map((o) => o.id)).size !== options.length) {
        res.status(400).json({ error: 'invalid_options' });
        return;
      }
      patch.options = options;
    }

    if ('points' in body && body.points !== null && body.points !== undefined) {
      const points = Number(body.points);
      if (!Number.isFinite(points) || points <= 0 || points > 100) {
        res.status(400).json({ error: 'invalid_points' });
        return;
      }
      patch.points = Math.round(points * 100) / 100;
    }

    const existingReview = parseReviewNote(row.review_note);
    let nextState = existingReview.state;
    let nextNote = existingReview.note;
    if ('reviewState' in body) {
      if (body.reviewState !== 'pending' && body.reviewState !== 'approved' && body.reviewState !== 'rejected') {
        res.status(400).json({ error: 'invalid_review_state' });
        return;
      }
      nextState = body.reviewState;
    }
    if ('reviewNote' in body) {
      if (body.reviewNote !== null && typeof body.reviewNote !== 'string') {
        res.status(400).json({ error: 'invalid_review_note' });
        return;
      }
      nextNote = (body.reviewNote ?? '').trim().slice(0, 2000);
    }
    if (nextState !== existingReview.state || nextNote !== existingReview.note) {
      patch.review_note = buildReviewNote(nextState, nextNote);
    }
    if (nextState === 'rejected' && row.answer_status !== 'rejected') {
      patch.answer_status = 'rejected';
    }
    // Un-rejecting restores 'pending'. 'keyed' is never touched from here: this
    // screen reviews transcriptions, it does not hold the answer key.
    if (nextState !== 'rejected' && row.answer_status === 'rejected') {
      patch.answer_status = 'pending';
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'no_updates' });
      return;
    }

    const { data: updated, error } = await supabaseAdmin
      .from('imported_questions')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw error;

    const meta = await extractedMeta(row.mock_number);
    const mapped = mapImportedQuestion(updated as ImportedQuestionRow, meta.get(row.question_number));
    if (nextState !== existingReview.state) {
      await logAuditAction(
        req,
        {
          action: 'admin_action',
          resourceType: 'imported_question',
          resourceId: id,
          resourceName: `${row.source_file} #${row.question_number}`,
          changes: { reviewState: { before: existingReview.state, after: nextState } },
        },
        supabaseAdmin
      );
    }
    res.json(mapped);
  } catch (err) {
    next(err);
  }
});

// POST /api/superadmin/curriculum/imported-questions/:id/image — Auth:
// superadmin. Confirms which candidate diagram belongs to this question.
//
// The file is uploaded server-side rather than through a signed URL the
// browser uses: the bytes are already on this machine (the extraction output),
// never in the browser. Both the markdown in question_text and image_url are
// written — MathText renders the `![](url)` form, and that markdown is the
// only thing a student ever sees; image_url alone renders on no surface.
b2bRouter.post('/superadmin/curriculum/imported-questions/:id/image', requireAuth, requireRole('superadmin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: 'imported_question_not_found' });
      return;
    }
    if (!(await limitImportedReview(req, res, 'imported-review-image', 60))) return;

    const filename = req.body?.filename ?? null;
    if (filename !== null && (typeof filename !== 'string' || !IMPORTED_ASSET_RE.test(filename))) {
      res.status(400).json({ error: 'invalid_asset_name' });
      return;
    }

    const { data: current, error: readError } = await supabaseAdmin
      .from('imported_questions')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw readError;
    if (!current) {
      res.status(404).json({ error: 'imported_question_not_found' });
      return;
    }
    const row = current as ImportedQuestionRow;

    // Strip whatever this screen wrote last time before writing the new choice,
    // so re-picking replaces the diagram instead of stacking a second one.
    const withoutImage = row.question_text
      .replace(/\n*!\[[^\]]*\]\([^)]*\/question-images\/[^)]*\)/g, '')
      .trimEnd();

    if (filename === null) {
      const { data: cleared, error } = await supabaseAdmin
        .from('imported_questions')
        .update({ image_url: null, question_text: withoutImage })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      const meta = await extractedMeta(row.mock_number);
      res.json(mapImportedQuestion(cleared as ImportedQuestionRow, meta.get(row.question_number)));
      return;
    }

    if (!row.image_assets.includes(filename)) {
      res.status(400).json({ error: 'asset_not_a_candidate' });
      return;
    }

    let bytes: Buffer;
    try {
      bytes = await readFile(nodePath.join(EXTRACTED_DIR, filename));
    } catch {
      res.status(404).json({ error: 'candidate_file_unavailable' });
      return;
    }
    if (bytes.byteLength > QUESTION_IMAGE_MAX_BYTES) {
      res.status(400).json({ error: 'invalid_image_size' });
      return;
    }

    const storagePath = `${IMPORTED_IMAGE_PREFIX}mock-${row.mock_number}/${crypto.randomUUID()}.png`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(QUESTION_IMAGE_BUCKET)
      .upload(storagePath, bytes, { contentType: 'image/png', upsert: false });
    if (uploadError) throw uploadError;
    const { data: published } = supabaseAdmin.storage.from(QUESTION_IMAGE_BUCKET).getPublicUrl(storagePath);

    const { data: updated, error } = await supabaseAdmin
      .from('imported_questions')
      .update({ image_url: published.publicUrl, question_text: `${withoutImage}\n\n![](${published.publicUrl})` })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw error;

    await logAuditAction(
      req,
      {
        action: 'admin_action',
        resourceType: 'imported_question',
        resourceId: id,
        resourceName: `${row.source_file} #${row.question_number}`,
        changes: { imageUrl: { before: row.image_url, after: published.publicUrl }, candidate: { after: filename } },
      },
      supabaseAdmin
    );

    const meta = await extractedMeta(row.mock_number);
    res.json(mapImportedQuestion(updated as ImportedQuestionRow, meta.get(row.question_number)));
  } catch (err) {
    next(err);
  }
});
