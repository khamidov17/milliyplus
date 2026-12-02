import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { supabaseAdmin, supabaseForUser } from '../lib/supabase';
import type { TableUpdate } from '../lib/supabase';
import { requireAuth, userClient } from '../auth/session';
import { enforce, RateLimitedError } from '../auth/rateLimit';
import { generateStudyPlan, type WeakTopicInput } from '../lib/studyPlan';
import { fetchAllRows } from '../lib/fetchAll';
import { notifyTelegram } from '../bot/runtime';
import { gradeSubmittedAnswer, type GradableQuestionRow } from '../lib/answerEquivalence';
import { answeredQuestionIds, hasSubmittedPracticeAnswer } from '../lib/answerReview';
import { SUBJECTS_DATA } from '../../data/subjects';
import { isUnitOrGroupTestKey, resolveTestTopicIds } from '../../pages/Lessons/topicGroups';
import type {
  SubjectId,
  Difficulty,
  Question,
  UserAnswer,
  MockExamResult,
  MockResultBrief,
  MockProgressItem,
  MockProgressResponse,
  TopicMasterySnapshot,
  TopicMasteryChange,
  UnitMasteryBreakdown,
  PracticeMasteryChange,
  QuestionHint,
  DashboardData,
  DashboardCountdown,
  DashboardStreak,
  DashboardSubjectGrade,
  DashboardWeakTopic,
  DashboardPlanItem,
  SkillRecommendation,
} from '../../types';
import {
  PROGRESS_TIME_ZONE,
  accuracyOf,
  accuracyTrend,
  certificateGrade,
  certificateGradeStep,
  currentStreak,
  daysUntil,
  lastSevenDays,
  longestStreak,
  masteryDirection,
  masteryLevelOf,
  mockUnlockBlocker,
  preparationProgress,
  sequentialMockNumber,
  utcDay,
  weeklyTime,
  type GradedActivity,
  type TimedActivity,
} from '../lib/progress';
import { questionHint, type HintQuestionRow } from '../lib/hints';
import {
  mapProfileToUserProfile,
  mapQuestionRow,
  mapTopicRow,
  mapPracticeSessionState,
  mapPracticeSessionAnswers,
  mapPracticeResultRow,
  mapMockExamDefinitionRow,
  mapMockExamResultRow,
  mapAchievement,
  mapNotificationRow,
  type ProfileRow,
  type QuestionRow,
  type TopicRow,
  type PracticeSessionRow,
  type PracticeSessionAnswerRow,
  type PracticeResultRow,
  type MockExamDefinitionRow,
  type MockExamResultRow,
  type AchievementDefinitionRow,
  type UserAchievementRow,
  type NotificationRow,
} from '../lib/mappers';

// Helper: format seconds to human-readable time (e.g., "1m 30s")
function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}

export const studentRouter = Router();

// ----------------------------------------------------------------------------
// Public catalog routes — registered BEFORE the blanket requireAuth below, so
// Express's per-position middleware application exempts them from it. Kept
// public deliberately: API_CONTRACT.md's "Rate limiting & caching" section
// frames these as anonymous-cacheable content, and AppContext.tsx's
// loadSubjects() runs unconditionally on mount (before login) so a
// logged-out visitor still sees real subject/topic data — both of which
// require these two to actually be reachable without a token.
// ----------------------------------------------------------------------------

// Both aggregates below scan the whole question/answer history and are
// reachable without an account. Memoizing them for the same window the
// responses already advertise (Cache-Control: max-age=300) keeps an
// anonymous caller from turning /subjects and /topics into a repeatable
// full-table-scan amplifier, and costs at most one stale count per window.
const CATALOG_AGGREGATE_TTL_MS = 60_000;
type MemoizedAggregate<T> = (() => Promise<T>) & { invalidate: () => void };
function memoizeCatalogAggregate<T>(load: () => Promise<T>): MemoizedAggregate<T> {
  let cached: { at: number; value: Promise<T> } | null = null;
  const read = () => {
    if (!cached || Date.now() - cached.at > CATALOG_AGGREGATE_TTL_MS) {
      const value = load().catch((err) => {
        cached = null;
        throw err;
      });
      cached = { at: Date.now(), value };
    }
    return cached.value;
  };
  read.invalidate = () => {
    cached = null;
  };
  return read;
}

/**
 * Live question counts per topic_id, standard bank only (is_b2b_custom =
 * false — B2B-authored questions are center-scoped, not part of the public
 * syllabus total). Counting in JS over a `topic_id`-only projection is cheap
 * at any realistic question-bank size (thousands of rows, one query) and
 * avoids needing a raw SQL GROUP BY RPC just for this.
 *
 * This replaces the old `SubjectInfo.totalQuestions` hardcoded marketing
 * number (e.g. "150" for English) — that number never matched the actual
 * seeded bank, so any "X done / Y left" progress UI built on it was showing
 * a fictional denominator. Every subject/topic total below is real.
 */
async function fetchQuestionCountsByTopic(): Promise<Map<string, number>> {
  // Aggregated inside Postgres (~755 rows back, one per topic) rather than
  // shipping all ~37k question rows to count in JS — see
  // 0021_question_counts_by_topic_rpc.sql for why that was ~18s.
  const { data, error } = await supabaseAdmin.rpc('question_counts_by_topic');
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const row of data as { topic_id: string; cnt: number }[]) {
    counts.set(row.topic_id, row.cnt);
  }
  return counts;
}

/** Platform-wide (every student) attempts + accuracy per topic — see 0023_topic_engagement_stats_rpc.sql. */
async function fetchTopicEngagement(): Promise<Map<string, { attempts: number; avgAccuracy: number }>> {
  const { data, error } = await supabaseAdmin.rpc('topic_engagement_stats');
  if (error) throw error;
  const engagement = new Map<string, { attempts: number; avgAccuracy: number }>();
  for (const row of data as { topic_id: string; attempts: number; avg_accuracy: number }[]) {
    engagement.set(row.topic_id, { attempts: row.attempts, avgAccuracy: Number(row.avg_accuracy) });
  }
  return engagement;
}

const loadQuestionCountsByTopic = memoizeCatalogAggregate(fetchQuestionCountsByTopic);
const loadTopicEngagement = memoizeCatalogAggregate(fetchTopicEngagement);

studentRouter.get('/subjects', async (req, res, next) => {
  try {
    await enforce(`public-subjects:ip:${publicClientKey(req)}`, 60, 60);
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    const [{ data, error }, questionCounts, engagement] = await Promise.all([
      supabaseAdmin.from('topics').select('*'),
      loadQuestionCountsByTopic(),
      loadTopicEngagement(),
    ]);
    if (error) throw error;
    const topicsBySubject = new Map<SubjectId, ReturnType<typeof mapTopicRow>[]>();
    for (const row of data as TopicRow[]) {
      if (LEGACY_STUB_TOPIC_IDS.has(row.id)) continue;
      const list = topicsBySubject.get(row.subject_id) ?? [];
      list.push(mapTopicRow(row, questionCounts.get(row.id) ?? 0, engagement.get(row.id)));
      topicsBySubject.set(row.subject_id, list);
    }

    // Color/icon/name/description are static syllabus metadata with no DB
    // table of their own (see supabase/migrations/0001_init.sql — there is
    // no `subjects` table, only `topics`); sourced from src/data/subjects.ts,
    // same as the current frontend. Topics + totalQuestions are DB-backed
    // and live, so custom/updated content shows up without a redeploy and
    // progress math is never comparing against a fictional total.
    // English is a normal enrolled subject again. Its authored content is
    // delivered through the same server-backed practice-session boundary as
    // every other subject; the client never receives answer keys for an
    // unanswered English question.
    const items = SUBJECT_IDS.map((id) => {
      const info = SUBJECTS_DATA[id];
      const topics = topicsBySubject.get(id) ?? [];
      const liveTotal = topics.reduce((sum, t) => sum + (t.questionCount ?? 0), 0);
      return {
        ...info,
        topics: topics.length > 0 ? topics : info.topics,
        totalQuestions: liveTotal,
      };
    });

    res.json({ items });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

studentRouter.get('/topics', async (req, res, next) => {
  try {
    await enforce(`public-topics:ip:${publicClientKey(req)}`, 60, 60);
    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    const { subjectId } = req.query;
    if (subjectId !== undefined && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    let query = supabaseAdmin.from('topics').select('*');
    if (subjectId !== undefined) query = query.eq('subject_id', subjectId);
    const [{ data, error }, questionCounts, engagement] = await Promise.all([query, loadQuestionCountsByTopic(), loadTopicEngagement()]);
    if (error) throw error;
    res.json({
      items: (data as TopicRow[])
        .filter((row) => !LEGACY_STUB_TOPIC_IDS.has(row.id))
        .map((row) => mapTopicRow(row, questionCounts.get(row.id) ?? 0, engagement.get(row.id))),
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});


// ----------------------------------------------------------------------------
// Darslar (Lessons) — the unit -> topic curriculum tree.
//
// Registered here, above `studentRouter.use(requireAuth)`, for the same reason
// /subjects and /topics are: the syllabus is browsable before login. A signed-in
// caller additionally gets their own per-topic mastery merged in, which makes
// the response private — see the Cache-Control split in the handler.
// ----------------------------------------------------------------------------

// Topics whose unit_id is null — either because the backfill has not run, or
// because an admin deliberately unfiled them — are grouped under this synthetic
// unit instead of vanishing from the tree. `id` is not a uuid, so a client can
// never mistake it for a real unit and PATCH against it.
const DEFAULT_UNIT_ID = 'unassigned';
const DEFAULT_UNIT_NAME = 'Umumiy mavzular';
const DEFAULT_UNIT_SORT_ORDER = 1000;

/** Below this many answers an accuracy figure is noise, so it is not coloured. */
const MASTERY_MIN_ATTEMPTS = 5;

type UnitRow = {
  id: string;
  subject_id: SubjectId;
  name: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type TopicMastery = { attempted: number; correct: number; accuracy: number; timeSpentSeconds: number };
type MasteryLevel = 'untouched' | 'started' | 'weak' | 'learning' | 'strong' | 'mastered';

function masteryLevel(mastery: TopicMastery | undefined): MasteryLevel {
  if (!mastery || mastery.attempted === 0) return 'untouched';
  if (mastery.attempted < MASTERY_MIN_ATTEMPTS) return 'started';
  if (mastery.accuracy < 50) return 'weak';
  if (mastery.accuracy < 75) return 'learning';
  if (mastery.accuracy < 90) return 'strong';
  return 'mastered';
}

/**
 * Per-user accuracy per topic over every answer they have ever submitted.
 * Shared verbatim by GET /api/topics/stats and the mastery colouring in
 * GET /api/curriculum so the two can never drift apart.
 */
async function fetchTopicMastery(req: Request, subjectId?: SubjectId): Promise<Map<string, TopicMastery>> {
  // Aggregated in Postgres (student_topic_mastery, migration
  // 20260926120000_b2c_scale_50k.sql): one row per topic instead of paging
  // every answer the student ever gave through PostgREST 1000 rows at a time.
  // SECURITY INVOKER under the caller's own JWT, so RLS scopes it exactly like
  // the embedded select it replaces.
  const { data, error } = await userClient(req).rpc('student_topic_mastery', {
    p_user_id: req.user!.id,
    p_subject_id: subjectId ?? null,
  });
  if (error) throw error;

  const byTopic = new Map<string, TopicMastery>();
  for (const row of (data ?? []) as { topic_id: string; attempted: number | string; correct: number | string; time_spent_seconds: number | string }[]) {
    const attempted = Number(row.attempted);
    const correct = Number(row.correct);
    byTopic.set(row.topic_id, {
      attempted,
      correct,
      accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : 0,
      timeSpentSeconds: Number(row.time_spent_seconds),
    });
  }
  return byTopic;
}

/**
 * `units` is additive: until
 * 20260920130000_add_curriculum_units_and_lessons.sql is applied the relation
 * does not exist and PostgREST answers 42P01 / PGRST205. That is a deployment
 * state, not a bug, so it must not 500 the whole Darslar tab — the tree falls
 * back to a single default unit per subject. Any other error still throws.
 */
function isMissingRelation(error: { code?: string | null } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205';
}

type CurriculumCatalog = { topics: TopicRow[]; units: UnitRow[]; unitsAvailable: boolean };

async function fetchCurriculumCatalog(): Promise<CurriculumCatalog> {
  // `select('*')` rather than naming unit_id/explanation deliberately: on an
  // unmigrated database naming them would be a 42703, and the whole point here
  // is to degrade instead of fail.
  const topics = await fetchAllRows<TopicRow>((from, to) =>
    supabaseAdmin.from('topics').select('*').range(from, to)
  );
  const { data, error } = await supabaseAdmin.from('units').select('*');
  if (error) {
    if (!isMissingRelation(error)) throw error;
    return { topics, units: [], unitsAvailable: false };
  }
  return { topics, units: (data ?? []) as UnitRow[], unitsAvailable: true };
}

const loadCurriculumCatalog = memoizeCatalogAggregate(fetchCurriculumCatalog);

/**
 * Drops every memoized catalogue read so a superadmin authoring write shows up
 * on the next request instead of up to CATALOG_AGGREGATE_TTL_MS later. Called
 * from the /api/superadmin/curriculum/* handlers in b2b.ts.
 */
export function invalidateCurriculumCaches(): void {
  loadCurriculumCatalog.invalidate();
  loadQuestionCountsByTopic.invalidate();
  loadTopicEngagement.invalidate();
}

studentRouter.get('/curriculum', async (req: Request, res: Response, next) => {
  try {
    await enforce(`public-curriculum:ip:${publicClientKey(req)}`, 60, 60);

    const { subjectId } = req.query;
    if (subjectId === undefined) {
      res.status(400).json({ error: 'missing_subject_id' });
      return;
    }
    if (!isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }

    const [{ topics, units, unitsAvailable }, questionCounts, engagement] = await Promise.all([
      loadCurriculumCatalog(),
      loadQuestionCountsByTopic(),
      loadTopicEngagement(),
    ]);

    // The mastery half is this caller's own answer history, so a shared cache
    // would leak it. Anonymous responses carry no personal data and are cached
    // like the neighbouring catalogue routes.
    const mastery = req.user ? await fetchTopicMastery(req, subjectId) : null;
    if (mastery) noStore(res);
    else res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');

    const subjectTopics = topics
      .filter((row) => row.subject_id === subjectId && !LEGACY_STUB_TOPIC_IDS.has(row.id));

    const unitsById = new Map(units.filter((u) => u.subject_id === subjectId).map((u) => [u.id, u]));
    const topicsByUnit = new Map<string, TopicRow[]>();
    for (const row of subjectTopics) {
      const key = row.unit_id && unitsById.has(row.unit_id) ? row.unit_id : DEFAULT_UNIT_ID;
      const list = topicsByUnit.get(key) ?? [];
      list.push(row);
      topicsByUnit.set(key, list);
    }

    const shells = [
      ...Array.from(unitsById.values()).map((u) => ({
        id: u.id,
        name: u.name,
        description: u.description,
        sortOrder: u.sort_order,
        isDefault: false,
      })),
      ...(topicsByUnit.has(DEFAULT_UNIT_ID)
        ? [{ id: DEFAULT_UNIT_ID, name: DEFAULT_UNIT_NAME, description: '', sortOrder: DEFAULT_UNIT_SORT_ORDER, isDefault: true }]
        : []),
    ].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

    const items = shells.map((shell) => {
      const rows = (topicsByUnit.get(shell.id) ?? []).sort(
        (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name)
      );
      const topicItems = rows.map((row) => {
        const own = mastery?.get(row.id);
        return {
          id: row.id,
          subjectId: row.subject_id,
          name: row.name,
          description: row.description,
          iconName: row.icon_name,
          sortOrder: row.sort_order ?? 0,
          questionCount: questionCounts.get(row.id) ?? 0,
          hasExplanation: (row.explanation ?? '').trim().length > 0,
          explanationUpdatedAt: row.explanation_updated_at ?? null,
          attemptsCount: engagement.get(row.id)?.attempts ?? 0,
          avgAccuracy: engagement.get(row.id)?.avgAccuracy ?? 0,
          mastery: mastery
            ? {
                attempted: own?.attempted ?? 0,
                correct: own?.correct ?? 0,
                accuracy: own?.accuracy ?? 0,
                timeSpentSeconds: own?.timeSpentSeconds ?? 0,
                level: masteryLevel(own),
              }
            : null,
        };
      });
      return {
        ...shell,
        topicCount: topicItems.length,
        questionCount: topicItems.reduce((sum, t) => sum + t.questionCount, 0),
        lessonCount: topicItems.filter((t) => t.hasExplanation).length,
        topics: topicItems,
      };
    });

    res.json({
      subjectId,
      unitsAvailable,
      masteryIncluded: mastery !== null,
      items,
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

// ----------------------------------------------------------------------------
// Privacy-safe public live surfaces. These routes are intentionally placed
// before requireAuth: visitors may see a platform activity pulse and today's
// published question, but never a user identity, answer key, explanation,
// private media path, or unscheduled question id.
// ----------------------------------------------------------------------------

function publicClientKey(req: Request): string {
  return req.ip ?? 'unknown';
}

// This deliberately tiny, original set is the only question content that is
// ever available without an account.  It is not read from the main question
// bank and its answer key is never included in a public response.  Keeping
// the trial separate prevents the landing page from becoming a scrapeable
// preview of either the public or a centre-owned bank.
const ENGLISH_TRIAL_VERSION = 'english-trial-v1';
const ENGLISH_TRIAL_SECONDS = 5 * 60;
const ENGLISH_TRIAL_MAX_CLAIM_AGE_SECONDS = 24 * 60 * 60;

type EnglishTrialQuestion = {
  id: string;
  skill: 'reading' | 'language';
  prompt: string;
  passage?: string;
  options: { id: 'A' | 'B' | 'C' | 'D'; text: string }[];
  correctOptionId: 'A' | 'B' | 'C' | 'D';
};

const ENGLISH_TRIAL_QUESTIONS: EnglishTrialQuestion[] = [
  {
    id: 'trial-reading-1', skill: 'reading',
    passage: 'The town library now lends small gardening kits. Members can borrow a kit for one week and use it to grow herbs on a balcony or windowsill. The scheme was created for residents who do not have a garden.',
    prompt: 'Why was the gardening-kit scheme created?',
    options: [
      { id: 'A', text: 'To help people who have little outdoor space' },
      { id: 'B', text: 'To replace the library’s book collection' },
      { id: 'C', text: 'To teach professional gardeners' },
      { id: 'D', text: 'To sell herbs to local restaurants' },
    ], correctOptionId: 'A',
  },
  {
    id: 'trial-reading-2', skill: 'reading',
    passage: 'The town library now lends small gardening kits. Members can borrow a kit for one week and use it to grow herbs on a balcony or windowsill. The scheme was created for residents who do not have a garden.',
    prompt: 'What can members do with a kit?',
    options: [
      { id: 'A', text: 'Keep it permanently' },
      { id: 'B', text: 'Borrow it for seven days' },
      { id: 'C', text: 'Use it only at the library' },
      { id: 'D', text: 'Give it to another member' },
    ], correctOptionId: 'B',
  },
  {
    id: 'trial-language-1', skill: 'language',
    prompt: 'Choose the sentence that is grammatically correct.',
    options: [
      { id: 'A', text: 'She has visited Samarkand last summer.' },
      { id: 'B', text: 'She visited Samarkand last summer.' },
      { id: 'C', text: 'She has visit Samarkand last summer.' },
      { id: 'D', text: 'She was visit Samarkand last summer.' },
    ], correctOptionId: 'B',
  },
  {
    id: 'trial-language-2', skill: 'language',
    prompt: 'Complete the sentence: “If I ___ more time, I would join the course.”',
    options: [
      { id: 'A', text: 'have' },
      { id: 'B', text: 'had' },
      { id: 'C', text: 'will have' },
      { id: 'D', text: 'am having' },
    ], correctOptionId: 'B',
  },
];

function trialTokenSecret(): string {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) throw new Error('english_trial_not_configured');
  return secret;
}

function signEnglishTrial(payload: string): string {
  return crypto.createHmac('sha256', trialTokenSecret()).update(payload).digest('base64url');
}

function issueEnglishTrialToken(startedAtSeconds: number): string {
  const payload = Buffer.from(JSON.stringify({ v: ENGLISH_TRIAL_VERSION, startedAtSeconds, nonce: crypto.randomBytes(12).toString('base64url') })).toString('base64url');
  return `${payload}.${signEnglishTrial(payload)}`;
}

function verifyEnglishTrialToken(token: unknown): { startedAtSeconds: number } | null {
  if (typeof token !== 'string' || token.length > 512) return null;
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length > 0) return null;
  const expected = signEnglishTrial(payload);
  const receivedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (receivedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { v?: string; startedAtSeconds?: unknown };
    if (data.v !== ENGLISH_TRIAL_VERSION || !Number.isInteger(data.startedAtSeconds)) return null;
    return { startedAtSeconds: data.startedAtSeconds as number };
  } catch {
    return null;
  }
}

function uzbekistanCalendarDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

studentRouter.get('/public/live', async (req, res, next) => {
  try {
    await enforce(`public-live:ip:${publicClientKey(req)}`, 120, 60);
    // Generated Database types intentionally only represent applied
    // migrations. Keep this server-only call isolated until the migration is
    // applied/regenerated; it is not a browser-accessible Data API surface.
    const { data, error } = await supabaseAdmin.rpc('public_live_aggregate');
    if (error) throw error;
    const snapshot = (Array.isArray(data) ? data[0] : null) as { active_learners_5m?: number; answers_today?: number; updated_at?: string } | null;
    // No invented audience number if no real activity exists. The SQL function
    // returns zero for cohorts smaller than five as a privacy threshold.
    res.set('Cache-Control', 'public, max-age=20, stale-while-revalidate=20');
    res.json({
      activeLearners5m: Number(snapshot?.active_learners_5m ?? 0),
      answersToday: Number(snapshot?.answers_today ?? 0),
      updatedAt: snapshot?.updated_at ?? null,
      privacyThreshold: 5,
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

// The anonymous fallback pool: the shipped standard bank only, minus the
// legacy stub topics, open-answer items (nothing to tap on a landing page)
// and English (its listening items need an authorized audio grant that an
// anonymous visitor by definition cannot hold).
let fallbackPoolSize: { at: number; count: number } | null = null;

async function loadFallbackDailyQuestion(today: string): Promise<QuestionRow | null> {
  if (!fallbackPoolSize || Date.now() - fallbackPoolSize.at > 60 * 60 * 1000) {
    const { count, error } = await excludeLegacyStubTopics(
      supabaseAdmin.from('questions').select('id', { count: 'exact', head: true })
        .eq('is_b2b_custom', false)
        .eq('is_open_question', false)
        .neq('subject_id', 'english')
    );
    if (error) throw error;
    fallbackPoolSize = { at: Date.now(), count: count ?? 0 };
  }
  if (fallbackPoolSize.count === 0) return null;
  const dateHash = parseInt(crypto.createHash('sha256').update(today).digest('hex').slice(0, 8), 16);
  const offset = dateHash % fallbackPoolSize.count;
  const { data, error } = await excludeLegacyStubTopics(
    supabaseAdmin.from('questions').select('*')
      .eq('is_b2b_custom', false)
      .eq('is_open_question', false)
      .neq('subject_id', 'english')
  )
    .order('id', { ascending: true })
    .range(offset, offset);
  if (error) throw error;
  return ((data as unknown as QuestionRow[])[0]) ?? null;
}

studentRouter.get('/public/daily-question', async (req, res, next) => {
  try {
    await enforce(`public-daily-question:ip:${publicClientKey(req)}`, 30, 60);
    const today = uzbekistanCalendarDate();
    const { data: scheduled, error: scheduleError } = await supabaseAdmin
      .from('daily_public_questions')
      .select('question_id, publish_at')
      .eq('scheduled_for', today)
      .lte('publish_at', new Date().toISOString())
      .maybeSingle();
    if (scheduleError) throw scheduleError;
    let row: QuestionRow | null = null;
    if (scheduled) {
      const { data: scheduledRow, error: questionError } = await supabaseAdmin
        .from('questions')
        .select('*')
        .eq('id', scheduled.question_id)
        .eq('is_b2b_custom', false)
        .maybeSingle();
      if (questionError) throw questionError;
      row = (scheduledRow as unknown as QuestionRow) ?? null;
    } else {
      // Nothing scheduled for today: serve a published standard-bank question
      // instead of an empty hero. Not random — the offset is derived from the
      // Uzbekistan calendar date, so every visitor sees the same question all
      // day and a caller cannot page through the bank by refreshing. It still
      // goes through mapQuestionRow(row, false), so no answer key, explanation
      // or private media path is exposed.
      row = await loadFallbackDailyQuestion(today);
    }
    if (!row) {
      res.status(404).json({ error: 'daily_question_unavailable', date: today });
      return;
    }
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=60');
    res.json({
      date: today,
      publishedAt: scheduled?.publish_at ?? null,
      source: scheduled ? 'scheduled' : 'fallback',
      question: mapQuestionRow(row, false),
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

/**
 * A five-minute, account-free English experience for the product landing
 * page. The server signs the start time so moving a browser clock or editing
 * localStorage cannot unlock the result early. The response intentionally
 * omits correct options, explanations, database ids and bank metadata.
 */
studentRouter.post('/public/english-trial/start', async (req, res, next) => {
  try {
    await enforce(`english-trial-start:ip:${publicClientKey(req)}`, 8, 60 * 60);
    const startedAtSeconds = Math.floor(Date.now() / 1000);
    res.set('Cache-Control', 'no-store');
    res.json({
      trialToken: issueEnglishTrialToken(startedAtSeconds),
      startedAt: new Date(startedAtSeconds * 1000).toISOString(),
      loginRequiredAt: new Date((startedAtSeconds + ENGLISH_TRIAL_SECONDS) * 1000).toISOString(),
      durationSeconds: ENGLISH_TRIAL_SECONDS,
      questions: ENGLISH_TRIAL_QUESTIONS.map(({ correctOptionId: _correctOptionId, ...question }) => question),
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

/**
 * Results are deliberately available only after a normal account login and
 * only after the signed five-minute window has elapsed. This is a bounded
 * marketing trial, not a public answer-checking oracle: it returns a score
 * summary, never the answer key or explanations, and has a tight per-user
 * rate limit. The browser retains its own answers until this request succeeds
 * so a Telegram login or a reload cannot lose the learner's work.
 */
studentRouter.post('/public/english-trial/claim', requireAuth, async (req, res, next) => {
  try {
    await enforce(`english-trial-claim:user:${req.user!.id}`, 8, 60 * 60);
    const token = verifyEnglishTrialToken(req.body?.trialToken);
    if (!token) {
      res.status(400).json({ error: 'invalid_trial' });
      return;
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    const unlockAtSeconds = token.startedAtSeconds + ENGLISH_TRIAL_SECONDS;
    if (nowSeconds < unlockAtSeconds) {
      res.status(409).json({ error: 'trial_still_active', loginRequiredAt: new Date(unlockAtSeconds * 1000).toISOString() });
      return;
    }
    if (nowSeconds > token.startedAtSeconds + ENGLISH_TRIAL_MAX_CLAIM_AGE_SECONDS) {
      res.status(410).json({ error: 'trial_expired' });
      return;
    }
    const submitted = req.body?.answers;
    if (!submitted || typeof submitted !== 'object' || Array.isArray(submitted)) {
      res.status(400).json({ error: 'invalid_answers' });
      return;
    }
    const answers = submitted as Record<string, unknown>;
    const validIds = new Set(ENGLISH_TRIAL_QUESTIONS.map((question) => question.id));
    if (Object.keys(answers).some((id) => !validIds.has(id)) || Object.values(answers).some((answer) => !['A', 'B', 'C', 'D'].includes(answer as string))) {
      res.status(400).json({ error: 'invalid_answers' });
      return;
    }
    const answeredCount = ENGLISH_TRIAL_QUESTIONS.filter((question) => typeof answers[question.id] === 'string').length;
    const correctCount = ENGLISH_TRIAL_QUESTIONS.filter((question) => answers[question.id] === question.correctOptionId).length;
    res.set('Cache-Control', 'no-store');
    res.json({
      status: 'claimed',
      answeredCount,
      totalQuestions: ENGLISH_TRIAL_QUESTIONS.length,
      correctCount,
      percentage: Math.round((correctCount / ENGLISH_TRIAL_QUESTIONS.length) * 100),
      nextStep: 'start_authenticated_english_practice',
    });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

// ----------------------------------------------------------------------------
// Every route below requires auth; req.user.id is always the row-ownership
// key (never a client-supplied id).
// ----------------------------------------------------------------------------
studentRouter.use(requireAuth);

// ----------------------------------------------------------------------------
// Small shared helpers
// ----------------------------------------------------------------------------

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
// Placeholder topic rows from before the real ~37k-question Uzbek import —
// each has at most a handful of stray English demo questions attached
// (verified live: 1-3 questions each, several with zero). They were sitting
// in the same `topics` table as the real granular Uzbek topics and showing
// up interleaved in the grid, which is why a student could land on a
// years-old English sample question instead of real bank content. Not
// deleted outright — at least one has a real answered practice_session_answers
// row now (a real student already interacted with it) and
// practice_session_answers.question_id is ON DELETE RESTRICT, so removing
// the underlying rows would need separately reconciling that history. Simplest
// safe fix: exclude them from what students are ever shown/offered going
// forward.
const LEGACY_STUB_TOPIC_IDS = new Set<string>([
  'math_algebra', 'math_geometry', 'math_functions', 'math_trigonometry', 'math_probability', 'math_calculus', 'math_statistics',
  'eng_listening', 'eng_reading', 'eng_writing', 'eng_speaking',
  'phys_mechanics', 'phys_thermodynamics', 'phys_electricity', 'phys_magnetism', 'phys_optics', 'phys_atomic',
  'chem_organic', 'chem_inorganic', 'chem_physical', 'chem_reactions', 'chem_periodic',
  'bio_genetics', 'bio_human_body', 'bio_ecology', 'bio_botany', 'bio_zoology', 'bio_cell_biology',
  'uzb_phonetics', 'uzb_morphology', 'uzb_syntax', 'uzb_literature',
  'hist_ancient', 'hist_temurids', 'hist_khanates', 'hist_modern',
  // Real DB row, but a misc/catch-all bucket from the import ("qiziqarli" =
  // "interesting") holding one stray placeholder question ("Savol:" with no
  // real body) rather than an actual syllabus topic — verified live.
  'mathematics_qiziqarli',
]);

// PostgREST "not in (...)" filter value, built once. Excluding
// GET /api/subjects and GET /api/topics keeps these off the topic browser,
// but any "sample across the whole subject" query (Course Challenge,
// wrong_questions/bookmarks empty-deck fallback, plain topicId='all'
// practice) was still pulling individual questions from these topic_ids —
// that's how a handful of leftover English seed questions kept surfacing
// even after the topics themselves were hidden. Applied to every
// subject-wide question query below.
const LEGACY_STUB_TOPIC_IDS_FILTER = `(${[...LEGACY_STUB_TOPIC_IDS].join(',')})`;

function excludeLegacyStubTopics<T extends { not: (column: string, operator: string, value: string) => T }>(query: T): T {
  return query.not('topic_id', 'in', LEGACY_STUB_TOPIC_IDS_FILTER);
}

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'mixed'];
const QUESTION_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
const PRACTICE_MODES = ['practice', 'wrong_questions', 'bookmarks'] as const;
const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
const MOCK_TYPES = ['mini', 'full', 'b2b_custom'] as const;
type MockGrade = 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
const MAX_BULK_QUESTION_IDS = 100;

function isSubjectId(v: unknown): v is SubjectId {
  return typeof v === 'string' && (SUBJECT_IDS as string[]).includes(v);
}

function parsePagination(req: Request): { limit: number; offset: number } | null {
  const limitRaw = req.query.limit;
  const offsetRaw = req.query.offset;
  let limit = 20;
  let offset = 0;
  if (limitRaw !== undefined) {
    const n = Number(limitRaw);
    if (!Number.isInteger(n) || n < 1 || n > 100) return null;
    limit = n;
  }
  if (offsetRaw !== undefined) {
    const n = Number(offsetRaw);
    if (!Number.isInteger(n) || n < 0) return null;
    offset = n;
  }
  return { limit, offset };
}

function noStore(res: Response) {
  res.set('Cache-Control', 'private, no-store');
}

/** Fisher-Yates. AppContext used `.sort(() => 0.5 - Math.random())`, which is
 * a well-known biased shuffle; this produces the same *kind* of result
 * (a uniformly random subset/order) more correctly, which is all the
 * behavior that matters for question selection. */
function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Course Challenge's question set — deliberately diverse, not a plain
 * random slice:
 *   - at most 3 questions from any single topic (a 30-question set
 *     shouldn't secretly be 15 questions from one topic + scraps)
 *   - no two adjacent questions share a topic (round-robins across topics;
 *     only falls back to a same-topic repeat when literally nothing else
 *     is left to pick, so `count` is still always reached if the bank has
 *     enough questions overall)
 *   - within each topic, `avoidIds` (this student's last 2 Course
 *     Challenge attempts for this subject) are pushed to the back of that
 *     topic's queue — preferred against, not hard-excluded, so a thin
 *     topic doesn't just run out and get skipped entirely
 */
function selectDiverseCourseChallengeSet<T extends { id: string; topic_id: string }>(
  rows: T[],
  count: number,
  avoidIds: Set<string>
): T[] {
  const MAX_PER_TOPIC = 3;

  const byTopic = new Map<string, T[]>();
  for (const row of rows) {
    const list = byTopic.get(row.topic_id) ?? [];
    list.push(row);
    byTopic.set(row.topic_id, list);
  }

  const topicQueues = shuffle(
    [...byTopic.entries()].map(([topicId, topicRows]) => {
      const fresh = shuffle(topicRows.filter((r) => !avoidIds.has(r.id)));
      const seen = shuffle(topicRows.filter((r) => avoidIds.has(r.id)));
      return { topicId, queue: [...fresh, ...seen], taken: 0 };
    })
  );

  const selected: T[] = [];
  let lastTopicId: string | null = null;

  while (selected.length < count) {
    let progressed = false;
    for (const t of topicQueues) {
      if (selected.length >= count) break;
      if (t.taken >= MAX_PER_TOPIC || t.queue.length === 0) continue;
      const otherTopicAvailable = topicQueues.some((o) => o !== t && o.taken < MAX_PER_TOPIC && o.queue.length > 0);
      if (t.topicId === lastTopicId && otherTopicAvailable) continue; // avoid an immediate repeat if there's an alternative
      const picked = t.queue.shift()!;
      selected.push(picked);
      t.taken += 1;
      lastTopicId = t.topicId;
      progressed = true;
    }
    if (!progressed) break; // exhausted every topic's quota/supply
  }

  return selected;
}

/** Visibility filter shared by every questions-table read: standard bank
 * (is_b2b_custom = false) is visible to everyone; custom B2B questions are
 * visible only to callers in the same center. Business logic like this is
 * implemented explicitly here (via supabaseAdmin) rather than relied on from
 * RLS policies not present in this migration set (0002_rls.sql), so tenant
 * isolation for the questions table is guaranteed by this code regardless of
 * what RLS ends up doing. */
export function applyQuestionVisibility<Q extends { or(filters: string): Q; eq(column: string, value: unknown): Q }>(
  query: Q,
  centerId: string | null,
  viewer?: { id: string; role: string }
): Q {
  if (centerId) {
    // SECURITY: Validate UUID format before string interpolation
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(centerId)) {
      throw new Error(`Invalid center_id format: ${centerId}`);
    }
    if (viewer?.role === 'center_admin' || viewer?.role === 'superadmin') {
      return query.or(`is_b2b_custom.eq.false,center_id.eq.${centerId}`);
    }
    if (viewer && (viewer.role === 'teacher')) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(viewer.id)) {
        throw new Error(`Invalid user id format: ${viewer.id}`);
      }
      return query.or(
        `is_b2b_custom.eq.false,and(center_id.eq.${centerId},visibility.eq.center),and(center_id.eq.${centerId},created_by.eq.${viewer.id})`
      );
    }
    return query.or(`is_b2b_custom.eq.false,and(center_id.eq.${centerId},visibility.eq.center)`);
  }
  return query.eq('is_b2b_custom', false);
}

async function fetchProfile(req: Request): Promise<ProfileRow> {
  const { data, error } = await userClient(req).from('profiles').select('*').eq('id', req.user!.id).single();
  if (error) throw error;
  return data as unknown as ProfileRow;
}

// ============================================================================
// Subject onboarding — the first-login "which subjects are you preparing
// for" popup, tracked server-side (see migration 0030) so it follows the
// account across devices/browsers instead of a localStorage flag, and so an
// existing account that was never actually asked (a real bug, since fixed)
// reliably gets asked once rather than staying silently un-onboarded.
// ============================================================================

studentRouter.get('/subject-onboarding/status', async (req, res, next) => {
  try {
    noStore(res);
    const { data, error } = await userClient(req)
      .from('subject_onboarding_responses')
      .select('user_id')
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (error) throw error;
    res.json({ completed: Boolean(data) });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Avatar onboarding — first-login gender + cartoon-avatar picker (or upload
// a real photo, or keep the Telegram one). Gender is only ever used to
// curate which emoji options the client offers; it isn't surfaced anywhere
// else. avatar_setup_completed_at is the authoritative "have we asked" gate
// — same reasoning as subject onboarding above, and same retroactive
// behavior for existing accounts that were never asked.
// ============================================================================

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
  },
});

studentRouter.get('/avatar-onboarding/status', async (req, res, next) => {
  try {
    noStore(res);
    const { data, error } = await userClient(req)
      .from('profiles')
      .select('avatar_setup_completed_at')
      .eq('id', req.user!.id)
      .single();
    if (error) throw error;
    res.json({ completed: Boolean((data as { avatar_setup_completed_at: string | null }).avatar_setup_completed_at) });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/avatar-onboarding/complete', async (req, res, next) => {
  try {
    const body = req.body as { gender?: unknown; avatarEmoji?: unknown };
    if (body.gender !== 'male' && body.gender !== 'female') {
      res.status(400).json({ error: 'invalid_gender' });
      return;
    }
    const avatarEmoji = typeof body.avatarEmoji === 'string' && body.avatarEmoji ? body.avatarEmoji : null;

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({ gender: body.gender, avatar_emoji: avatarEmoji, avatar_setup_completed_at: new Date().toISOString() })
      .eq('id', req.user!.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json(mapProfileToUserProfile(data as unknown as ProfileRow));
  } catch (err) {
    next(err);
  }
});

// Real photo upload — an alternative to the emoji set, or to replace a
// Telegram photo the student doesn't like. Same bucket/pattern as
// fetchAndStoreTelegramAvatar's Telegram-photo path, keyed by user id
// instead of telegram id so the two never collide.
studentRouter.post('/avatar-onboarding/upload', avatarUpload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'missing_file' });
      return;
    }
    const body = req.body as { gender?: unknown };
    if (body.gender !== 'male' && body.gender !== 'female') {
      res.status(400).json({ error: 'invalid_gender' });
      return;
    }

    const ext = req.file.mimetype === 'image/png' ? 'png' : req.file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `user-${req.user!.id}.${ext}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from('avatars')
      .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
    if (uploadError) throw uploadError;

    const { data: publicUrlData } = supabaseAdmin.storage.from('avatars').getPublicUrl(storagePath);
    const avatarUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .update({
        avatar: avatarUrl,
        avatar_emoji: null,
        gender: body.gender,
        avatar_setup_completed_at: new Date().toISOString(),
      })
      .eq('id', req.user!.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json(mapProfileToUserProfile(data as unknown as ProfileRow));
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/subject-onboarding/complete', async (req, res, next) => {
  try {
    const body = req.body as { subjects?: unknown };
    const subjects = Array.isArray(body.subjects)
      ? [...new Set(body.subjects.filter(isSubjectId))]
      : [];
    if (subjects.length === 0 || subjects.length !== (Array.isArray(body.subjects) ? body.subjects.length : 0)) {
      res.status(400).json({ error: 'invalid_subjects' });
      return;
    }

    const profile = await fetchProfile(req);
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({
        enrolled_subjects: subjects,
        target_subject: subjects.includes(profile.target_subject) ? profile.target_subject : subjects[0],
      })
      .eq('id', req.user!.id);
    if (profileError) throw profileError;

    const { error } = await userClient(req)
      .from('subject_onboarding_responses')
      .upsert({ user_id: req.user!.id, subjects, completed_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    res.json({ enrolledSubjects: subjects });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Profile
// ============================================================================

studentRouter.get('/support', async (req, res, next) => {
  try {
    const { data, error } = await userClient(req).from('support_requests').select('id,kind,status,created_at').eq('user_id', req.user!.id).order('created_at', { ascending: false }).limit(20);
    if (error) throw error;
    res.set('Cache-Control', 'no-store').json({ items: data });
  } catch (error) { next(error); }
});
studentRouter.post('/support', async (req, res, next) => {
  try {
    const { kind, message } = req.body ?? {};
    if (!['help','account_deletion'].includes(kind) || typeof message !== 'string' || message.trim().length < 10 || message.length > 4000) {
      res.status(400).json({ error: 'invalid_support_request' }); return;
    }
    await enforce(`support:${req.user!.id}`, 5, 3600);
    const { data, error } = await supabaseAdmin.from('support_requests').insert({ user_id: req.user!.id, kind, message: message.trim() }).select('id,kind,status,created_at').single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (error) { next(error); }
});

studentRouter.get('/profile', async (req, res, next) => {
  try {
    noStore(res);
    const row = await fetchProfile(req);
    res.json(mapProfileToUserProfile(row));
  } catch (err) {
    next(err);
  }
});

type SubjectReadinessRow = {
  subject_id: SubjectId;
  readiness_score: number;
  raw_accuracy: number | string;
  effective_questions: number | string;
  evidence_questions: number;
  practice_questions: number;
  mock_questions: number;
  confidence: 'insufficient' | 'building' | 'established' | 'strong';
  calculated_at: string;
};

type SubjectReadinessHistoryRow = Pick<SubjectReadinessRow,
  'subject_id' | 'readiness_score' | 'raw_accuracy' | 'effective_questions' | 'evidence_questions' | 'confidence' | 'calculated_at'
> & {
  source_type: 'practice_result' | 'mock_result';
  source_id: string;
};

type SubjectReadinessConfigRow = {
  practice_weight: number | string;
  mock_weight: number | string;
  full_confidence_questions: number;
};

function mapSubjectReadinessRow(row: SubjectReadinessRow) {
  return {
    subjectId: row.subject_id,
    readinessScore: row.readiness_score,
    rawAccuracy: Number(row.raw_accuracy),
    effectiveQuestions: Number(row.effective_questions),
    evidenceQuestions: row.evidence_questions,
    practiceQuestions: row.practice_questions,
    mockQuestions: row.mock_questions,
    confidence: row.confidence,
    calculatedAt: row.calculated_at,
  };
}

/**
 * Deterministic readiness, calculated and snapshotted by PostgreSQL whenever
 * a server-scored practice or single-subject mock result is inserted. It is a
 * learning signal, never an exam-result prediction; `confidence` exposes the
 * amount of evidence behind it. See migration 20260824191253.
 */
studentRouter.get('/readiness', async (req, res, next) => {
  try {
    noStore(res);
    const requestedLimit = Number(req.query.historyLimit ?? 20);
    const historyLimit = Number.isInteger(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : 20;
    // All browser reads remain RLS-scoped.
    const client = userClient(req);
    const [snapshotsResult, historyResult, configResult] = await Promise.all([
      client
        .from('subject_readiness_snapshots')
        .select('subject_id, readiness_score, raw_accuracy, effective_questions, evidence_questions, practice_questions, mock_questions, confidence, calculated_at')
        .eq('user_id', req.user!.id)
        .order('calculated_at', { ascending: false }),
      client
        .from('subject_readiness_history')
        .select('subject_id, source_type, source_id, readiness_score, raw_accuracy, effective_questions, evidence_questions, confidence, calculated_at')
        .eq('user_id', req.user!.id)
        .order('calculated_at', { ascending: false })
        .limit(historyLimit),
      supabaseAdmin
        .from('subject_readiness_config')
        .select('practice_weight, mock_weight, full_confidence_questions')
        .eq('singleton', true)
        .single(),
    ]);
    if (snapshotsResult.error) throw snapshotsResult.error;
    if (historyResult.error) throw historyResult.error;
    if (configResult.error) throw configResult.error;
    const config = configResult.data as SubjectReadinessConfigRow;
    res.json({
      formulaVersion: 'v1',
      formula: `weighted_accuracy × min(1, sqrt(weighted_questions / ${config.full_confidence_questions})); practice=${Number(config.practice_weight)}, mock=${Number(config.mock_weight)}`,
      snapshots: ((snapshotsResult.data ?? []) as SubjectReadinessRow[]).map((row) => mapSubjectReadinessRow(row)),
      history: ((historyResult.data ?? []) as SubjectReadinessHistoryRow[]).map((row) => ({
        subjectId: row.subject_id,
        readinessScore: row.readiness_score,
        rawAccuracy: Number(row.raw_accuracy),
        effectiveQuestions: Number(row.effective_questions),
        evidenceQuestions: row.evidence_questions,
        confidence: row.confidence,
        calculatedAt: row.calculated_at,
        sourceType: row.source_type,
        sourceId: row.source_id,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Deviation from the literal `Body: Partial<UserProfile>` contract: xp,
// streakDays, todayQuestionsSolved, totalQuestionsSolved,
// totalTimeSpentSeconds, totalMocksCompleted, overallAccuracy,
// lastActiveDate, phoneNumber and telegramUsername are server-computed /
// Telegram-identity-derived fields. Letting a client PATCH them directly
// (as the pure client-side AppContext did) would let a student set their own
// XP or accuracy. Only genuinely user-editable profile fields are accepted;
// everything else in the body is silently ignored.
studentRouter.patch('/profile', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const patch: TableUpdate<'profiles'> = {};

    if ('name' in body) {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        res.status(400).json({ error: 'invalid_name' });
        return;
      }
      patch.name = body.name.trim();
    }
    if ('targetSubject' in body) {
      if (!isSubjectId(body.targetSubject)) {
        res.status(400).json({ error: 'invalid_target_subject' });
        return;
      }
      patch.target_subject = body.targetSubject;
    }
    if ('targetGrade' in body) {
      if (typeof body.targetGrade !== 'string' || !body.targetGrade.trim()) {
        res.status(400).json({ error: 'invalid_target_grade' });
        return;
      }
      patch.target_grade = body.targetGrade;
    }
    if ('avatar' in body) {
      if (typeof body.avatar !== 'string') {
        res.status(400).json({ error: 'invalid_avatar' });
        return;
      }
      patch.avatar = body.avatar;
    }
    if ('dailyGoal' in body) {
      if (!Number.isInteger(body.dailyGoal) || body.dailyGoal < 1) {
        res.status(400).json({ error: 'invalid_daily_goal' });
        return;
      }
      patch.daily_goal = body.dailyGoal;
    }
    if ('targetExamDate' in body) {
      if (body.targetExamDate !== null && (typeof body.targetExamDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.targetExamDate))) {
        res.status(400).json({ error: 'invalid_target_exam_date' });
        return;
      }
      patch.target_exam_date = body.targetExamDate;
    }
    if ('enrolledSubjects' in body) {
      if (!Array.isArray(body.enrolledSubjects) || body.enrolledSubjects.length === 0 || !body.enrolledSubjects.every(isSubjectId)) {
        res.status(400).json({ error: 'invalid_enrolled_subjects' });
        return;
      }
      patch.enrolled_subjects = body.enrolledSubjects;
    }

    if (Object.keys(patch).length === 0) {
      const row = await fetchProfile(req);
      res.json(mapProfileToUserProfile(row));
      return;
    }

    const { data, error } = await supabaseAdmin.from('profiles').update(patch).eq('id', req.user!.id).select('*').single();
    if (error) throw error;
    res.json(mapProfileToUserProfile(data as unknown as ProfileRow));
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/profile/enrolled-subjects/toggle', async (req, res, next) => {
  try {
    const subjectId = req.body?.subjectId;
    if (!isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }

    const row = await fetchProfile(req);
    const current = row.enrolled_subjects ?? [];
    const exists = current.includes(subjectId);

    let updatedSubjects: SubjectId[];
    if (exists) {
      if (current.length <= 1) {
        res.status(409).json({ error: 'min_one_subject' });
        return;
      }
      updatedSubjects = current.filter((s) => s !== subjectId);
    } else {
      updatedSubjects = [...current, subjectId];
    }

    const { error } = await supabaseAdmin.from('profiles').update({ enrolled_subjects: updatedSubjects }).eq('id', req.user!.id);
    if (error) throw error;
    res.json({ enrolledSubjects: updatedSubjects });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Bookmarks
// ============================================================================

async function currentBookmarks(req: Request): Promise<string[]> {
  const { data, error } = await userClient(req).from('bookmarks').select('question_id').eq('user_id', req.user!.id);
  if (error) throw error;
  return (data ?? []).map((r: { question_id: string }) => r.question_id);
}

studentRouter.get('/bookmarks', async (req, res, next) => {
  try {
    noStore(res);
    res.json({ bookmarks: await currentBookmarks(req) });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/bookmarks/toggle', async (req, res, next) => {
  try {
    const questionId = req.body?.questionId;
    if (typeof questionId !== 'string' || !questionId.trim()) {
      res.status(400).json({ error: 'invalid_question_id' });
      return;
    }

    const client = userClient(req);
    const { data: existing, error: findError } = await client
      .from('bookmarks')
      .select('id')
      .eq('user_id', req.user!.id)
      .eq('question_id', questionId)
      .maybeSingle();
    if (findError) throw findError;

    let isBookmarked: boolean;
    if (existing) {
      const { error } = await client.from('bookmarks').delete().eq('id', existing.id);
      if (error) throw error;
      isBookmarked = false;
    } else {
      const { error } = await client.from('bookmarks').insert({ user_id: req.user!.id, question_id: questionId });
      if (error) throw error;
      isBookmarked = true;
    }

    res.json({ bookmarks: await currentBookmarks(req), isBookmarked });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Wrong questions
// ============================================================================

async function currentWrongQuestions(req: Request): Promise<string[]> {
  const rows = await fetchAllRows<{ question_id: string }>((from, to) =>
    userClient(req).from('wrong_questions').select('question_id').eq('user_id', req.user!.id).order('id').range(from, to)
  );
  return rows.map((r) => r.question_id);
}

studentRouter.get('/wrong-questions', async (req, res, next) => {
  try {
    noStore(res);
    res.json({ wrongQuestionIds: await currentWrongQuestions(req) });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/wrong-questions', async (req, res, next) => {
  try {
    const questionId = req.body?.questionId;
    if (typeof questionId !== 'string' || !questionId.trim()) {
      res.status(400).json({ error: 'invalid_question_id' });
      return;
    }
    // Idempotent: rely on the unique(user_id, question_id) constraint and
    // ignore the conflict rather than pre-checking existence.
    const { error } = await userClient(req)
      .from('wrong_questions')
      .upsert({ user_id: req.user!.id, question_id: questionId }, { onConflict: 'user_id,question_id', ignoreDuplicates: true });
    if (error) throw error;
    res.json({ wrongQuestionIds: await currentWrongQuestions(req) });
  } catch (err) {
    next(err);
  }
});

studentRouter.delete('/wrong-questions/:questionId', async (req, res, next) => {
  try {
    const { error } = await userClient(req)
      .from('wrong_questions')
      .delete()
      .eq('user_id', req.user!.id)
      .eq('question_id', req.params.questionId);
    if (error) throw error;
    res.json({ wrongQuestionIds: await currentWrongQuestions(req) });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Practice sessions
// ============================================================================

/**
 * `revealAnswers`: `true` (default) preserves the pre-existing behavior for
 * internal callers like an active practice session's own question list
 * (the student is actively taking that specific session — this is not the
 * bulk-browsing vector). Pass `false` or a `Set` of already-answered
 * question ids for a genuinely public/browsing read (see GET /questions
 * below) so `correctOptionId`/`explanation` aren't handed out for content
 * the caller hasn't earned the right to see yet.
 */
async function questionsByIdsOrdered(
  ids: string[],
  centerId: string | null,
  revealAnswers: boolean | Set<string> = true,
  viewer?: { id: string; role: string }
): Promise<Question[]> {
  if (ids.length === 0) return [];
  let query = supabaseAdmin.from('questions').select('*').in('id', ids);
  // SECURITY: supabaseAdmin bypasses RLS, so this filter *is* the tenant and
  // visibility boundary for an id list the caller supplied. `viewer` must be
  // passed by every caller that hydrates a stored set (practice-session
  // resume, mock start), otherwise a teacher's own `visibility='private'`
  // question is filtered out on resume after surviving on create.
  query = applyQuestionVisibility(query, centerId, viewer);
  const { data, error } = await query;
  if (error) throw error;
  const byId = new Map(
    (data as unknown as QuestionRow[]).map((r) => [
      r.id,
      mapQuestionRow(r, revealAnswers === true || (revealAnswers instanceof Set && revealAnswers.has(r.id))),
    ])
  );
  return ids.map((id) => byId.get(id)).filter((q): q is Question => Boolean(q));
}

/**
 * Every question this student has actually answered — via a non-null practice
 * option/open response or a valid A-D value in a completed mock's user_answers.
 * This is the set carved out of the "hide answers from browsing" rule
 * below: once you've actually answered a question for real, seeing its
 * answer again in a review/search context isn't the bulk-scraping vector
 * this exists to close.
 */
export async function getAnsweredQuestionIds(client: ReturnType<typeof supabaseForUser>, userId: string): Promise<Set<string>> {
  const [practiceRes, mockRes] = await Promise.all([
    client
      .from('practice_session_answers')
      .select('question_id, selected_option_id, answer_text, dont_know, practice_sessions!inner(user_id)')
      .eq('practice_sessions.user_id', userId),
    client.from('mock_exam_results').select('question_ids, user_answers').eq('user_id', userId),
  ]);
  if (practiceRes.error) throw practiceRes.error;
  if (mockRes.error) throw mockRes.error;

  return answeredQuestionIds(
    (practiceRes.data ?? []) as { question_id: string; selected_option_id: string | null; answer_text: string | null; dont_know: boolean }[],
    (mockRes.data ?? []) as { question_ids: string[]; user_answers: Record<string, unknown> | null }[]
  );
}

/**
 * A student may hydrate a question id only if it belongs to a subject they
 * study, or if it is already in a set the server itself handed them (a mock
 * attempt or a practice session of their own). Without this, POST
 * /questions/by-ids hydrated any standard-bank id for any account, which is
 * what turned guessable ids into a usable enumeration oracle.
 *
 * The ownership fallback only runs when the enrolment filter actually drops
 * something — for a normal student it never does. It exists for the B2B case
 * where a teacher assigns a mock in a subject the student has not added to
 * their own B2C selection, the same exception POST /practice-sessions makes
 * for homework.
 */
async function limitToOwnedOrEnrolled(req: Request, items: Question[]): Promise<Question[]> {
  if (isStaffRole(req.user!.role) || items.length === 0) return items;
  const profile = await fetchProfile(req);
  const enrolled = new Set(profile.enrolled_subjects ?? []);
  const outside = items.filter((question) => !enrolled.has(question.subjectId));
  if (outside.length === 0) return items;

  const outsideIds = outside.map((question) => question.id);
  const [attempts, sessions, results] = await Promise.all([
    supabaseAdmin
      .from('mock_exam_attempts')
      .select('question_ids')
      .eq('user_id', req.user!.id)
      .overlaps('question_ids', outsideIds),
    supabaseAdmin
      .from('practice_sessions')
      .select('question_ids')
      .eq('user_id', req.user!.id)
      .overlaps('question_ids', outsideIds),
    supabaseAdmin
      .from('mock_exam_results')
      .select('question_ids')
      .eq('user_id', req.user!.id)
      .overlaps('question_ids', outsideIds),
  ]);
  if (attempts.error) throw attempts.error;
  if (sessions.error) throw sessions.error;
  if (results.error) throw results.error;
  const owned = new Set<string>();
  for (const row of [...(attempts.data ?? []), ...(sessions.data ?? []), ...(results.data ?? [])] as { question_ids: string[] | null }[]) {
    for (const id of row.question_ids ?? []) owned.add(id);
  }
  return items.filter((question) => enrolled.has(question.subjectId) || owned.has(question.id));
}

/** Staff roles author/manage question content and need to see answers when
 * browsing (homework question picker, global question bank admin) — only a
 * plain student's browsing reads get redacted. */
export function isStaffRole(role: string): boolean {
  return role === 'teacher' || role === 'center_admin' || role === 'superadmin';
}

async function loadFullSession(req: Request, row: PracticeSessionRow) {
  const client = userClient(req);
  const { data: answerRows, error: answersError } = await client
    .from('practice_session_answers')
    .select('question_id, selected_option_id, answer_text, is_correct, time_spent_seconds, dont_know')
    .eq('session_id', row.id);
  if (answersError) throw answersError;
  const answers = mapPracticeSessionAnswers(answerRows as PracticeSessionAnswerRow[]);
  // Only reveal correctOptionId/explanation for questions THIS session has
  // actually answered — a fresh/unanswered question in the set must stay
  // redacted here too, not just on GET /api/questions (see the answer-key
  // scraping fix earlier this session; POST /practice-sessions and this
  // loader independently fetch full Question rows and were missing the same
  // guard). Completing an empty session must not turn every skipped question
  // into an answered one: only questions with a submitted option/open answer
  // are eligible for student review.
  const revealSet = isStaffRole(req.user!.role)
    ? true
    : new Set(
        (answerRows as PracticeSessionAnswerRow[])
          .filter(hasSubmittedPracticeAnswer)
          .map((answer) => answer.question_id)
      );
  const questions = await questionsByIdsOrdered(row.question_ids, req.user!.centerId, revealSet, {
    id: req.user!.id,
    role: req.user!.role,
  });
  for (const question of questions) {
    if (answers[question.id]) answers[question.id].gradingStatus = question.authoringContext?.module === 'writing' ? 'ungraded' : 'graded';
  }
  return mapPracticeSessionState(row, questions, answers);
}

const MAX_UNFINISHED_PRACTICE_SESSIONS = 10;

/**
 * Unit/group test ("Bo‘lim testi", "Mavzu testi"): up to `count` questions
 * dealt round-robin from each topic's shuffled pile, so every topic in the
 * unit is covered before any topic repeats and no topic crowds out the rest.
 */
function spreadAcrossTopics<T extends { id: string; topic_id: string }>(rows: T[], count: number): T[] {
  const byTopic = new Map<string, T[]>();
  for (const row of rows) {
    const list = byTopic.get(row.topic_id) ?? [];
    list.push(row);
    byTopic.set(row.topic_id, list);
  }
  const queues = shuffle([...byTopic.values()].map((list) => shuffle(list)));
  const selected: T[] = [];
  while (selected.length < count) {
    let progressed = false;
    for (const queue of queues) {
      if (selected.length >= count) break;
      const next = queue.shift();
      if (!next) continue;
      selected.push(next);
      progressed = true;
    }
    if (!progressed) break;
  }
  return selected;
}

// 751 of the bank's 764 (topic × difficulty) partitions hold <=300 questions,
// so the old 300 ceiling meant one request per partition drained the lot —
// and GET /topics publishes the partition map anonymously. 50 is well above
// every real client path (PracticeSetup caps at 20, Course Challenge asks for
// 30, the largest session ever recorded live is 51) and well below a whole
// partition. Homework is exempt: its question set is fixed at assignment time
// and already bounded by MAX_HOMEWORK_QUESTIONS (homework.ts), and this route
// ignores totalQuestions entirely on that branch.
const MAX_PRACTICE_QUESTIONS = 50;

studentRouter.post('/practice-sessions', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const subjectId = body.subjectId;
    const topicId = typeof body.topicId === 'string' && body.topicId ? body.topicId : 'all';
    const difficulty = body.difficulty;
    const totalQuestions = body.totalQuestions;
    const mode = body.mode ?? 'practice';
    // Topic practice launched from the card list walks questions in bank
    // order (no shuffle) so "question 3" on screen always means the same
    // question — the reference-app UX the redesign asked for.
    const sequential = body.sequential === true;

    if (!isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (LEGACY_STUB_TOPIC_IDS.has(topicId)) {
      res.status(400).json({ error: 'invalid_topic_id' });
      return;
    }
    if (!DIFFICULTIES.includes(difficulty)) {
      res.status(400).json({ error: 'invalid_difficulty' });
      return;
    }
    const isHomeworkRequest = Boolean(body.homeworkAssignmentId);
    const maxTotalQuestions = isHomeworkRequest ? 300 : MAX_PRACTICE_QUESTIONS;
    if (!Number.isInteger(totalQuestions) || totalQuestions < 1 || totalQuestions > maxTotalQuestions) {
      res.status(400).json({ error: 'invalid_total_questions', max: maxTotalQuestions });
      return;
    }
    if (!(PRACTICE_MODES as readonly string[]).includes(mode)) {
      res.status(400).json({ error: 'invalid_mode' });
      return;
    }

    const centerId = req.user!.centerId;
    const client = userClient(req);

    // Neither of these depends on anything below; start them now so they
    // overlap the question reads instead of adding round trips after them.
    const profilePromise = fetchProfile(req);
    const openRowsPromise = Promise.resolve(
      supabaseAdmin
        .from('practice_sessions')
        .select('id, started_at')
        .eq('user_id', req.user!.id)
        .eq('is_completed', false)
        .order('started_at', { ascending: true })
    );
    profilePromise.catch(() => undefined);
    openRowsPromise.catch(() => undefined);

    // Homework: the exact question set was fixed at assignment-creation
    // time (hand-picked or AI-extracted) — no random subset, no
    // difficulty/topic re-filtering. The RLS-scoped select below is also
    // the access check: a homework the caller's group isn't assigned
    // resolves to zero rows (404), same tenant-isolation convention as
    // everywhere else in this file.
    let homeworkAssignmentId: string | null = null;
    if ('homeworkAssignmentId' in body && body.homeworkAssignmentId) {
      if (typeof body.homeworkAssignmentId !== 'string') {
        res.status(400).json({ error: 'invalid_homework_assignment_id' });
        return;
      }
      const { data: homework, error: homeworkError } = await client
        .from('homework_assignments')
        .select('id, kind, question_ids')
        .eq('id', body.homeworkAssignmentId)
        .eq('kind', 'topic_practice')
        .maybeSingle();
      if (homeworkError) throw homeworkError;
      if (!homework) {
        res.status(404).json({ error: 'homework_not_found' });
        return;
      }
      homeworkAssignmentId = homework.id;
    }

    // A student's subject choices are an actual content boundary, not just
    // a picker preference. B2B homework is the deliberate exception: a
    // teacher may assign the group subject even if the student has not yet
    // added it to their personal B2C selection.
    const profile = await profilePromise;
    const enrolledSubjects = new Set(profile.enrolled_subjects ?? []);
    if (!homeworkAssignmentId && !enrolledSubjects.has(subjectId)) {
      res.status(403).json({ error: 'subject_not_enrolled' });
      return;
    }

    // wrong_questions/bookmarks/homework already know their exact question
    // ids (and those ids can span subjects), so fetch precisely those rows
    // via .in('id', ...) — cheap and immune to the 1000-row PostgREST cap.
    // Only plain topic-based 'practice' mode needs the broader subject bank,
    // fetched paginated (see fetchAllRows — a subject alone can exceed 1000
    // rows, confirmed live on the mathematics bank).
    let candidates: Question[];
    let isCourseChallenge = false;
    let keepServerOrder = false;
    if (homeworkAssignmentId) {
      const { data: homeworkRow } = await client
        .from('homework_assignments')
        .select('question_ids')
        .eq('id', homeworkAssignmentId)
        .single();
      const homeworkQuestionIds = [...new Set((homeworkRow?.question_ids ?? []) as string[])];
      // SECURITY: question_ids on a homework row is an unconstrained text[]
      // (no FK, see 0014_homework.sql) and any teacher in the center can read
      // any assignment's ids, so hydrating them through supabaseAdmin without
      // this filter would hand a non-author teacher another teacher's
      // `visibility='private'` questions — answer key included, since staff
      // callers get the unredacted mapping below.
      const rows = homeworkQuestionIds.length > 0
        ? await fetchAllRows<QuestionRow>((from, to) =>
            applyQuestionVisibility(
              supabaseAdmin.from('questions').select('*').in('id', homeworkQuestionIds),
              centerId,
              { id: req.user!.id, role: req.user!.role }
            ).range(from, to)
          )
        : [];
      if (homeworkQuestionIds.length > 0 && rows.length === 0) {
        res.status(400).json({ error: 'homework_questions_unavailable' });
        return;
      }
      candidates = rows.map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
    } else if (mode === 'wrong_questions' || mode === 'bookmarks') {
      const ids = [...new Set(mode === 'wrong_questions' ? await currentWrongQuestions(req) : await currentBookmarks(req))];
      // SECURITY: same reason as the homework branch — these ids come from
      // rows the caller controls (their own bookmarks/wrong answers), so the
      // visibility filter is the only thing keeping another center's or
      // another teacher's private questions out of a supabaseAdmin read.
      const rows = ids.length > 0
        ? await fetchAllRows<QuestionRow>((from, to) =>
            applyQuestionVisibility(
              supabaseAdmin.from('questions').select('*').in('id', ids),
              centerId,
              { id: req.user!.id, role: req.user!.role }
            ).range(from, to)
          )
        : [];
      // This pool spans every subject a student has ever gotten wrong/
      // bookmarked. Keep it to the enrolled subjects so a historical
      // bookmark cannot silently reintroduce content a student no longer
      // studies.
      candidates = rows
        .filter((row) => enrolledSubjects.has(row.subject_id))
        .map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
      if (candidates.length === 0) {
        const subjectRows = await fetchAllRows<QuestionRow>((from, to) => {
          let q = supabaseAdmin.from('questions').select('*').eq('subject_id', subjectId).eq('is_retired', false);
          q = excludeLegacyStubTopics(q);
          q = applyQuestionVisibility(q, centerId);
          return q.range(from, to);
        });
        candidates = subjectRows.map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
      }
    } else if (isUnitOrGroupTestKey(topicId)) {
      // "Bo‘lim testi" / "Mavzu testi" from Darslar: topicId is a unit or
      // topic-group key (see src/pages/Lessons/topicGroups.ts), resolved
      // against the live curriculum with the same rules the client groups by,
      // so "Qayta urinish" from the finish screen replays the same scope.
      const { topics: catalogTopics, units: catalogUnits } = await loadCurriculumCatalog();
      const subjectTopics = catalogTopics.filter((row) => row.subject_id === subjectId && !LEGACY_STUB_TOPIC_IDS.has(row.id));
      const subjectUnits = catalogUnits.filter((unit) => unit.subject_id === subjectId);
      const subjectUnitIds = new Set(subjectUnits.map((unit) => unit.id));
      const unitTopicSets = [
        ...subjectUnits.map((unit) => ({ name: unit.name, topicIds: subjectTopics.filter((row) => row.unit_id === unit.id).map((row) => row.id) })),
        { name: DEFAULT_UNIT_NAME, topicIds: subjectTopics.filter((row) => !row.unit_id || !subjectUnitIds.has(row.unit_id)).map((row) => row.id) },
      ];
      const scopeTopicIds = new Set(resolveTestTopicIds(topicId, unitTopicSets, subjectTopics));
      if (scopeTopicIds.size === 0) {
        res.status(400).json({ error: 'invalid_topic_id' });
        return;
      }
      // Same light, visibility-filtered read Course Challenge selects from.
      const lightRowsRes = await supabaseAdmin.rpc('questions_light_by_subject', { p_subject_id: subjectId, p_center_id: centerId ?? undefined });
      if (lightRowsRes.error) throw lightRowsRes.error;
      const inScope = (lightRowsRes.data as { id: string; topic_id: string }[]).filter((row) => scopeTopicIds.has(row.topic_id));
      const pickedIds = spreadAcrossTopics(inScope, totalQuestions).map((row) => row.id);
      const fullRows = pickedIds.length > 0
        ? await fetchAllRows<QuestionRow>((from, to) =>
            supabaseAdmin.from('questions').select('*').in('id', pickedIds).range(from, to)
          )
        : [];
      const byId = new Map(fullRows.map((row) => [row.id, row]));
      candidates = pickedIds
        .map((id) => byId.get(id))
        .filter((row): row is QuestionRow => Boolean(row))
        .map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
      keepServerOrder = true;
    } else if (topicId === 'all' && difficulty === 'mixed') {
      // Course Challenge: the only real caller of topicId='all' + mode='practice'
      // (see CourseChallenge.tsx) — a deliberately diverse sample, not a
      // plain random slice. See selectDiverseCourseChallengeSet.
      //
      // Selection only needs `id`+`topic_id` (not full rows with question
      // text/options/explanation) and the two prerequisite queries don't
      // depend on each other — fetching both in parallel and hydrating full
      // rows for just the ~30 selected ids (instead of paginating every
      // full row for the whole subject, ~2000+ rows for math) cut this from
      // a measured ~3.7s down to under a second. The 3.7s version wasn't
      // failing, just slow enough that the UI's brief "loading" flash of
      // Question Bank looked like it had silently gone nowhere.
      isCourseChallenge = true;
      const [lightRowsRes, recentSessionsRes] = await Promise.all([
        supabaseAdmin.rpc('questions_light_by_subject', { p_subject_id: subjectId, p_center_id: centerId ?? undefined }),
        client
          .from('practice_sessions')
          .select('question_ids')
          .eq('user_id', req.user!.id)
          .eq('subject_id', subjectId)
          .eq('topic_id', 'all')
          .eq('mode', 'practice')
          .order('started_at', { ascending: false })
          .limit(2),
      ]);
      if (lightRowsRes.error) throw lightRowsRes.error;
      if (recentSessionsRes.error) throw recentSessionsRes.error;
      const avoidIds = new Set(
        (recentSessionsRes.data as { question_ids: string[] }[] | null ?? []).flatMap((r) => r.question_ids ?? [])
      );

      const pickedLight = selectDiverseCourseChallengeSet(
        lightRowsRes.data as { id: string; topic_id: string }[],
        totalQuestions,
        avoidIds
      );
      const pickedIds = pickedLight.map((r) => r.id);
      const fullRows = pickedIds.length > 0
        ? await fetchAllRows<QuestionRow>((from, to) =>
            supabaseAdmin.from('questions').select('*').in('id', pickedIds).range(from, to)
          )
        : [];
      // fetchAllRows doesn't preserve the diverse ordering (it comes back
      // in whatever order Postgres returns .in() matches) — re-sort into
      // pickedIds' order so the "no two adjacent same topic" guarantee
      // that selectDiverseCourseChallengeSet built actually survives into
      // the delivered question order.
      const byId = new Map(fullRows.map((row) => [row.id, row]));
      candidates = pickedIds
        .map((id) => byId.get(id))
        .filter((row): row is QuestionRow => Boolean(row))
        .map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
    } else {
      // Only `totalQuestions` rows are ever kept from this pool, so only that
      // many are read: the first N in bank order for a sequential walk, or a
      // random N picked in Postgres (practice_random_questions, same filters)
      // for a shuffled one — instead of downloading the whole topic (up to
      // ~3k full rows for the "umumiy testlar" topics) to slice or shuffle here.
      const pick = async (topic: string | null, level: Difficulty | null): Promise<QuestionRow[]> => {
        if (sequential) {
          let q = supabaseAdmin.from('questions').select('*').eq('subject_id', subjectId).eq('is_retired', false);
          if (topic !== null) q = q.eq('topic_id', topic);
          else q = excludeLegacyStubTopics(q);
          if (level !== null) q = q.eq('difficulty', level as 'easy' | 'medium' | 'hard');
          q = applyQuestionVisibility(q, centerId);
          const { data, error } = await q.range(0, totalQuestions - 1);
          if (error) throw error;
          return (data ?? []) as unknown as QuestionRow[];
        }
        const { data, error } = await supabaseAdmin.rpc('practice_random_questions', {
          p_subject_id: subjectId,
          p_topic_id: topic,
          p_difficulty: level,
          p_center_id: centerId ?? null,
          p_exclude_topic_ids: topic === null ? [...LEGACY_STUB_TOPIC_IDS] : null,
          p_limit: totalQuestions,
        });
        if (error) throw error;
        return (data ?? []) as unknown as QuestionRow[];
      };
      let subjectRows = await pick(topicId !== 'all' ? topicId : null, difficulty !== 'mixed' ? difficulty : null);
      if (subjectRows.length === 0) subjectRows = await pick(null, null);
      candidates = subjectRows.map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
    }

    const selected = homeworkAssignmentId || isCourseChallenge || keepServerOrder
      ? candidates
      : sequential
      ? candidates.slice(0, Math.min(totalQuestions, candidates.length))
      : shuffle(candidates).slice(0, Math.min(totalQuestions, candidates.length));
    if (selected.length === 0) {
      // Not part of the original client logic (localStorage always had a
      // seeded question bank so this branch never fired) — the server can
      // legitimately have zero visible questions for a subject, so guard it
      // explicitly rather than creating a nonsensical 0-question session.
      res.status(400).json({ error: 'no_questions_available' });
      return;
    }

    // Unfinished sessions are kept, not deleted: /practice-sessions/unfinished
    // and its "Davom ettirish" grid exist precisely so a student can come back
    // to work they started. Only sessions with no saved answer at all are
    // pruned, and only to stay under the cap — a session that holds real work
    // is never removed on the student's behalf. If the cap is full of started
    // sessions, the student has to finish or discard one explicitly.
    const { data: openRows, error: openError } = await openRowsPromise;
    if (openError) throw openError;
    const openSessions = (openRows ?? []) as { id: string; started_at: string }[];
    if (openSessions.length >= MAX_UNFINISHED_PRACTICE_SESSIONS) {
      const openIds = openSessions.map((row) => row.id);
      const { data: answerRows, error: answersError } = await supabaseAdmin
        .from('practice_session_answers')
        .select('session_id')
        .in('session_id', openIds);
      if (answersError) throw answersError;
      const startedIds = new Set((answerRows as { session_id: string }[]).map((row) => row.session_id));
      const removable = openIds
        .filter((id) => !startedIds.has(id))
        .slice(0, openSessions.length - MAX_UNFINISHED_PRACTICE_SESSIONS + 1);
      if (removable.length < openSessions.length - MAX_UNFINISHED_PRACTICE_SESSIONS + 1) {
        res.status(409).json({
          error: 'too_many_unfinished_sessions',
          unfinishedCount: openSessions.length,
          limit: MAX_UNFINISHED_PRACTICE_SESSIONS,
        });
        return;
      }
      const { error: pruneError } = await supabaseAdmin
        .from('practice_sessions')
        .delete()
        .in('id', removable)
        .eq('user_id', req.user!.id);
      if (pruneError) throw pruneError;
    }

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('practice_sessions')
      .insert({
        user_id: req.user!.id,
        subject_id: subjectId,
        topic_id: topicId,
        difficulty,
        mode,
        total_questions: selected.length,
        question_ids: selected.map((q) => q.id),
        current_index: 0,
        is_completed: false,
        time_spent_seconds: 0,
        homework_assignment_id: homeworkAssignmentId,
      })
      .select('*')
      .single();
    if (insertError) throw insertError;

    const row = inserted as PracticeSessionRow;
    res.status(201).json(mapPracticeSessionState(row, selected, {}));
  } catch (err) {
    next(err);
  }
});

// Every abandoned/incomplete session, not just the latest — a student who
// started topic A, left, then started topic B has two of these sitting
// around; only the most recent was ever resumable before. Lightweight
// (question_ids length is enough for "N ta savoldan M tasi javob berilgan"
// without hydrating full question rows for sessions the student might not
// even pick).
studentRouter.get('/practice-sessions/unfinished', async (req, res, next) => {
  try {
    noStore(res);
    const { data, error } = await userClient(req)
      .from('practice_sessions')
      .select('id, subject_id, topic_id, difficulty, mode, total_questions, question_ids, started_at')
      .eq('user_id', req.user!.id)
      .eq('is_completed', false)
      .order('started_at', { ascending: false });
    if (error) throw error;

    const rows = data as {
      id: string;
      subject_id: SubjectId;
      topic_id: string;
      difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
      mode: 'practice' | 'wrong_questions' | 'bookmarks';
      total_questions: number;
      question_ids: string[];
      started_at: string;
    }[];

    const sessionIds = rows.map((r) => r.id);
    const answeredCounts = new Map<string, number>();
    if (sessionIds.length > 0) {
      const { data: answerRows, error: answersError } = await supabaseAdmin
        .from('practice_session_answers')
        .select('session_id')
        .in('session_id', sessionIds);
      if (answersError) throw answersError;
      for (const row of answerRows as { session_id: string }[]) {
        answeredCounts.set(row.session_id, (answeredCounts.get(row.session_id) ?? 0) + 1);
      }
    }

    res.json({
      items: rows.map((row) => ({
        id: row.id,
        subjectId: row.subject_id,
        topicId: row.topic_id,
        difficulty: row.difficulty,
        mode: row.mode,
        totalQuestions: row.total_questions,
        answeredCount: answeredCounts.get(row.id) ?? 0,
        startedAt: row.started_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/practice-sessions/active', async (req, res, next) => {
  try {
    noStore(res);
    const { data, error } = await userClient(req)
      .from('practice_sessions')
      .select('*')
      .eq('user_id', req.user!.id)
      .eq('is_completed', false)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.json({ session: null });
      return;
    }
    const session = await loadFullSession(req, data as PracticeSessionRow);
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

async function fetchOwnedSession(req: Request, sessionId: string): Promise<PracticeSessionRow | null> {
  const { data, error } = await userClient(req)
    .from('practice_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', req.user!.id)
    .maybeSingle();
  if (error) throw error;
  return (data as PracticeSessionRow) ?? null;
}

// Fetches one specific session in full — used when the student picks a
// particular card off the "continue solving" list rather than just resuming
// whichever was most recent (see GET /practice-sessions/unfinished).
// Registered after the literal /active and /unfinished routes above so
// Express's path matching doesn't treat those as an :sessionId value.
studentRouter.get('/practice-sessions/:sessionId', async (req, res, next) => {
  try {
    noStore(res);
    const session = await fetchOwnedSession(req, req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }
    res.json({ session: await loadFullSession(req, session) });
  } catch (err) {
    next(err);
  }
});

studentRouter.patch('/practice-sessions/:sessionId/answer', async (req, res, next) => {
  try {
    // This response reveals the answer key for the question just answered —
    // deliberately, it is the feedback loop. Looped, it also drains the whole
    // bank's keys one row at a time, so the loop is bounded rather than the
    // reveal removed. 120/minute is roughly 4x faster than a human can click
    // through a question, so no real session reaches it.
    const body = req.body ?? {};
    const { questionId, selectedOptionId = null, answerText, subPartAnswers, isCorrect, timeSpentSeconds } = body;
    // Bilmayman: an explicit "I don't know". Recorded as answered-wrong with
    // no option/text (see migration 20260925193026) and, like a wrong pick,
    // it reveals the key for this one question — same rate limit as above.
    if (body.dontKnow !== undefined && typeof body.dontKnow !== 'boolean') {
      res.status(400).json({ error: 'invalid_dont_know' });
      return;
    }
    const dontKnow = body.dontKnow === true;
    if (dontKnow && (selectedOptionId !== null || (typeof answerText === 'string' && answerText.trim()) || subPartAnswers !== undefined)) {
      res.status(400).json({ error: 'dont_know_with_answer' });
      return;
    }

    if (typeof questionId !== 'string' || !questionId.trim()) {
      res.status(400).json({ error: 'invalid_question_id' });
      return;
    }
    if (selectedOptionId !== null && !(OPTION_IDS as readonly string[]).includes(selectedOptionId)) {
      res.status(400).json({ error: 'invalid_selected_option_id' });
      return;
    }
    if (answerText !== undefined && (typeof answerText !== 'string' || answerText.length > 5_000)) {
      res.status(400).json({ error: 'invalid_answer_text' });
      return;
    }
    // Same shape as a mock's MockOpenAnswer.subParts: a sub-part id -> the
    // student's text for it. Only a plain string per key is accepted, and
    // each is bounded the same as a whole-question answerText.
    if (
      subPartAnswers !== undefined &&
      (typeof subPartAnswers !== 'object' || subPartAnswers === null || Array.isArray(subPartAnswers) ||
        Object.values(subPartAnswers).some((value) => typeof value !== 'string' || (value as string).length > 5_000))
    ) {
      res.status(400).json({ error: 'invalid_sub_part_answers' });
      return;
    }
    // `isCorrect` in the request body is NOT trusted for grading (see below —
    // it's still required/type-checked only for backward compatibility with
    // older clients that still send it). A client that fabricated
    // isCorrect:true regardless of what it actually selected would otherwise
    // inflate its own accuracy/streak/XP — this is graded server-side from
    // the real answer key instead.
    if (typeof isCorrect !== 'boolean') {
      res.status(400).json({ error: 'invalid_is_correct' });
      return;
    }
    if (!Number.isFinite(timeSpentSeconds) || timeSpentSeconds < 0) {
      res.status(400).json({ error: 'invalid_time_spent_seconds' });
      return;
    }
    // Client timers can continue in a background tab. Bound a single answer
    // to ten active minutes so an abandoned page cannot inflate study-time
    // analytics or the student's profile ledger indefinitely.
    const boundedTimeSpentSeconds = Math.min(Math.round(timeSpentSeconds), 600);

    // The rate-limit check, the session and the answer-key row are three
    // independent reads; they run together, and the limit is still decided
    // before anything is written or revealed.
    let answerQuery = supabaseAdmin.from('questions').select('*').eq('id', questionId);
    answerQuery = applyQuestionVisibility(answerQuery, req.user!.centerId);
    const [limit, session, answerLookup] = await Promise.all([
      enforce(`practice_answer:user:${req.user!.id}`, 120, 60).then(() => null, (err: unknown) => err),
      fetchOwnedSession(req, req.params.sessionId),
      answerQuery.maybeSingle(),
    ]);
    if (limit) {
      if (limit instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(limit.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw limit;
    }
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }
    if (session.is_completed) {
      res.status(409).json({ error: 'already_completed' });
      return;
    }
    if (!session.question_ids.includes(questionId)) {
      res.status(400).json({ error: 'question_not_in_session' });
      return;
    }

    // Real grading: never trust the client's isCorrect claim. Look up the
    // actual answer key for this one question and compare server-side.
    // Fetches the full row (not just correct_option_id) so it can also be
    // reused below as the one revealed question in the response — avoids a
    // second, much larger loadFullSession() call that re-fetched every
    // question in the whole session on every single Check click (verified
    // live as the real cause of "checking takes so much time": a 30-question
    // Course Challenge was re-downloading all 30 full question rows for
    // every one answer submitted).
    const { data: answerRow, error: answerLookupError } = answerLookup;
    if (answerLookupError) throw answerLookupError;
    if (!answerRow) {
      res.status(400).json({ error: 'question_not_found' });
      return;
    }
    const rowSubParts = Array.isArray(answerRow.sub_parts) ? (answerRow.sub_parts as { id?: unknown; label?: unknown }[]) : [];
    const isSubPartsQuestion = answerRow.is_open_question && answerRow.open_answer_type === 'subparts' && rowSubParts.length > 0;
    // p_answer_text/answerText/hasSubmittedAnswer below are one shared text
    // slot (practice_session_answers.answer_text has no per-sub-part column),
    // so a sub-parts submission is rendered into it the same way the mock
    // review screen shows a MockOpenAnswer: "a) ... ; b) ...".
    const submittedAnswerText = isSubPartsQuestion
      ? rowSubParts
          .map((part, index) => {
            const label = typeof part.label === 'string' && part.label ? part.label : String.fromCharCode(97 + index);
            const id = typeof part.id === 'string' ? part.id : label;
            const value = subPartAnswers && typeof subPartAnswers === 'object' ? subPartAnswers[id] : undefined;
            return typeof value === 'string' && value.trim() ? `${label}) ${value.trim()}` : null;
          })
          .filter((entry): entry is string => entry !== null)
          .join('; ')
      : typeof answerText === 'string'
        ? answerText.trim()
        : '';
    const authoringContext = answerRow.authoring_context && typeof answerRow.authoring_context === 'object' && !Array.isArray(answerRow.authoring_context)
      ? answerRow.authoring_context as { acceptedAnswers?: unknown; module?: string; minWords?: number; maxWords?: number }
      : undefined;
    const isWriting = authoringContext?.module === 'writing';
    if (dontKnow && isWriting) {
      res.status(400).json({ error: 'dont_know_not_supported' });
      return;
    }
    if (isWriting) {
      const words = submittedAnswerText.split(/\s+/).filter(Boolean).length;
      if ((authoringContext.minWords && words < authoringContext.minWords) || (authoringContext.maxWords && words > authoringContext.maxWords)) {
        res.status(400).json({ error: 'writing_word_limit', message: 'Yozma javob topshiriqdagi so‘z chegarasiga mos bo‘lishi kerak.' });
        return;
      }
    }
    // gradeSubmittedAnswer (answerEquivalence.ts) is the one grader used
    // everywhere else a question gets marked — MCQ, plain open text, and
    // sub-parts (partial credit per sub-part, weighted by its own points).
    // Practice has no partial-credit storage (is_correct is a bare boolean),
    // so a sub-parts answer only counts here when every sub-part matched.
    const submittedForGrading = answerRow.is_open_question
      ? isSubPartsQuestion
        ? { subParts: subPartAnswers && typeof subPartAnswers === 'object' ? subPartAnswers : {} }
        : { text: submittedAnswerText }
      : selectedOptionId;
    const credit = gradeSubmittedAnswer(answerRow as unknown as GradableQuestionRow, submittedForGrading);
    const correctIsCorrect = isWriting || dontKnow ? false : credit.ratio === 1;

    if (answerRow.is_open_question && !credit.answered && !dontKnow) {
      res.status(400).json({ error: 'answer_required' });
      return;
    }

    const { data: updatedSession, error: updateError } = await supabaseAdmin.rpc('save_practice_answer', {
      p_session_id: session.id, p_user_id: req.user!.id, p_question_id: questionId,
      p_option: answerRow.is_open_question || dontKnow ? null : selectedOptionId,
      p_answer_text: answerRow.is_open_question && !dontKnow ? submittedAnswerText : null,
      p_is_correct: correctIsCorrect, p_seconds: boundedTimeSpentSeconds, p_ungraded: isWriting,
      p_dont_know: dontKnow,
    });
    if (updateError) {
      if (updateError.code === '23505') { res.status(409).json({ error: 'already_completed' }); return; }
      if (updateError.code === 'P0002') { res.status(404).json({ error: 'session_not_found' }); return; }
      throw updateError;
    }

    // Only this one question + this one answer, not the whole session — see
    // the comment on the answer-key lookup above. The client (updateActiveSessionAnswer
    // in AppContext.tsx) already only ever reads session.questions.find(this
    // question) and session.answers[this question] out of this response, so
    // this has been a safe, drop-in size reduction, not a behavior change.
    const hasSubmittedAnswer = dontKnow || (answerRow.is_open_question ? Boolean(submittedAnswerText) : selectedOptionId !== null);
    const revealedQuestion = mapQuestionRow(answerRow as unknown as QuestionRow, hasSubmittedAnswer);
    const answerEntry: UserAnswer = {
      questionId,
      selectedOptionId,
      answerText: answerRow.is_open_question && !dontKnow ? submittedAnswerText : null,
      gradingStatus: isWriting ? 'ungraded' : 'graded',
      isCorrect: correctIsCorrect,
      timeSpentSeconds,
      ...(dontKnow ? { dontKnow: true } : {}),
    };
    const minimalSession = mapPracticeSessionState(updatedSession as unknown as PracticeSessionRow, [revealedQuestion], {
      [questionId]: answerEntry,
    });
    res.json(minimalSession);
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/practice-sessions/:sessionId/finish', async (req, res, next) => {
  try {
    // The whole finish operation (grade, insert practice_results, close the
    // session, update profile stats/streak/xp, log the xp event) runs as one
    // atomic Postgres transaction inside the service-only
    // finish_practice_session RPC — see
    // migrations/20260824103000_harden_client_data_boundaries.sql. Row locks there mean
    // two concurrent finishes for the same user (double-tap, two tabs) can
    // never lose one side's stat update the way separate
    // read-then-write-from-JS calls could.
    const { data, error } = await supabaseAdmin.rpc('finish_practice_session', {
      p_session_id: req.params.sessionId,
      p_user_id: req.user!.id,
    });
    if (error) {
      if (error.code === 'P0002') {
        res.status(404).json({ error: 'session_not_found' });
        return;
      }
      if (error.code === '23505') {
        res.status(409).json({ error: 'already_completed' });
        return;
      }
      throw error;
    }

    const { result, profile } = data as unknown as { result: PracticeResultRow; profile: ProfileRow };
    // The result is already committed; the three follow-ups below only read
    // (or, for achievements, upsert their own rows), so they run together.
    const [, [session, masteryChange]] = await Promise.all([
      syncAchievementProgress(req, profile).catch((error) => {
        console.error('Achievement refresh deferred after saved practice', error);
      }),
      (async (): Promise<[Awaited<ReturnType<typeof loadFullSession>> | null, PracticeMasteryChange | null]> => {
        // Also return the now-completed session with every question revealed
        // (see loadFullSession's row.is_completed branch) — the client uses
        // this to power the post-finish "review all questions" screen without
        // a second round-trip, including correct answers for any question the
        // student skipped rather than answered.
        const sessionRow = await fetchOwnedSession(req, req.params.sessionId);
        if (!sessionRow) return [null, null];
        return Promise.all([
          loadFullSession(req, sessionRow),
          // Additive: topic/unit mastery before vs after. A failure here must
          // not turn a saved result into a failed finish, so it degrades to
          // null and the client can retry via GET .../mastery-change.
          computeMasteryChange(req, sessionRow).catch((error) => {
            console.error('Mastery change deferred after saved practice', error);
            return null;
          }),
        ]);
      })(),
    ]);

    res.json({ ...mapPracticeResultRow(result), session, masteryChange });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/practice-sessions/:sessionId/cancel', async (req, res, next) => {
  try {
    const session = await fetchOwnedSession(req, req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }
    const { error } = await supabaseAdmin.from('practice_sessions').delete().eq('id', session.id);
    if (error) throw error;
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/practice-history', async (req, res, next) => {
  try {
    noStore(res);
    const pagination = parsePagination(req);
    if (!pagination) {
      res.status(400).json({ error: 'invalid_pagination' });
      return;
    }
    const { limit, offset } = pagination;

    // Embeds the owning session's topic_id/difficulty/mode via the FK join
    // (practice_results.session_id -> practice_sessions.id) so callers like
    // the History page can tell a real Course Challenge run apart from
    // everything else without a second round-trip.
    const { data, error, count } = await userClient(req)
      .from('practice_results')
      .select('*, practice_sessions(topic_id, difficulty, mode)', { count: 'exact' })
      .eq('user_id', req.user!.id)
      .order('completed_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;

    const rows = data as (PracticeResultRow & {
      practice_sessions: { topic_id: string; difficulty: Difficulty; mode: 'practice' | 'wrong_questions' | 'bookmarks' } | null;
    })[];

    res.json({
      items: rows.map((row) => ({
        ...mapPracticeResultRow(row),
        topicId: row.practice_sessions?.topic_id,
        difficulty: row.practice_sessions?.difficulty,
        mode: row.practice_sessions?.mode,
      })),
      total: count ?? 0,
    });
  } catch (err) {
    next(err);
  }
});

// GET /practice-sessions/:sessionId/time-breakdown — Auth: student (own session).
// Returns each question answered with time_spent_seconds for review/analytics.
studentRouter.get('/practice-sessions/:sessionId/time-breakdown', async (req, res, next) => {
  try {
    const client = userClient(req);

    // Verify session ownership
    const { data: session, error: sessionError } = await client
      .from('practice_sessions')
      .select('id, user_id, subject_id, topic_id, is_completed')
      .eq('id', req.params.sessionId)
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (sessionError) throw sessionError;
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }

    // Get all answers with time + question details
    const { data: answers, error: answersError } = await client
      .from('practice_session_answers')
      .select('question_id, time_spent_seconds, is_correct, questions(question_text)')
      .eq('session_id', req.params.sessionId)
      .order('created_at', { ascending: true });
    if (answersError) throw answersError;

    const items = (answers ?? []).map((row) => ({
      questionId: row.question_id,
      questionText: row.questions?.question_text,
      isCorrect: row.is_correct,
      timeSeconds: row.time_spent_seconds,
      timeFormatted: formatSeconds(row.time_spent_seconds),
    }));

    const totalTime = items.reduce((sum, q) => sum + q.timeSeconds, 0);
    const avgTime = items.length > 0 ? Math.round(totalTime / items.length) : 0;

    res.json({
      sessionId: session.id,
      isCompleted: session.is_completed,
      questionCount: items.length,
      totalTimeSeconds: totalTime,
      totalTimeFormatted: formatSeconds(totalTime),
      averageTimeSeconds: avgTime,
      averageTimeFormatted: formatSeconds(avgTime),
      questions: items,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Questions
// ============================================================================

// A single cheap insert, no read-modify-write — see migration
// 0028_question_view_events.sql for why this isn't a counter column on
// `questions`. The client already throttles to at most one call per
// question per ~3h (localStorage), so this endpoint doesn't need its own
// dedup on top of that — worst case a student's client clock is wrong and
// it logs an extra row, which only skews an approximate stat.
studentRouter.post('/questions/:questionId/view', async (req, res, next) => {
  try {
    const { error } = await userClient(req)
      .from('question_view_events')
      .insert({ question_id: req.params.questionId, user_id: req.user!.id });
    if (error) throw error;
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/questions', async (req, res, next) => {
  try {
    noStore(res); // see note above applyQuestionVisibility re: skipping the shared LRU
    // Bulk question-bank reads are the scraping vector this whole route is
    // designed to resist — throttle per-account on top of the answer
    // redaction below (defense in depth: even staff/already-answered reads
    // that legitimately reveal answers can't be looped unboundedly).
    try {
      await enforce(`questions_bulk:user:${req.user!.id}`, 120, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const { subjectId, topicId, difficulty, ids } = req.query;

    if (subjectId !== undefined && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (difficulty !== undefined && !(QUESTION_DIFFICULTIES as readonly string[]).includes(difficulty as string)) {
      res.status(400).json({ error: 'invalid_difficulty' });
      return;
    }

    const centerId = req.user!.centerId;

    // Answers/explanations are the actual valuable, protect-worthy part of
    // the question bank — a plain student browsing/searching only ever
    // gets them for questions they've genuinely already answered. Staff
    // roles (who author/manage content) always see them.
    const revealAnswers: boolean | Set<string> = isStaffRole(req.user!.role)
      ? true
      : await getAnsweredQuestionIds(userClient(req), req.user!.id);

    if (typeof ids === 'string' && ids.trim()) {
      const idList = ids
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, MAX_BULK_QUESTION_IDS);
      const items = await questionsByIdsOrdered(idList, centerId, revealAnswers, {
        id: req.user!.id,
        role: req.user!.role,
      });
      res.json({ items, total: items.length });
      return;
    }

    const pagination = parsePagination(req);
    if (!pagination) {
      res.status(400).json({ error: 'invalid_pagination' });
      return;
    }
    const { limit, offset } = pagination;

    // Retired rows stay readable by id (past sessions) but leave the bank.
    let query = supabaseAdmin.from('questions').select('*', { count: 'exact' }).eq('is_retired', false);
    query = applyQuestionVisibility(query, centerId, { id: req.user!.id, role: req.user!.role });
    if (subjectId !== undefined) query = query.eq('subject_id', subjectId);
    if (topicId !== undefined && topicId !== 'all') query = query.eq('topic_id', topicId as string);
    if (difficulty !== undefined) query = query.eq('difficulty', difficulty as 'easy' | 'medium' | 'hard');
    query = query.range(offset, offset + limit - 1);

    const { data, error, count } = await query;
    if (error) throw error;

    res.json({
      items: (data as unknown as QuestionRow[]).map((row) =>
        mapQuestionRow(row, revealAnswers === true || (revealAnswers instanceof Set && revealAnswers.has(row.id)))
      ),
      total: count ?? 0,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/questions/random?subjectId=&count=
 *
 * A genuine random sample straight from the DB (random_questions_by_subject
 * RPC, migration 0040) — used by mock exams instead of filtering the
 * capped/order-unstable client-side `allQuestions` cache, which could
 * silently return zero questions for a subject that didn't happen to be in
 * the first 1000 loaded rows. Student responses are redacted; grading is
 * authoritative in POST /mock-results. Registered
 * BEFORE /questions/:id so Express doesn't match "random" as the :id param.
 */
studentRouter.get('/questions/random', async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const { subjectId, count } = req.query;
    if (subjectId !== undefined && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    const parsedCount = Number(count);
    const safeCount = Number.isInteger(parsedCount) && parsedCount > 0 ? Math.min(parsedCount, 100) : 20;

    if (!isStaffRole(req.user!.role)) {
      if (subjectId === undefined) {
        res.status(400).json({ error: 'subject_required' });
        return;
      }
      const profile = await fetchProfile(req);
      if (!(profile.enrolled_subjects ?? []).includes(subjectId as SubjectId)) {
        res.status(403).json({ error: 'subject_not_enrolled' });
        return;
      }
    }

    const { data, error } = await supabaseAdmin.rpc('random_questions_by_subject', {
      p_subject_id: subjectId ?? undefined,
      p_count: safeCount,
    });
    if (error) throw error;

    // A mock is graded authoritatively by POST /mock-results. Sending the
    // answer key with the exam payload made that protection moot because a
    // student could inspect this response before submitting.
    const items = (data as unknown as QuestionRow[]).map((row) => mapQuestionRow(row, isStaffRole(req.user!.role), isStaffRole(req.user!.role)));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// Fetch an exact ordered set for bookmark/mistake/mock-review screens. This
// avoids relying on the intentionally capped shared question cache. Answers
// are revealed only for staff or questions present in the student's history.
studentRouter.post('/questions/by-ids', async (req, res, next) => {
  try {
    noStore(res);
    // Question ids are guessable (`chemistry_53534`, `history_md_3_12`), and
    // dense enough in places that a plain range walk lands on real rows most
    // of the time — so this route is an enumeration oracle unless it is both
    // throttled and capped. 60 calls per 5 minutes × 100 ids caps one account
    // at 6k id probes per 5 minutes, against real clients that issue one call
    // of <=15 ids per mock review and one per Profile open.
    try {
      await enforce(`questions_by_ids:user:${req.user!.id}`, 60, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length > MAX_BULK_QUESTION_IDS || !ids.every((id) => typeof id === 'string' && id.trim())) {
      res.status(400).json({ error: 'invalid_question_ids', max: MAX_BULK_QUESTION_IDS });
      return;
    }
    const uniqueIds = [...new Set(ids as string[])];
    const revealAnswers = isStaffRole(req.user!.role)
      ? true
      : await getAnsweredQuestionIds(userClient(req), req.user!.id);
    const items = await questionsByIdsOrdered(uniqueIds, req.user!.centerId, revealAnswers, {
      id: req.user!.id,
      role: req.user!.role,
    });
    res.json({ items: await limitToOwnedOrEnrolled(req, items) });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/questions/:id', async (req, res, next) => {
  try {
    noStore(res);
    try {
      await enforce(`questions_bulk:user:${req.user!.id}`, 120, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }
    let query = supabaseAdmin.from('questions').select('*').eq('id', req.params.id);
    query = applyQuestionVisibility(query, req.user!.centerId, { id: req.user!.id, role: req.user!.role });
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'question_not_found' });
      return;
    }
    const row = data as unknown as QuestionRow;
    let revealAnswer = isStaffRole(req.user!.role);
    if (!revealAnswer) {
      const answered = await getAnsweredQuestionIds(userClient(req), req.user!.id);
      revealAnswer = answered.has(row.id);
    }
    res.json(mapQuestionRow(row, revealAnswer, isStaffRole(req.user!.role)));
  } catch (err) {
    next(err);
  }
});

// (GET /subjects and GET /topics moved above studentRouter.use(requireAuth) —
// see the "Public catalog routes" block near the top of this file.)

// ============================================================================
// Mock exams
// ============================================================================

/**
 * Mock definitions this caller may see: standard papers plus their own
 * center's custom ones. A student's selected subjects are an access boundary,
 * not merely a client-side filter: cross-subject papers can contain questions
 * outside a student's chosen curriculum, so students never receive them.
 * Shared by GET /mock-exams and GET /mock-exams/progress.
 */
// The standard (non-center) mock catalogue is the same for every B2C caller
// and only changes when a paper is authored, yet the mock list, mock progress
// and the home dashboard each read it on every request. Memoised per instance
// for a short window, like the other catalogue reads above.
const loadStandardMockRows = memoizeCatalogAggregate(async (): Promise<MockExamDefinitionRow[]> => {
  const { data, error } = await supabaseAdmin.from('mock_exam_definitions').select('*').neq('type', 'b2b_custom');
  if (error) throw error;
  return data as MockExamDefinitionRow[];
});

async function fetchVisibleMockRows(req: Request, knownProfile?: Promise<ProfileRow> | ProfileRow): Promise<MockExamDefinitionRow[]> {
  const centerId = req.user!.centerId;
  if (!centerId) {
    const [rows, profile] = await Promise.all([loadStandardMockRows(), knownProfile ?? fetchProfile(req)]);
    const enrolledSubjects = new Set(profile.enrolled_subjects ?? []);
    return rows.filter(
      (row) => isStaffRole(req.user!.role) || (row.subject_id !== null && enrolledSubjects.has(row.subject_id))
    );
  }
  let query = supabaseAdmin.from('mock_exam_definitions').select('*');
  if (centerId) {
    // SECURITY: Validate UUID format before string interpolation (consistent with applyQuestionVisibility)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(centerId)) {
      throw new Error(`Invalid center_id format: ${centerId}`);
    }
    query = query.or(`type.neq.b2b_custom,center_id.eq.${centerId}`);
  } else {
    query = query.neq('type', 'b2b_custom');
  }
  // The definitions read does not depend on the profile, so the two run
  // together rather than one after the other.
  const [{ data, error }, profile] = await Promise.all([query, knownProfile ?? fetchProfile(req)]);
  if (error) throw error;
  const enrolledSubjects = new Set(profile.enrolled_subjects ?? []);
  return (data as MockExamDefinitionRow[]).filter(
    (row) => isStaffRole(req.user!.role) || (row.subject_id !== null && enrolledSubjects.has(row.subject_id))
  );
}

studentRouter.get('/mock-exams', async (req, res, next) => {
  try {
    noStore(res);
    const rows = await fetchVisibleMockRows(req);
    const creatorIds = [...new Set(rows.map((r) => r.created_by).filter((id): id is string => Boolean(id)))];
    const namesById = new Map<string, string>();
    if (creatorIds.length > 0) {
      const { data: creators, error: creatorsError } = await supabaseAdmin.from('profiles').select('id, name').in('id', creatorIds);
      if (creatorsError) throw creatorsError;
      for (const c of creators as { id: string; name: string }[]) namesById.set(c.id, c.name);
    }

    const items = rows
      .map((r) => mapMockExamDefinitionRow(r, r.created_by ? namesById.get(r.created_by) ?? null : null));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/mock-results', async (req, res, next) => {
  try {
    noStore(res);
    const pagination = parsePagination(req);
    if (!pagination) {
      res.status(400).json({ error: 'invalid_pagination' });
      return;
    }
    const { limit, offset } = pagination;

    const { data, error, count } = await userClient(req)
      .from('mock_exam_results')
      .select('*', { count: 'exact' })
      .eq('user_id', req.user!.id)
      .order('completed_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;

    res.json({
      items: (data as unknown as MockExamResultRow[]).map(mapMockExamResultRow),
      total: count ?? 0,
    });
  } catch (err) {
    next(err);
  }
});

function gradeForPercentage(percentage: number): MockGrade {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  return 'F';
}

/**
 * Start (or safely resume) a server-timed mock attempt. The browser may keep
 * answers locally for instant refresh recovery, but expiry and the immutable
 * question set live here so changing browser storage or the system clock
 * cannot extend an exam.
 */
studentRouter.post('/mock-exams/:mockId/attempts', async (req, res, next) => {
  try {
    // mock_exam_attempts is server-only; it is never exposed to the browser.
    const attemptDb = supabaseAdmin;
    const mockId = req.params.mockId;
    const homeworkAssignmentId = typeof req.body?.homeworkAssignmentId === 'string' ? req.body.homeworkAssignmentId : null;
    const { data: mock, error: mockError } = await supabaseAdmin
      .from('mock_exam_definitions')
      .select('id, subject_id, question_count, duration_minutes, center_id, fixed_question_ids')
      .eq('id', mockId)
      .maybeSingle();
    if (mockError) throw mockError;
    if (!mock) {
      res.status(404).json({ error: 'mock_not_found' });
      return;
    }
    if (mock.center_id && mock.center_id !== req.user!.centerId) {
      res.status(403).json({ error: 'mock_not_available' });
      return;
    }
    let hasHomeworkAccess = false;
    if (homeworkAssignmentId) {
      const { data: homework, error: homeworkError } = await userClient(req)
        .from('homework_assignments')
        .select('id')
        .eq('id', homeworkAssignmentId)
        .eq('kind', 'mock_exam')
        .eq('mock_exam_id', mockId)
        .maybeSingle();
      if (homeworkError) throw homeworkError;
      hasHomeworkAccess = Boolean(homework);
      if (!hasHomeworkAccess) {
        res.status(404).json({ error: 'homework_not_found' });
        return;
      }
    }
    if (!isStaffRole(req.user!.role) && !hasHomeworkAccess) {
      const profile = await fetchProfile(req);
      if (!mock.subject_id || !(profile.enrolled_subjects ?? []).includes(mock.subject_id as SubjectId)) {
        res.status(403).json({ error: 'subject_not_enrolled' });
        return;
      }
    }

    const now = new Date();
    let existingAttemptQuery = attemptDb
      .from('mock_exam_attempts')
      .select('id, question_ids, started_at, expires_at')
      .eq('user_id', req.user!.id)
      .eq('mock_id', mockId)
      .is('completed_at', null)
      .order('expires_at', { ascending: false })
      .limit(1);
    existingAttemptQuery = homeworkAssignmentId
      ? existingAttemptQuery.eq('homework_assignment_id', homeworkAssignmentId)
      : existingAttemptQuery.is('homework_assignment_id', null);
    const { data: existing, error: existingError } = await existingAttemptQuery.maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      if (new Date(existing.expires_at).getTime() <= now.getTime()) {
        // Do not silently create a new attempt on refresh: that would let a
        // student reset a finished timer just by reloading the page. The
        // attempt id is returned so the client can offer the explicit
        // DELETE .../attempts/:attemptId reset instead of pretending the
        // request failed.
        res.status(409).json({ error: 'mock_attempt_expired', attemptId: existing.id, expiresAt: existing.expires_at });
        return;
      }
      res.json({ attemptId: existing.id, questionIds: existing.question_ids, startedAt: existing.started_at, expiresAt: existing.expires_at, serverNow: now.toISOString() });
      return;
    }

    // Sequential unlock of the numbered maths series, enforced here so the
    // client-side lock is not decorative. A teacher-assigned homework mock is
    // exempt (the teacher chose it); resuming a live attempt above is too.
    if (!hasHomeworkAccess) {
      const blocker = await sequentialMockBlocker(req, { id: mock.id, center_id: mock.center_id, subject_id: mock.subject_id });
      if (blocker) {
        res.status(403).json({ error: 'mock_locked', unlocksAfterMockId: blocker });
        return;
      }
    }

    const fixedIds = Array.isArray(mock.fixed_question_ids) ? mock.fixed_question_ids.filter((id): id is string => typeof id === 'string') : [];
    let questionIds = fixedIds;
    if (questionIds.length === 0) {
      if (!mock.subject_id) {
        res.status(400).json({ error: 'cross_subject_mock_not_supported' });
        return;
      }
      const { data: rows, error } = await supabaseAdmin.rpc('random_questions_by_subject', {
        p_subject_id: mock.subject_id,
        p_count: Math.min(100, Math.max(1, mock.question_count)),
      });
      if (error) throw error;
      questionIds = (rows as unknown as QuestionRow[]).map((row) => row.id);
    }
    const visibleQuestions = await questionsByIdsOrdered(questionIds, req.user!.centerId, false, {
      id: req.user!.id,
      role: req.user!.role,
    });
    if (visibleQuestions.length !== questionIds.length) {
      res.status(400).json({ error: 'mock_questions_unavailable' });
      return;
    }

    let effectiveDurationMinutes = mock.duration_minutes;
    if (homeworkAssignmentId) {
      // The RLS-scoped lookup above established that this student may start
      // this assignment. Resolve only an override for one of *their* groups.
      const { data: assignmentGroups, error: assignmentGroupsError } = await supabaseAdmin
        .from('homework_assignment_groups')
        .select('group_id, duration_minutes_override')
        .eq('assignment_id', homeworkAssignmentId);
      if (assignmentGroupsError) throw assignmentGroupsError;
      const groupIds = (assignmentGroups ?? []).map((group) => group.group_id as string);
      if (groupIds.length > 0) {
        const { data: memberships, error: membershipsError } = await supabaseAdmin
          .from('group_students')
          .select('group_id')
          .eq('student_id', req.user!.id)
          .in('group_id', groupIds);
        if (membershipsError) throw membershipsError;
        const myGroups = new Set((memberships ?? []).map((membership) => membership.group_id as string));
        const override = (assignmentGroups ?? []).find((group) => myGroups.has(group.group_id as string))?.duration_minutes_override;
        if (override != null) effectiveDurationMinutes = override;
      }
    }
    const expiresAt = new Date(now.getTime() + Math.max(1, effectiveDurationMinutes) * 60_000);
    const { data: attempt, error: attemptError } = await attemptDb
      .from('mock_exam_attempts')
      .insert({ user_id: req.user!.id, mock_id: mockId, homework_assignment_id: homeworkAssignmentId, question_ids: questionIds, started_at: now.toISOString(), expires_at: expiresAt.toISOString() })
      .select('id, question_ids, started_at, expires_at')
      .single();
    if (attemptError) throw attemptError;
    res.status(201).json({ attemptId: attempt.id, questionIds: attempt.question_ids, startedAt: attempt.started_at, expiresAt: attempt.expires_at, serverNow: now.toISOString() });
  } catch (err) {
    next(err);
  }
});

/**
 * Close an open attempt so the student can start the paper again. Without
 * this an abandoned attempt keeps failing POST /attempts with
 * `mock_attempt_expired` forever and that mock is dead for that account.
 *
 * The attempt is closed (completed_at), never deleted: the writing drafts in
 * english_mock_attempt_responses stay, the consumed clock stays on record,
 * and a closed attempt can never be resumed. A *live* attempt is only closed
 * when the client explicitly forfeits it, so leaving a hard paper mid-exam is
 * a deliberate, recorded act rather than a silent timer reset. A graded
 * attempt (one that produced a result) is never touched — replaying it would
 * mean re-scoring a finished paper.
 */
studentRouter.delete('/mock-exams/:mockId/attempts/:attemptId', async (req, res, next) => {
  try {
    const attemptDb = supabaseAdmin;
    const { data: attempt, error: attemptError } = await attemptDb
      .from('mock_exam_attempts')
      .select('id, expires_at, completed_at, result_id')
      .eq('id', req.params.attemptId)
      .eq('mock_id', req.params.mockId)
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (attemptError) throw attemptError;
    if (!attempt) {
      res.status(404).json({ error: 'mock_attempt_not_found' });
      return;
    }
    if (attempt.completed_at) {
      res.status(409).json({ error: 'mock_attempt_completed', resultId: attempt.result_id ?? null });
      return;
    }
    const isExpired = Date.now() >= new Date(attempt.expires_at).getTime();
    if (!isExpired && req.body?.forfeit !== true) {
      res.status(409).json({ error: 'mock_attempt_in_progress', expiresAt: attempt.expires_at });
      return;
    }
    const { error: closeError } = await attemptDb
      .from('mock_exam_attempts')
      .update({ completed_at: new Date().toISOString() })
      .eq('id', attempt.id)
      .eq('user_id', req.user!.id)
      .is('completed_at', null);
    if (closeError) throw closeError;
    res.json({ status: isExpired ? 'reset' : 'forfeited', attemptId: attempt.id });
  } catch (err) {
    next(err);
  }
});

/**
 * Returns only the caller's own saved English writing responses for a live
 * attempt. Answer keys and rubric stay on the question boundary; this route
 * is strictly a draft-recovery channel, not a way to inspect another paper.
 */
studentRouter.get('/mock-exams/:mockId/attempts/:attemptId/english-responses', async (req, res, next) => {
  try {
    const attemptDb = supabaseAdmin;
    const { data: attempt, error: attemptError } = await attemptDb
      .from('mock_exam_attempts')
      .select('id, question_ids, expires_at, completed_at')
      .eq('id', req.params.attemptId)
      .eq('mock_id', req.params.mockId)
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (attemptError) throw attemptError;
    if (!attempt) {
      res.status(404).json({ error: 'mock_attempt_not_found' });
      return;
    }
    const { data, error } = await attemptDb
      .from('english_mock_attempt_responses')
      .select('question_id, response_text, status, updated_at')
      .eq('attempt_id', attempt.id)
      .eq('user_id', req.user!.id)
      .in('question_id', attempt.question_ids);
    if (error) throw error;
    res.set('Cache-Control', 'no-store');
    res.json({
      expiresAt: attempt.expires_at,
      completedAt: attempt.completed_at,
      items: ((data ?? []) as { question_id: string; response_text: string; status: 'draft' | 'finalized'; updated_at: string }[]).map((row) => ({
        questionId: row.question_id,
        responseText: row.response_text,
        status: row.status,
        updatedAt: row.updated_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

/** Save one English writing draft. The server verifies ownership, the fixed
 * attempt question set, English module and expiry; a browser cannot attach a
 * response to a foreign attempt/question or keep writing after time expires. */
studentRouter.put('/mock-exams/:mockId/attempts/:attemptId/english-responses/:questionId', async (req, res, next) => {
  try {
    await enforce(`english-mock-draft:${req.user!.id}`, 90, 60);
    const responseText = req.body?.responseText;
    if (typeof responseText !== 'string' || responseText.length > 20_000) {
      res.status(400).json({ error: 'invalid_response_text' });
      return;
    }
    const attemptDb = supabaseAdmin;
    const { data: attempt, error: attemptError } = await attemptDb
      .from('mock_exam_attempts')
      .select('id, question_ids, expires_at, completed_at')
      .eq('id', req.params.attemptId)
      .eq('mock_id', req.params.mockId)
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (attemptError) throw attemptError;
    if (!attempt) {
      res.status(404).json({ error: 'mock_attempt_not_found' });
      return;
    }
    if (attempt.completed_at || Date.now() >= new Date(attempt.expires_at).getTime()) {
      res.status(409).json({ error: 'mock_attempt_closed' });
      return;
    }
    if (!Array.isArray(attempt.question_ids) || !attempt.question_ids.includes(req.params.questionId)) {
      res.status(400).json({ error: 'question_not_in_attempt' });
      return;
    }
    const { data: question, error: questionError } = await supabaseAdmin
      .from('questions')
      .select('id, subject_id, authoring_context')
      .eq('id', req.params.questionId)
      .eq('subject_id', 'english')
      .maybeSingle();
    if (questionError) throw questionError;
    const module = (question?.authoring_context as { module?: unknown } | null)?.module;
    if (!question || module !== 'writing') {
      res.status(400).json({ error: 'not_english_writing_question' });
      return;
    }
    const now = new Date().toISOString();
    const { data: saved, error: saveError } = await attemptDb
      .from('english_mock_attempt_responses')
      .upsert({
        attempt_id: attempt.id,
        user_id: req.user!.id,
        question_id: question.id,
        response_text: responseText,
        status: 'draft',
        updated_at: now,
        finalized_at: null,
      }, { onConflict: 'attempt_id,question_id' })
      .select('question_id, response_text, status, updated_at')
      .single();
    if (saveError) throw saveError;
    res.json({ questionId: saved.question_id, responseText: saved.response_text, status: saved.status, updatedAt: saved.updated_at });
  } catch (err) {
    if (err instanceof RateLimitedError) {
      res.set('Retry-After', String(err.retryAfterSeconds));
      res.status(429).json({ error: 'rate_limited', retryAfter: err.retryAfterSeconds });
      return;
    }
    next(err);
  }
});

studentRouter.post('/mock-results', async (req, res, next) => {
  try {
    const body = req.body ?? {};
    const { resultId, mockId, mockTitle, subjectId, type, timeSpentSeconds, userAnswers, questionIds, homeworkAssignmentId, attemptId } = body;

    if (typeof resultId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resultId)) {
      res.status(400).json({ error: 'invalid_result_id' });
      return;
    }

    if (typeof mockId !== 'string' || !mockId.trim()) {
      res.status(400).json({ error: 'invalid_mock_id' });
      return;
    }
    if (typeof mockTitle !== 'string' || !mockTitle.trim()) {
      res.status(400).json({ error: 'invalid_mock_title' });
      return;
    }
    if (subjectId !== 'all' && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    if (!(MOCK_TYPES as readonly string[]).includes(type)) {
      res.status(400).json({ error: 'invalid_type' });
      return;
    }
    if (typeof timeSpentSeconds !== 'number' || !Number.isFinite(timeSpentSeconds) || timeSpentSeconds < 0) {
      res.status(400).json({ error: 'invalid_time_spent_seconds' });
      return;
    }
    if (!Array.isArray(questionIds) || questionIds.length === 0 || !questionIds.every((id) => typeof id === 'string')) {
      res.status(400).json({ error: 'invalid_question_ids' });
      return;
    }
    if (typeof userAnswers !== 'object' || userAnswers === null) {
      res.status(400).json({ error: 'invalid_user_answers' });
      return;
    }

    // A submission may have committed even if the response was lost. The
    // client retries with the same UUID; return that saved row before grading
    // or profile/XP side effects so a retry cannot create a duplicate result.
    const client = userClient(req);
    const { data: existing, error: existingError } = await client
      .from('mock_exam_results')
      .select('*')
      .eq('id', resultId)
      .eq('user_id', req.user!.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      res.json(mapMockExamResultRow(existing as unknown as MockExamResultRow));
      return;
    }

    let serverAttempt: { id: string; question_ids: string[]; started_at: string; expires_at: string; homework_assignment_id: string | null } | null = null;
    if (typeof attemptId === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(attemptId)) {
      const attemptDb = supabaseAdmin;
      const { data: attempt, error: attemptError } = await attemptDb
        .from('mock_exam_attempts')
        .select('id, question_ids, started_at, expires_at, homework_assignment_id')
        .eq('id', attemptId)
        .eq('user_id', req.user!.id)
        .eq('mock_id', mockId)
        .is('completed_at', null)
        .maybeSingle();
      if (attemptError) throw attemptError;
      if (!attempt || attempt.homework_assignment_id !== (typeof homeworkAssignmentId === 'string' && homeworkAssignmentId ? homeworkAssignmentId : null) || !Array.isArray(attempt.question_ids) || attempt.question_ids.length !== questionIds.length || attempt.question_ids.some((id: string, index: number) => id !== questionIds[index])) {
        res.status(400).json({ error: 'invalid_mock_attempt' });
        return;
      }
      // A small transport grace period lets the automatic zero-second submit
      // reach the server, but a student cannot resume an old attempt later.
      if (Date.now() > new Date(attempt.expires_at).getTime() + 10_000) {
        res.status(409).json({ error: 'mock_attempt_expired' });
        return;
      }
      serverAttempt = attempt;
    } else if (!isStaffRole(req.user!.role)) {
      res.status(400).json({ error: 'mock_attempt_required' });
      return;
    }

    // Score/grade/topicBreakdown are recomputed server-side from the real
    // question bank, never trusted from the client — a client that submits
    // its own score/percentage/grade/correctAnswers could otherwise inflate
    // XP and leaderboard rank arbitrarily. userAnswers/questionIds are the
    // only client input that actually matters; everything derived from them
    // is computed here from `questions.correct_option_id`.
    let questionQuery = supabaseAdmin
      .from('questions')
      .select('id, topic_id, correct_option_id, authoring_context, points, is_open_question, open_answer_type, sub_parts')
      .in('id', questionIds);
    questionQuery = applyQuestionVisibility(questionQuery, req.user!.centerId);
    const { data: questionRows, error: questionsError } = await questionQuery;
    if (questionsError) throw questionsError;

    const correctById = new Map((questionRows as (GradableQuestionRow & { id: string; topic_id: string; authoring_context: { module?: string } | null; points: number | string | null })[]).map((q) => [q.id, q]));
    if (correctById.size !== questionIds.length) {
      // A submitted question id doesn't exist / isn't visible to this user
      // (e.g. a foreign center's custom question) — reject rather than
      // silently scoring against a partial set.
      res.status(400).json({ error: 'invalid_question_ids' });
      return;
    }

    const topicBreakdown: Record<string, { correct: number; total: number }> = {};
    let correctAnswers = 0;
    let answeredCount = 0;
    let automaticallyScoredQuestions = 0;
    let pointsWeightedQuestions = 0;
    let pointsEarned = 0;
    let pointsMax = 0;
    for (const qid of questionIds as string[]) {
      const q = correctById.get(qid)!;
      // Author-authored writing is persisted/finalized separately. Excluding
      // it from this objective score is essential: zeroing it or guessing a
      // model score would falsely present an official complete CEFR grade.
      if (q.authoring_context?.module === 'writing') continue;
      automaticallyScoredQuestions += 1;
      const submitted = (userAnswers as Record<string, unknown>)[qid];
      // Open answers are matched against the row's own authoring_context /
      // sub_parts answer key here, exactly like practice does — the client
      // sends only the text it typed and never a correctness claim.
      const credit = gradeSubmittedAnswer(q, submitted);
      if (credit.answered) answeredCount += 1;
      const isCorrect = credit.ratio === 1;
      if (isCorrect) correctAnswers += 1;

      // Points come from the same service-role question read as the answer
      // key, never from the client. A paper mixing weighted and unweighted
      // questions reports only the weighted part, so a partial weighting can
      // never inflate the denominator with questions worth nothing.
      const questionPoints = q.points === null || q.points === undefined ? null : Number(q.points);
      if (questionPoints !== null && Number.isFinite(questionPoints) && questionPoints > 0) {
        pointsWeightedQuestions += 1;
        pointsMax += questionPoints;
        pointsEarned += questionPoints * credit.ratio;
      }

      const bucket = topicBreakdown[q.topic_id] ?? { correct: 0, total: 0 };
      bucket.total += 1;
      if (isCorrect) bucket.correct += 1;
      topicBreakdown[q.topic_id] = bucket;
    }

    const totalQuestions = automaticallyScoredQuestions;
    const wrongAnswers = answeredCount - correctAnswers;
    const unanswered = totalQuestions - answeredCount;
    const percentage = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;
    const score = percentage; // out of 100, matches the client's original convention
    const maxScore = 100;
    const grade = gradeForPercentage(percentage);
    const roundPoints = (value: number) => Math.round(value * 100) / 100;

    // SECURITY: Validate mock exists and is accessible to this user's center
    // (B2C: center_id = null, B2B: center_id matches)
    const { data: mockDef, error: mockDefError } = await client
      .from('mock_exam_definitions')
      .select('id, title, subject_id, type, center_id, assigned_group_id, duration_minutes')
      .eq('id', mockId)
      .maybeSingle();
    if (mockDefError) throw mockDefError;
    if (!mockDef) {
      res.status(404).json({ error: 'mock_not_found' });
      return;
    }
    const clientBoundedMockTimeSeconds = Math.min(
      Math.round(timeSpentSeconds),
      Math.max(0, mockDef.duration_minutes * 60),
      Math.min(14400, totalQuestions * 300),
    );
    const boundedMockTimeSeconds = serverAttempt
      ? Math.max(0, Math.min(
          Math.round((Math.min(Date.now(), new Date(serverAttempt.expires_at).getTime()) - new Date(serverAttempt.started_at).getTime()) / 1000),
          Math.max(0, Math.round((new Date(serverAttempt.expires_at).getTime() - new Date(serverAttempt.started_at).getTime()) / 1000)),
        ))
      : clientBoundedMockTimeSeconds;

    // Same access-check-as-lookup pattern as the practice-session homework
    // path: an RLS-scoped select succeeding proves both the homework exists
    // and this caller's group was actually assigned it.
    let homeworkAssignmentIdToStore: string | null = null;
    if (typeof homeworkAssignmentId === 'string' && homeworkAssignmentId) {
      const { data: homework, error: homeworkError } = await client
        .from('homework_assignments')
        .select('id')
        .eq('id', homeworkAssignmentId)
        .eq('kind', 'mock_exam')
        .eq('mock_exam_id', mockId)
        .maybeSingle();
      if (homeworkError) throw homeworkError;
      if (!homework) {
        res.status(404).json({ error: 'homework_not_found' });
        return;
      }
      homeworkAssignmentIdToStore = homework.id;
    }

    const { data: committed, error: commitError } = await supabaseAdmin.rpc('complete_mock_result', {
      p_user_id: req.user!.id,
      p_result: {
        id: resultId, mock_id: mockDef.id, mock_title: mockDef.title,
        subject_id: mockDef.subject_id, type: mockDef.type,
        score, max_score: maxScore, grade, percentage, correct_answers: correctAnswers,
        wrong_answers: wrongAnswers, unanswered, time_spent_seconds: boundedMockTimeSeconds,
        points_earned: pointsWeightedQuestions > 0 ? roundPoints(pointsEarned) : null,
        points_max: pointsWeightedQuestions > 0 ? roundPoints(pointsMax) : null,
        topic_breakdown: topicBreakdown, user_answers: userAnswers, question_ids: questionIds,
        homework_assignment_id: homeworkAssignmentIdToStore, attempt_id: serverAttempt?.id ?? null,
      },
    });
    if (commitError) {
      if (commitError.message?.includes('mock_attempt_expired')) { res.status(409).json({ error: 'mock_attempt_expired' }); return; }
      throw commitError;
    }
    const commitReply = committed as unknown as { result: unknown; profile: ProfileRow | null };
    const inserted = commitReply.result;
    if (commitReply.profile) {
      try { await syncAchievementProgress(req, commitReply.profile); }
      catch (error) { console.error('Achievement refresh deferred after saved mock', error); }
    }

    res.status(201).json(mapMockExamResultRow(inserted as unknown as MockExamResultRow));
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Achievements
// ============================================================================

const SCIENCE_SUBJECTS: SubjectId[] = ['physics', 'chemistry', 'biology'];

/**
 * Real progress sync against the full ACHIEVEMENTS.md-derived catalog (see
 * 0019_expand_achievements_schema.sql / 0020_reseed_achievement_definitions.sql).
 * Every category here is computed from real rows for THIS user — no
 * estimates, no fabricated values. Runs after every practice/mock finish
 * (see the two call sites below), so it's always current "on time" and
 * identical for every student regardless of B2C/B2B — it only ever reads
 * `req.user!.id`-scoped data through the RLS-bound `userClient(req)`.
 */
async function syncAchievementProgress(req: Request, profile: ProfileRow): Promise<void> {
  const uid = req.user!.id;
  const client = userClient(req);

  const [
    { data: defs, error: defsError },
    { data: existing, error: existingError },
    { data: practiceRows, error: practiceError },
    { data: mockRows, error: mockError },
    difficultyRows,
    { count: bookmarksCount, error: bookmarksError },
    { count: sessionsCompleted, error: sessionsError },
  ] = await Promise.all([
    supabaseAdmin.from('achievement_definitions').select('*'),
    client.from('user_achievements').select('*').eq('user_id', uid),
    client.from('practice_results').select('subject_id, correct_answers').eq('user_id', uid),
    client.from('mock_exam_results').select('subject_id, correct_answers, percentage, type').eq('user_id', uid),
    // Counted in Postgres (student_answer_difficulty_stats, RLS-scoped like
    // the embedded select it replaces): one row per difficulty instead of
    // paging every answer the student ever gave.
    client.rpc('student_answer_difficulty_stats', { p_user_id: uid }),
    client.from('bookmarks').select('id', { count: 'exact', head: true }).eq('user_id', uid),
    client.from('practice_sessions').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('is_completed', true),
  ]);
  if (defsError) throw defsError;
  if (existingError) throw existingError;
  if (practiceError) throw practiceError;
  if (mockError) throw mockError;
  if (bookmarksError) throw bookmarksError;
  if (sessionsError) throw sessionsError;

  const existingById = new Map((existing as UserAchievementRow[]).map((r) => [r.achievement_id, r]));
  const practiceResults = (practiceRows ?? []) as { subject_id: SubjectId; correct_answers: number }[];
  const mockResults = (mockRows ?? []) as {
    subject_id: SubjectId | null;
    correct_answers: number;
    percentage: number;
    type: 'mini' | 'full' | 'b2b_custom';
  }[];
  if (difficultyRows.error) throw difficultyRows.error;
  const difficultyCounts = (difficultyRows.data ?? []) as {
    difficulty: 'easy' | 'medium' | 'hard' | null;
    total: number | string;
    correct: number | string;
  }[];

  const correctTotal =
    practiceResults.reduce((sum, r) => sum + r.correct_answers, 0) +
    mockResults.reduce((sum, r) => sum + r.correct_answers, 0);

  const subjectsPracticed = new Set<SubjectId>();
  const correctBySubject = new Map<SubjectId, number>();
  for (const r of practiceResults) {
    subjectsPracticed.add(r.subject_id);
    correctBySubject.set(r.subject_id, (correctBySubject.get(r.subject_id) ?? 0) + r.correct_answers);
  }
  for (const r of mockResults) {
    if (!r.subject_id) continue; // cross-subject ("all") mocks don't count toward a single subject's mastery
    subjectsPracticed.add(r.subject_id);
    correctBySubject.set(r.subject_id, (correctBySubject.get(r.subject_id) ?? 0) + r.correct_answers);
  }
  const scienceCorrect = SCIENCE_SUBJECTS.reduce((sum, s) => sum + (correctBySubject.get(s) ?? 0), 0);

  const difficultyStats: Record<'easy' | 'medium' | 'hard', { correct: number; total: number }> = {
    easy: { correct: 0, total: 0 },
    medium: { correct: 0, total: 0 },
    hard: { correct: 0, total: 0 },
  };
  for (const row of difficultyCounts) {
    const d = row.difficulty;
    if (!d || !difficultyStats[d]) continue;
    difficultyStats[d].total += Number(row.total);
    difficultyStats[d].correct += Number(row.correct);
  }

  const daysRegistered = Math.floor((Date.now() - new Date(profile.created_at).getTime()) / 86_400_000);

  const mockCountAtThreshold = (thresholdPercent: number, mockType: string | null): number =>
    mockResults.filter((m) => Number(m.percentage) >= thresholdPercent && (!mockType || m.type === mockType)).length;

  const now = new Date().toISOString();
  const rows = (defs as AchievementDefinitionRow[]).map((def) => {
    let value = 0;
    // Only difficulty_mastery needs a second gate beyond value >= target_value
    // (it also requires a minimum accuracy AT that difficulty) — every other
    // category's unlock condition is exactly value >= target_value.
    let unlockedOverride: boolean | null = null;

    switch (def.category) {
      case 'streak':
        value = profile.streak_days;
        break;
      case 'xp':
        value = profile.xp;
        break;
      case 'accuracy':
        value = Math.round(Number(profile.overall_accuracy));
        break;
      case 'correct_total':
        value = correctTotal;
        break;
      case 'mock_threshold':
        value = mockCountAtThreshold(def.threshold_percent ?? 0, def.mock_type);
        break;
      case 'subject_correct':
        value = def.subject_group === 'science' ? scienceCorrect : correctBySubject.get(def.subject_id as SubjectId) ?? 0;
        break;
      case 'difficulty_mastery': {
        const stats = def.difficulty ? difficultyStats[def.difficulty] : { correct: 0, total: 0 };
        const accuracy = stats.total > 0 ? (stats.correct / stats.total) * 100 : 0;
        value = stats.correct;
        unlockedOverride = value >= def.target_value && accuracy >= (def.threshold_percent ?? 0);
        break;
      }
      case 'difficulty_pyramid':
        value = Math.min(difficultyStats.easy.correct, difficultyStats.medium.correct, difficultyStats.hard.correct);
        break;
      case 'time_spent':
        value = profile.total_time_spent_seconds;
        break;
      case 'sessions_completed':
        value = sessionsCompleted ?? 0;
        break;
      case 'subjects_practiced':
        value = subjectsPracticed.size;
        break;
      case 'bookmarks':
        value = bookmarksCount ?? 0;
        break;
      case 'days_registered':
        value = daysRegistered;
        break;
      case 'today_volume':
        // The stored count is only today's while last_active_date is today
        // (Tashkent); otherwise it is yesterday's and must not count.
        value = profile.last_active_date >= utcDay(new Date()) ? profile.today_questions_solved : 0;
        break;
      default:
        // Legacy categories from the old placeholder catalog ('practice', 'mock')
        // are no longer seeded — nothing maps to them.
        value = 0;
    }

    const unlocked = unlockedOverride ?? value >= def.target_value;
    const previous = existingById.get(def.id);
    const wasUnlocked = previous?.is_unlocked ?? false;
    return {
      user_id: uid,
      achievement_id: def.id,
      current_value: value,
      is_unlocked: unlocked,
      // Preserve the original unlock timestamp on repeat syncs — only a
      // fresh unlock (wasn't unlocked before) gets stamped "now".
      unlocked_at: unlocked ? (wasUnlocked ? previous!.unlocked_at : now) : null,
    };
  });
  if (rows.length === 0) return;
  // Service role: user_achievements is read-only for clients (a student
  // could otherwise award themselves). Every row here carries user_id: uid
  // from the verified token, so the server is the only writer.
  const { error: upsertError } = await supabaseAdmin.from('user_achievements').upsert(rows, { onConflict: 'user_id,achievement_id' });
  if (upsertError) throw upsertError;
}

studentRouter.get('/achievements', async (req, res, next) => {
  try {
    noStore(res);
    const [{ data: defs, error: defsError }, { data: progress, error: progressError }] = await Promise.all([
      supabaseAdmin.from('achievement_definitions').select('*'),
      userClient(req).from('user_achievements').select('*').eq('user_id', req.user!.id),
    ]);
    if (defsError) throw defsError;
    if (progressError) throw progressError;

    const progressById = new Map((progress as UserAchievementRow[]).map((r) => [r.achievement_id, r]));
    const items = (defs as AchievementDefinitionRow[]).map((def) => mapAchievement(def, progressById.get(def.id) ?? null));
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Question reports — a student flags a broken/wrong question; superadmin is
// notified immediately both in-app (notifications table, same one the bell
// icon already reads) and via Telegram DM (reusing the bot's existing
// long-polling connection — no separate delivery channel to build).
// ============================================================================

studentRouter.post('/question-reports', async (req, res, next) => {
  try {
    const body = req.body as { questionId?: unknown; comment?: unknown };
    if (typeof body.questionId !== 'string' || typeof body.comment !== 'string' || !body.comment.trim()) {
      res.status(400).json({ error: 'invalid_report' });
      return;
    }
    const questionId = body.questionId;
    const comment = body.comment.trim().slice(0, 2000);

    const { data: inserted, error: insertError } = await userClient(req)
      .from('question_reports')
      .insert({ question_id: questionId, user_id: req.user!.id, comment })
      .select('id, created_at')
      .single();
    if (insertError) throw insertError;

    const [{ data: questionRow }, { data: reporterProfile }, { data: superadmins }] = await Promise.all([
      supabaseAdmin.from('questions').select('question_text').eq('id', questionId).maybeSingle(),
      supabaseAdmin.from('profiles').select('name, telegram_username').eq('id', req.user!.id).maybeSingle(),
      supabaseAdmin.from('profiles').select('id, telegram_id').eq('role', 'superadmin'),
    ]);

    const reporterLabel = reporterProfile?.telegram_username
      ? `@${reporterProfile.telegram_username}`
      : reporterProfile?.name ?? "Noma'lum foydalanuvchi";
    const questionPreview = questionRow?.question_text ? String(questionRow.question_text).slice(0, 200) : questionId;
    const telegramMessage =
      `🚩 Savol haqida xabar\n\n` +
      `Kimdan: ${reporterLabel}\n` +
      `Savol: ${questionPreview}\n\n` +
      `Izoh: ${comment}`;

    const superadminList = (superadmins ?? []) as { id: string; telegram_id: number | null }[];
    await Promise.all(
      superadminList.map(async (admin) => {
        const { error: notifError } = await supabaseAdmin.from('notifications').insert({
          user_id: admin.id,
          title: 'Savol haqida xabar',
          message: `${reporterLabel}: ${comment}`.slice(0, 500),
          type: 'report',
          link_to: 'dashboard',
        });
        if (notifError) console.error('Failed to insert report notification', notifError);
        if (admin.telegram_id) {
          await notifyTelegram(admin.telegram_id, telegramMessage);
        }
      })
    );

    res.status(201).json({ id: inserted.id, createdAt: inserted.created_at });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Notifications
// ============================================================================

studentRouter.get('/notifications', async (req, res, next) => {
  try {
    noStore(res);
    const pagination = parsePagination(req);
    if (!pagination) {
      res.status(400).json({ error: 'invalid_pagination' });
      return;
    }
    const { limit, offset } = pagination;

    const client = userClient(req);
    const [{ data, error, count }, { count: unreadCount, error: unreadError }] = await Promise.all([
      client
        .from('notifications')
        .select('*', { count: 'exact' })
        .eq('user_id', req.user!.id)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1),
      client.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', req.user!.id).eq('is_read', false),
    ]);
    if (error) throw error;
    if (unreadError) throw unreadError;

    res.json({
      items: (data as NotificationRow[]).map(mapNotificationRow),
      total: count ?? 0,
      unreadCount: unreadCount ?? 0,
    });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/notifications/:id/read', async (req, res, next) => {
  try {
    const { data, error } = await userClient(req)
      .from('notifications')
      .update({ is_read: true })
      .eq('id', req.params.id)
      .eq('user_id', req.user!.id)
      .select('id, is_read')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'notification_not_found' });
      return;
    }
    res.json({ id: data.id, isRead: true });
  } catch (err) {
    next(err);
  }
});

studentRouter.post('/notifications/read-all', async (req, res, next) => {
  try {
    const { error } = await userClient(req)
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', req.user!.id)
      .eq('is_read', false);
    if (error) throw error;
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Leaderboard
// ============================================================================

const LEADERBOARD_PERIODS = ['global', 'daily', 'weekly', 'monthly'] as const;
type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

function periodSince(period: LeaderboardPeriod): string | null {
  if (period === 'global') return null;
  const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * GET /api/leaderboard?scope=global|center&period=global|daily|weekly|monthly&limit=50&offset=0&search=
 *
 * Real data only — the old `src/data/leaderboardData.ts` had fabricated
 * names/avatars/badges and fake "Weekly XP"/"Monthly XP" numbers with no
 * backing data. `period=global` still reads `profiles.xp` (the authoritative
 * running total, cheap DB-side sort). `period=daily|weekly|monthly` instead
 * aggregates `xp_events` (see 0007_xp_events.sql) within that time window —
 * real time-boxed XP, not a fabricated delta. `badge` is derived from the
 * student's own real `target_subject` (e.g. "Mathematics Track"), never an
 * invented per-user title.
 *
 * `scope=center` is only meaningful for B2B students/teachers (center_id set
 * on their profile) — falls back to `global` silently if the caller has no
 * center, so the frontend doesn't need to branch on role to decide which
 * scope to request.
 *
 * Uses supabaseAdmin: reading every student's name/avatar/xp/streak for a
 * leaderboard is a deliberate cross-user read no different in kind from a
 * public class ranking board — RLS's per-student self-only read on `profiles`
 * would otherwise make this impossible. Only gamification-facing columns are
 * selected (never phone_number/telegram_id/telegram_username).
 *
 * Time-windowed rankings aggregate `xp_events` in JS rather than a DB-side
 * GROUP BY (no RPC function for it yet) — fine at current scale, but the
 * first place to add a real `sum(amount) group by user_id` RPC if this ever
 * shows up in query-time monitoring.
 */
studentRouter.get('/leaderboard', async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const scope = req.query.scope === 'center' ? 'center' : 'global';
    const period: LeaderboardPeriod = (LEADERBOARD_PERIODS as readonly string[]).includes(req.query.period as string)
      ? (req.query.period as LeaderboardPeriod)
      : 'global';
    const parsedLimit = Number(req.query.limit);
    const limit = Number.isInteger(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 50;
    const offset = Math.max(0, Number.isInteger(Number(req.query.offset)) ? Number(req.query.offset) : 0);
    // `%` and `_` are SQL LIKE wildcards. Treat search as literal user input
    // so typing either character cannot unexpectedly match the entire board.
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 80).replace(/[%_]/g, '') : '';

    const { data: me, error: meError } = await supabaseAdmin
      .from('profiles')
      .select('id, xp, center_id')
      .eq('id', req.user!.id)
      .single();
    if (meError) throw meError;

    const effectiveScope = scope === 'center' && me.center_id ? 'center' : 'global';

    if (period === 'global') {
      let query = supabaseAdmin
        .from('profiles')
        .select('id, name, avatar, avatar_emoji, xp, streak_days, target_subject')
        .eq('role', 'student')
        .order('xp', { ascending: false })
        .order('total_questions_solved', { ascending: false })
        .range(offset, offset + limit - 1);
      if (effectiveScope === 'center') query = query.eq('center_id', me.center_id!);
      if (search) query = query.ilike('name', `%${search}%`);

      let rankCountQuery = supabaseAdmin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'student')
        .gt('xp', me.xp);
      if (effectiveScope === 'center') rankCountQuery = rankCountQuery.eq('center_id', me.center_id!);
      // Independent reads: the page and the caller's rank run together.
      const [{ data: top, error: topError }, { count: aheadCount, error: rankError }] = await Promise.all([query, rankCountQuery]);
      if (topError) throw topError;
      if (rankError) throw rankError;
      const myRank = (aheadCount ?? 0) + 1;

      const rows = top as { id: string; name: string; avatar: string | null; avatar_emoji: string | null; xp: number; streak_days: number; target_subject: SubjectId }[];
      // Additive: 7-day rank movement (see xpRankStanding). Never fails the board.
      let standing: Map<string, { rank: number; rankChange: number | null }> | null = null;
      try { standing = await xpRankStanding(effectiveScope === 'center' ? me.center_id : null, [...new Set([...rows.map((row) => row.id), req.user!.id])]); }
      catch (error) { console.error('Leaderboard rank change unavailable', error); }
      const items = rows.map((row, index) => ({
        id: row.id,
        name: row.name,
        avatar: row.avatar,
        avatarEmoji: row.avatar_emoji,
        xp: row.xp,
        streak: row.streak_days,
        // Search results are ranked by XP among the matches. The client hides
        // this ordinal while searching rather than presenting it as the
        // student's global rank.
        rank: offset + index + 1,
        badge: `${SUBJECTS_DATA[row.target_subject]?.name ?? row.target_subject} yo‘nalishi`,
        subject: row.target_subject,
        isCurrentUser: row.id === req.user!.id,
        rankChange: standing?.get(row.id)?.rankChange ?? null,
      }));

      res.json({ items, scope: effectiveScope, period, myRank, myXp: me.xp, myRankChange: standing?.get(req.user!.id)?.rankChange ?? null });
      return;
    }

    // Time-windowed (daily/weekly/monthly): ranked inside Postgres
    // (xp_period_leaderboard, migration 20260926120000_b2c_scale_50k.sql) with
    // the same rules this route used to apply in JS after paging every
    // xp_event of the window: rank by XP earned since `since`, ties in order of
    // each student's first event id, search filtered after ranking, then
    // offset/limit. The caller's own row comes back flagged in_page = false.
    const since = periodSince(period)!;
    const { data: boardRows, error: boardError } = await supabaseAdmin.rpc('xp_period_leaderboard', {
      p_since: since,
      p_center_id: effectiveScope === 'center' ? me.center_id : null,
      p_search: search || null,
      p_limit: limit,
      p_offset: offset,
      p_user_id: me.id,
    });
    if (boardError) throw boardError;
    const board = (boardRows ?? []) as {
      user_id: string;
      period_xp: number | string;
      rank: number | string;
      in_page: boolean;
      name: string;
      avatar: string | null;
      avatar_emoji: string | null;
      streak_days: number;
      target_subject: SubjectId;
    }[];

    const mine = board.find((row) => !row.in_page);
    const myPeriodXp = mine ? Number(mine.period_xp) : 0;
    const myRank = mine ? Number(mine.rank) : null; // null = no XP earned in this window, not ranked

    const items = board
      .filter((row) => row.in_page)
      .map((row) => ({
        id: row.user_id,
        name: row.name,
        avatar: row.avatar,
        avatarEmoji: row.avatar_emoji,
        xp: Number(row.period_xp),
        streak: row.streak_days,
        rank: Number(row.rank),
        badge: `${SUBJECTS_DATA[row.target_subject]?.name ?? row.target_subject} yo‘nalishi`,
        subject: row.target_subject,
        isCurrentUser: row.user_id === req.user!.id,
      }));

    res.json({ items, scope: effectiveScope, period, myRank, myXp: myPeriodXp });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Per-topic personal stats (strengths/weaknesses)
// ============================================================================

/**
 * GET /api/topics/stats?subjectId=
 *
 * Real per-user accuracy per topic, derived from practice_session_answers
 * (every answer ever given, across every practice session — not just the
 * current one). This is what "strengths/weaknesses" should mean: how this
 * specific student has actually performed on each topic, not a static
 * difficulty label. No `subjectId` returns stats for every topic the user
 * has attempted at least one question in.
 *
 * The aggregation itself lives in fetchTopicMastery(), shared with the mastery
 * colouring in GET /api/curriculum so the two views of "how is this student
 * doing on this topic" cannot drift apart.
 */
studentRouter.get('/topics/stats', requireAuth, async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const { subjectId } = req.query;
    if (subjectId !== undefined && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }

    const byTopic = await fetchTopicMastery(req, subjectId as SubjectId | undefined);
    const items = Array.from(byTopic.entries()).map(([topicId, { attempted, correct, accuracy, timeSpentSeconds }]) => ({
      topicId,
      attempted,
      correct,
      accuracy,
      timeSpentSeconds,
    }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/curriculum/topics/:topicId
 *
 * The lesson body for one topic, plus this student's own mastery on it.
 *
 * requireAuth (unlike GET /api/curriculum, which is public) because the
 * explanation is authored teaching content: the syllabus tree is a public
 * shop window, the lesson itself is what an account buys. The row is read on
 * the caller's own client so topics_select_all is still the policy that
 * decides visibility; nothing here is an answer key.
 */
studentRouter.get('/curriculum/topics/:topicId', requireAuth, async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const { topicId } = req.params;
    if (LEGACY_STUB_TOPIC_IDS.has(topicId)) {
      res.status(404).json({ error: 'topic_not_found' });
      return;
    }

    const { data, error } = await userClient(req).from('topics').select('*').eq('id', topicId).maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'topic_not_found' });
      return;
    }

    const row = data as unknown as TopicRow;
    const [questionCounts, mastery] = await Promise.all([
      loadQuestionCountsByTopic(),
      fetchTopicMastery(req, row.subject_id),
    ]);
    const own = mastery.get(row.id);

    res.json({
      id: row.id,
      subjectId: row.subject_id,
      unitId: row.unit_id ?? null,
      name: row.name,
      description: row.description,
      iconName: row.icon_name,
      sortOrder: row.sort_order ?? 0,
      explanation: row.explanation ?? '',
      explanationUpdatedAt: row.explanation_updated_at ?? null,
      questionCount: questionCounts.get(row.id) ?? 0,
      mastery: {
        attempted: own?.attempted ?? 0,
        correct: own?.correct ?? 0,
        accuracy: own?.accuracy ?? 0,
        timeSpentSeconds: own?.timeSpentSeconds ?? 0,
        level: masteryLevel(own),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/topics/:topicId/unsolved-sample?limit=5
 *
 * A handful of questions from this topic the student hasn't answered yet —
 * powers the Dashboard's "practice this weak topic" suggestions without
 * dumping the whole question bank on them. Falls back to their most-recently
 * missed questions in the topic once everything's been attempted at least
 * once, so the card never just goes empty.
 */
studentRouter.get('/topics/:topicId/unsolved-sample', requireAuth, async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const { topicId } = req.params;
    const limit = Math.min(10, Math.max(1, Number(req.query.limit) || 5));

    const centerId = req.user!.centerId;
    const bankRows = await fetchAllRows<QuestionRow>((from, to) => {
      let bankQuery = supabaseAdmin.from('questions').select('*').eq('topic_id', topicId).eq('is_retired', false);
      bankQuery = applyQuestionVisibility(bankQuery, centerId);
      return bankQuery.range(from, to);
    });
    const topicQuestions: Question[] = bankRows.map((row) => mapQuestionRow(row, false));

    const { data: answeredRows, error: answeredError } = await userClient(req)
      .from('practice_session_answers')
      .select('question_id, is_correct, answered_at, practice_sessions!inner(user_id)')
      .eq('practice_sessions.user_id', req.user!.id);
    if (answeredError) throw answeredError;

    const answeredIds = new Set((answeredRows as { question_id: string }[]).map((r) => r.question_id));
    const unsolved = topicQuestions.filter((q) => !answeredIds.has(q.id));

    const sample = unsolved.slice(0, limit);
    if (sample.length < limit) {
      const wrongRows = (answeredRows as { question_id: string; is_correct: boolean; answered_at: string }[])
        .filter((r) => !r.is_correct)
        .sort((a, b) => (a.answered_at < b.answered_at ? 1 : -1));
      const topicQuestionIds = new Set(topicQuestions.map((q) => q.id));
      const questionById = new Map(topicQuestions.map((q) => [q.id, q]));
      for (const row of wrongRows) {
        if (sample.length >= limit) break;
        if (!topicQuestionIds.has(row.question_id)) continue;
        if (sample.some((q) => q.id === row.question_id)) continue;
        const q = questionById.get(row.question_id);
        if (q) sample.push(q);
      }
    }

    res.json({ items: sample });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Study Plan — AI-generated personalized feedback (not a practice launcher)
// ============================================================================

const STUDY_PLAN_STALE_MS = 24 * 60 * 60 * 1000;
const STUDY_PLAN_MIN_ATTEMPTED = 3;
const STUDY_PLAN_WEAK_ACCURACY_THRESHOLD = 70;
const STUDY_PLAN_MAX_TOPICS = 8;

/**
 * GET /api/study-plan?refresh=1
 *
 * Aggregates real per-topic accuracy across every subject the student has
 * ever attempted (same underlying data as /api/topics/stats, not fabricated
 * "weak topics"), picks the worst-performing ones, and asks Gemini for a
 * short overall summary plus one concrete suggestion per topic. This is
 * explicitly NOT where a student starts practicing — no session-start
 * endpoint is called here, only profiles.study_plan is read/written.
 *
 * The result is cached on profiles.study_plan / study_plan_generated_at and
 * only regenerated when stale (24h) or ?refresh=1 is passed, so a student
 * re-opening the tab doesn't trigger a fresh LLM call every time.
 */
studentRouter.get('/study-plan', requireAuth, async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const profile = await fetchProfile(req);
    const cachedGeneratedAt = profile.study_plan_generated_at ? new Date(profile.study_plan_generated_at).getTime() : 0;
    const isFresh = cachedGeneratedAt > 0 && Date.now() - cachedGeneratedAt < STUDY_PLAN_STALE_MS;

    if (profile.study_plan && isFresh && !forceRefresh) {
      res.json({ ...(profile.study_plan as Record<string, unknown>), generatedAt: profile.study_plan_generated_at, stale: false });
      return;
    }

    const { data, error } = await userClient(req)
      .from('practice_session_answers')
      .select('is_correct, questions!inner(topic_id, subject_id), practice_sessions!inner(user_id)')
      .eq('practice_sessions.user_id', req.user!.id);
    if (error) throw error;

    const byTopic = new Map<string, { subjectId: SubjectId; attempted: number; correct: number }>();
    for (const row of data as unknown as {
      is_correct: boolean;
      questions: { topic_id: string; subject_id: SubjectId };
    }[]) {
      const entry = byTopic.get(row.questions.topic_id) ?? {
        subjectId: row.questions.subject_id,
        attempted: 0,
        correct: 0,
      };
      entry.attempted += 1;
      if (row.is_correct) entry.correct += 1;
      byTopic.set(row.questions.topic_id, entry);
    }

    const totalAttempted = Array.from(byTopic.values()).reduce((sum, t) => sum + t.attempted, 0);

    // Not enough real history yet to say anything meaningful — an honest
    // empty state beats a fabricated "you're doing great!" from zero data.
    if (totalAttempted < 5) {
      res.json({ overallSummary: null, topics: [], generatedAt: null, stale: false, hasEnoughData: false });
      return;
    }

    const weakEntries = Array.from(byTopic.entries())
      .map(([topicId, t]) => ({ topicId, ...t, accuracy: Math.round((t.correct / t.attempted) * 100) }))
      .filter((t) => t.attempted >= STUDY_PLAN_MIN_ATTEMPTED && t.accuracy < STUDY_PLAN_WEAK_ACCURACY_THRESHOLD)
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, STUDY_PLAN_MAX_TOPICS);

    if (weakEntries.length === 0) {
      const summary = {
        overallSummary: "No weak spots found in your recent practice — every topic you've attempted enough times is holding above 70% accuracy. Keep it up, and try a few new topics to widen your coverage.",
        topics: [],
      };
      await supabaseAdmin
        .from('profiles')
        .update({ study_plan: summary, study_plan_generated_at: new Date().toISOString() })
        .eq('id', req.user!.id);
      res.json({ ...summary, generatedAt: new Date().toISOString(), stale: false, hasEnoughData: true });
      return;
    }

    const topicIds = weakEntries.map((t) => t.topicId);
    const { data: topicRows, error: topicsError } = await supabaseAdmin
      .from('topics')
      .select('id, name, subject_id')
      .in('id', topicIds);
    if (topicsError) throw topicsError;
    const topicNameById = new Map((topicRows as { id: string; name: string }[]).map((t) => [t.id, t.name]));

    const weakTopicInputs: WeakTopicInput[] = weakEntries.map((t) => ({
      topicId: t.topicId,
      topicName: topicNameById.get(t.topicId) ?? t.topicId,
      subjectName: SUBJECTS_DATA[t.subjectId]?.name ?? t.subjectId,
      attempted: t.attempted,
      correct: t.correct,
      accuracy: t.accuracy,
    }));

    let plan;
    try {
      plan = await generateStudyPlan(weakTopicInputs);
    } catch (err) {
      console.error('[study-plan] Gemini generation failed:', err);
      // Serve the previous cached plan (even if stale) rather than a 500 —
      // a day-old real plan beats no plan at all. If there's no cache yet,
      // this is a genuine failure the client should surface.
      if (profile.study_plan) {
        res.json({ ...(profile.study_plan as Record<string, unknown>), generatedAt: profile.study_plan_generated_at, stale: true });
        return;
      }
      throw err;
    }

    const responseBody = {
      overallSummary: plan.overallSummary,
      topics: weakTopicInputs.map((t) => ({
        topicId: t.topicId,
        topicName: t.topicName,
        subjectName: t.subjectName,
        accuracy: t.accuracy,
        attempted: t.attempted,
        suggestion: plan.topics.find((p) => p.topicId === t.topicId)?.suggestion ?? null,
      })),
    };

    const generatedAt = new Date().toISOString();
    await supabaseAdmin.from('profiles').update({ study_plan: responseBody, study_plan_generated_at: generatedAt }).eq('id', req.user!.id);

    res.json({ ...responseBody, generatedAt, stale: false, hasEnoughData: true });
  } catch (err) {
    next(err);
  }
});

studentRouter.get('/mock/:mockId/leaderboard', requireAuth, async (req: Request, res: Response, next) => {
  try {
    noStore(res);
    const { mockId } = req.params;
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    const userId = req.user!.id;
    const centerId = req.user!.centerId;
    try {
      await enforce(`mock-leaderboard:user:${userId}`, 30, 60);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const { data: mockDef, error: defError } = await supabaseAdmin
      .from('mock_exam_definitions')
      .select('id, center_id, is_public')
      .eq('id', mockId)
      .single();
    if (defError || !mockDef) {
      return res.status(404).json({ error: 'Mock exam not found' });
    }

    // SECURITY: Enforce center scoping
    // - Global mocks (center_id = null): anyone can access
    // - B2B mocks (center_id = uuid): only that center's members can access
    if (mockDef.center_id && mockDef.center_id !== centerId) {
      return res.status(403).json({ error: 'Forbidden: access denied to this mock exam' });
    }

    // SECURITY: For B2B private mocks, additional check
    if (mockDef.center_id && !mockDef.is_public && !centerId) {
      return res.status(403).json({ error: 'Forbidden: private mock exam' });
    }

    // SECURITY: Only show results from current user's center
    let resultsQuery = supabaseAdmin
      .from('mock_exam_results')
      .select(`
        id, user_id, score, percentage, grade, time_spent_seconds, completed_at,
        profiles!inner(id, name, avatar, avatar_emoji, target_subject, center_id)
      `)
      .eq('mock_id', mockId)
      // Rank by achievement, not by who happened to submit most recently.
      // Time only breaks an equal-score tie; completion time makes that tie
      // deterministic without exposing any extra private data.
      .order('percentage', { ascending: false })
      .order('time_spent_seconds', { ascending: true })
      .order('completed_at', { ascending: true })
      .range(offset, offset + limit - 1);

    // If user is B2B, filter results to only show center members
    if (centerId) {
      resultsQuery = resultsQuery.eq('profiles.center_id', centerId);
    } else {
      // B2C users should only see B2C results (center_id = null)
      resultsQuery = resultsQuery.is('profiles.center_id', null);
    }

    const { data: results, error: resultsError } = await resultsQuery;
    if (resultsError) throw resultsError;

    const items = results!.map((r, index) => ({
      id: r.profiles.id,
      name: r.profiles.name,
      avatar: r.profiles.avatar,
      avatarEmoji: r.profiles.avatar_emoji,
      subject: r.profiles.target_subject,
      score: r.score,
      percentage: r.percentage,
      grade: r.grade,
      completedAt: r.completed_at,
      rank: offset + index + 1,
      isCurrentUser: r.profiles.id === userId,
    }));

    const { data: userResult } = await supabaseAdmin
      .from('mock_exam_results')
      .select('id, percentage, time_spent_seconds, completed_at')
      .eq('mock_id', mockId)
      .eq('user_id', userId)
      .single();

    // Count only entries that outrank the current result using the exact
    // same ordering as the visible leaderboard. Scope the joined profile so
    // B2C and each center never affect one another's position.
    let rankQuery = userResult ? supabaseAdmin
      .from('mock_exam_results')
      .select('id, profiles!inner(center_id)', { count: 'exact', head: true })
      .eq('mock_id', mockId)
      .or(`percentage.gt.${userResult.percentage},and(percentage.eq.${userResult.percentage},time_spent_seconds.lt.${userResult.time_spent_seconds}),and(percentage.eq.${userResult.percentage},time_spent_seconds.eq.${userResult.time_spent_seconds},completed_at.lt.${userResult.completed_at})`) : null;
    rankQuery = centerId
      ? rankQuery?.eq('profiles.center_id', centerId) ?? null
      : rankQuery?.is('profiles.center_id', null) ?? null;
    const myRank = rankQuery ? await rankQuery : null;

    res.json({
      items,
      mockId,
      myRank: userResult ? (myRank?.count ?? 0) + 1 : null,
    });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Registon redesign data: dashboard, mock progress, mastery change, hints.
// Pure rules live in ../lib/progress.ts and ../lib/hints.ts; every route here
// is behind requireAuth and reads only the caller's own rows (userClient, or
// supabaseAdmin filtered by req.user.id / question visibility).
// ============================================================================

/** Length of the untimed "ko'nikma oynasi" skill window. */
const SKILL_WINDOW_QUESTIONS = 10;
const WEAK_TOPIC_LIMIT = 5;
/** A topic is "weak" below the `strong` band (75%), once it has MASTERY_MIN_ATTEMPTS answers. */
const WEAK_TOPIC_MAX_ACCURACY = 75;
const RANK_CHANGE_WINDOW_DAYS = 7;
const DASHBOARD_HISTORY_DAYS = 60;

function uuidChunks<T>(items: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Pending wrong questions, counted the way the wrong_questions practice mode
 * would serve them: visible to this caller and in a subject they study.
 */
async function pendingWrongQuestionCounts(
  req: Request,
  enrolledSubjects: Set<SubjectId> | Promise<Set<SubjectId>>
): Promise<{ count: number; bySubject: Partial<Record<SubjectId, number>> }> {
  const ids = [...new Set(await currentWrongQuestions(req))];
  // Chunks are independent reads; run them together instead of one by one.
  const chunks = await Promise.all(
    uuidChunks(ids).map(async (chunk) => {
      const query = applyQuestionVisibility(
        supabaseAdmin.from('questions').select('id, subject_id').in('id', chunk),
        req.user!.centerId,
        { id: req.user!.id, role: req.user!.role }
      );
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as { subject_id: SubjectId }[];
    })
  );
  const enrolled = await enrolledSubjects;
  const bySubject: Partial<Record<SubjectId, number>> = {};
  let count = 0;
  for (const row of chunks.flat()) {
    if (!enrolled.has(row.subject_id)) continue;
    count += 1;
    bySubject[row.subject_id] = (bySubject[row.subject_id] ?? 0) + 1;
  }
  return { count, bySubject };
}

/** GET /api/wrong-questions/count — `{ count, bySubject }` for the "Xatolarim" nav badge. */
studentRouter.get('/wrong-questions/count', async (req, res, next) => {
  try {
    noStore(res);
    const enrolled = fetchProfile(req).then((profile) => new Set(profile.enrolled_subjects ?? []));
    enrolled.catch(() => undefined);
    res.json(await pendingWrongQuestionCounts(req, enrolled));
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// XP rank and its 7-day change
// ---------------------------------------------------------------------------

/**
 * Competition rank by all-time XP (1 + students with strictly more XP — the
 * same rule as GET /leaderboard's myRank) now and RANK_CHANGE_WINDOW_DAYS
 * ago, for just the given students. The past standing is reconstructed from
 * xp_events: every XP award is logged there (profiles.xp equals the event sum
 * for every student), so xp_then = xp - xp gained since. Students who
 * registered inside the window have no past rank, so their change is null.
 * Positive = moved up. Computed in Postgres (student_xp_rank_standing, see
 * 20260926090000_b2c_perf_indexes_and_xp_rank_standing.sql) so the cost no
 * longer grows with the number of students shipped to Node per request.
 */
async function xpRankStanding(
  centerId: string | null,
  userIds: string[]
): Promise<Map<string, { rank: number; rankChange: number | null }>> {
  const standing = new Map<string, { rank: number; rankChange: number | null }>();
  if (userIds.length === 0) return standing;
  const since = new Date(Date.now() - RANK_CHANGE_WINDOW_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabaseAdmin.rpc('student_xp_rank_standing', {
    p_user_ids: userIds,
    p_center_id: centerId,
    p_since: since,
  });
  if (error) throw error;
  for (const row of (data ?? []) as { user_id: string; rank: number | string; rank_change: number | string | null }[]) {
    standing.set(row.user_id, { rank: Number(row.rank), rankChange: row.rank_change === null ? null : Number(row.rank_change) });
  }
  return standing;
}

// ---------------------------------------------------------------------------
// Skill recommendation (home "Bugungi reja" item 1 and Darslar)
// ---------------------------------------------------------------------------


function weakTopicsFrom(
  mastery: Map<string, TopicMastery>,
  topicsById: Map<string, TopicRow>,
  subjects: Set<SubjectId>
) {
  return Array.from(mastery.entries())
    .map(([topicId, m]) => ({ topicId, m, topic: topicsById.get(topicId) }))
    .filter((entry): entry is { topicId: string; m: TopicMastery; topic: TopicRow } =>
      Boolean(entry.topic) && subjects.has(entry.topic!.subject_id) && !LEGACY_STUB_TOPIC_IDS.has(entry.topicId))
    .filter(({ m }) => m.attempted >= MASTERY_MIN_ATTEMPTS && m.accuracy < WEAK_TOPIC_MAX_ACCURACY)
    .sort((a, b) => a.m.accuracy - b.m.accuracy || b.m.attempted - a.m.attempted);
}

/**
 * The weakest judged topic in the given subjects; with none, the first
 * never-attempted topic (that has questions) in curriculum order of the
 * first subject. Null when there is nothing honest to recommend.
 */
function recommendSkill(
  mastery: Map<string, TopicMastery>,
  catalog: CurriculumCatalog,
  questionCounts: Map<string, number>,
  subjects: SubjectId[]
): SkillRecommendation | null {
  const topicsById = new Map(catalog.topics.map((t) => [t.id, t]));
  const weak = weakTopicsFrom(mastery, topicsById, new Set(subjects))[0];
  if (weak) {
    return { subjectId: weak.topic.subject_id, topicId: weak.topicId, topicName: weak.topic.name, reason: 'weak', accuracy: weak.m.accuracy };
  }
  const primary = subjects[0];
  if (!primary) return null;
  const unitOrder = new Map(catalog.units.filter((u) => u.subject_id === primary).map((u) => [u.id, u.sort_order]));
  const next = catalog.topics
    .filter((t) => t.subject_id === primary && !LEGACY_STUB_TOPIC_IDS.has(t.id) && (questionCounts.get(t.id) ?? 0) > 0)
    .filter((t) => !mastery.get(t.id)?.attempted)
    .sort((a, b) =>
      (unitOrder.get(a.unit_id ?? '') ?? DEFAULT_UNIT_SORT_ORDER) - (unitOrder.get(b.unit_id ?? '') ?? DEFAULT_UNIT_SORT_ORDER) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      a.name.localeCompare(b.name))[0];
  return next ? { subjectId: primary, topicId: next.id, topicName: next.name, reason: 'next_in_curriculum', accuracy: null } : null;
}

/** GET /api/skills/recommended?subjectId= — `{ recommendation: SkillRecommendation | null }`. */
studentRouter.get('/skills/recommended', async (req, res, next) => {
  try {
    noStore(res);
    const { subjectId } = req.query;
    if (subjectId !== undefined && !isSubjectId(subjectId)) {
      res.status(400).json({ error: 'invalid_subject_id' });
      return;
    }
    const [profile, mastery, catalog, questionCounts] = await Promise.all([
      fetchProfile(req),
      fetchTopicMastery(req, subjectId as SubjectId | undefined),
      loadCurriculumCatalog(),
      loadQuestionCountsByTopic(),
    ]);
    const enrolled = (profile.enrolled_subjects ?? []) as SubjectId[];
    const subjects = subjectId ? [subjectId as SubjectId] : [profile.target_subject, ...enrolled.filter((s) => s !== profile.target_subject)];
    res.json({ recommendation: recommendSkill(mastery, catalog, questionCounts, subjects) });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Mock progress and the sequential maths series
// ---------------------------------------------------------------------------

type MockResultLite = {
  id: string;
  mock_id: string;
  grade: MockExamResult['grade'];
  score: number;
  max_score: number;
  percentage: number | string;
  points_earned: number | string | null;
  points_max: number | string | null;
  completed_at: string;
  time_spent_seconds: number;
  correct_answers: number;
  wrong_answers: number;
  unanswered: number;
};

function mockResultBrief(row: MockResultLite): MockResultBrief {
  return {
    resultId: row.id,
    grade: row.grade,
    score: row.score,
    maxScore: row.max_score,
    percentage: Number(row.percentage),
    pointsEarned: row.points_earned === null ? null : Number(row.points_earned),
    pointsMax: row.points_max === null ? null : Number(row.points_max),
    completedAt: row.completed_at,
  };
}

async function fetchOwnMockResults(req: Request): Promise<MockResultLite[]> {
  return fetchAllRows<MockResultLite>((from, to) =>
    userClient(req)
      .from('mock_exam_results')
      .select('id, mock_id, grade, score, max_score, percentage, points_earned, points_max, completed_at, time_spent_seconds, correct_answers, wrong_answers, unanswered')
      .eq('user_id', req.user!.id)
      .order('completed_at', { ascending: false })
      .range(from, to)
  );
}

async function buildMockProgress(
  req: Request,
  ownResults?: MockResultLite[] | Promise<MockResultLite[]>,
  knownProfile?: Promise<ProfileRow> | ProfileRow
): Promise<MockProgressResponse> {
  const [rows, results, attemptsRes] = await Promise.all([
    fetchVisibleMockRows(req, knownProfile),
    ownResults ?? fetchOwnMockResults(req),
    supabaseAdmin
      .from('mock_exam_attempts')
      .select('mock_id')
      .eq('user_id', req.user!.id)
      .is('completed_at', null)
      .is('homework_assignment_id', null)
      .gt('expires_at', new Date().toISOString()),
  ]);
  if (attemptsRes.error) throw attemptsRes.error;
  const openAttemptMockIds = new Set(((attemptsRes.data ?? []) as { mock_id: string }[]).map((r) => r.mock_id));

  const resultsByMock = new Map<string, MockResultLite[]>();
  for (const row of results) {
    const list = resultsByMock.get(row.mock_id) ?? [];
    list.push(row); // newest first, see fetchOwnMockResults ordering
    resultsByMock.set(row.mock_id, list);
  }

  const series = rows
    .map((row) => ({ id: row.id, number: sequentialMockNumber({ id: row.id, center_id: row.center_id ?? null, subject_id: row.subject_id }) }))
    .filter((entry): entry is { id: string; number: number } => entry.number !== null);
  const numberById = new Map(series.map((entry) => [entry.id, entry.number]));
  const completedIds = new Set(resultsByMock.keys());
  const staff = isStaffRole(req.user!.role);

  const items: MockProgressItem[] = rows.map((row) => {
    const own = resultsByMock.get(row.id) ?? [];
    const sequenceNumber = numberById.get(row.id) ?? null;
    const blocker = !staff && sequenceNumber !== null && own.length === 0 ? mockUnlockBlocker(row.id, series, completedIds) : null;
    const best = own.reduce<MockResultLite | null>((top, r) => (!top || Number(r.percentage) > Number(top.percentage) ? r : top), null);
    return {
      mockId: row.id,
      title: row.title,
      subjectId: row.subject_id ?? 'all',
      questionCount: row.question_count,
      durationMinutes: row.duration_minutes,
      sequenceNumber,
      status: own.length > 0 ? 'done' : blocker ? 'locked' : 'available',
      unlocksAfterMockId: blocker,
      unlocksAfterSequenceNumber: blocker ? numberById.get(blocker) ?? null : null,
      lastResult: own[0] ? mockResultBrief(own[0]) : null,
      bestResult: best ? mockResultBrief(best) : null,
      attemptsCount: own.length,
      hasOpenAttempt: openAttemptMockIds.has(row.id),
    };
  });
  items.sort((a, b) => {
    if (a.sequenceNumber !== null && b.sequenceNumber !== null) return a.sequenceNumber - b.sequenceNumber;
    if (a.sequenceNumber !== null) return -1;
    if (b.sequenceNumber !== null) return 1;
    return a.title.localeCompare(b.title);
  });

  const seriesItems = items.filter((item) => item.sequenceNumber !== null);
  const seriesResults = results.filter((r) => numberById.has(r.mock_id));
  const latestPerMock = seriesItems.map((item) => item.lastResult).filter((r): r is MockResultBrief => r !== null);
  const averagePercentage = latestPerMock.length > 0
    ? Math.round(latestPerMock.reduce((sum, r) => sum + r.percentage, 0) / latestPerMock.length)
    : null;
  const bestItem = seriesItems
    .filter((item) => item.bestResult)
    .sort((a, b) => b.bestResult!.percentage - a.bestResult!.percentage)[0];

  return {
    items,
    series: {
      subjectId: 'mathematics',
      total: seriesItems.length,
      completed: seriesItems.filter((item) => item.status === 'done').length,
      lastGrade: seriesResults[0]?.grade ?? null,
      averagePercentage,
      averageGrade: averagePercentage === null ? null : gradeForPercentage(averagePercentage),
      best: bestItem
        ? { mockId: bestItem.mockId, sequenceNumber: bestItem.sequenceNumber, grade: bestItem.bestResult!.grade, percentage: bestItem.bestResult!.percentage }
        : null,
      totalTimeSeconds: seriesResults.reduce((sum, r) => sum + (r.time_spent_seconds ?? 0), 0),
      results: seriesItems
        .filter((item) => item.lastResult)
        .map((item) => ({ mockId: item.mockId, sequenceNumber: item.sequenceNumber, grade: item.lastResult!.grade, percentage: item.lastResult!.percentage, completedAt: item.lastResult!.completedAt }))
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt)),
      next: seriesItems.find((item) => item.status === 'available') ?? null,
    },
  };
}

/**
 * The paper this student must finish before starting `mock`, or null. Only
 * the numbered standard maths series is sequential (see
 * sequentialMockNumber); staff are never locked out.
 */
async function sequentialMockBlocker(
  req: Request,
  mock: { id: string; center_id: string | null; subject_id: string | null }
): Promise<string | null> {
  if (isStaffRole(req.user!.role) || sequentialMockNumber(mock) === null) return null;
  const { data: seriesRows, error: seriesError } = await supabaseAdmin
    .from('mock_exam_definitions')
    .select('id, center_id, subject_id')
    .eq('subject_id', 'mathematics')
    .is('center_id', null)
    .like('id', 'mock_math_%');
  if (seriesError) throw seriesError;
  const series = ((seriesRows ?? []) as { id: string; center_id: string | null; subject_id: string | null }[])
    .map((row) => ({ id: row.id, number: sequentialMockNumber(row) }))
    .filter((entry): entry is { id: string; number: number } => entry.number !== null);
  const { data: done, error: doneError } = await userClient(req)
    .from('mock_exam_results')
    .select('mock_id')
    .eq('user_id', req.user!.id)
    .in('mock_id', series.map((entry) => entry.id));
  if (doneError) throw doneError;
  return mockUnlockBlocker(mock.id, series, new Set(((done ?? []) as { mock_id: string }[]).map((r) => r.mock_id)));
}

/** GET /api/mock-exams/progress — MockProgressResponse (per-mock status + maths series summary). */
studentRouter.get('/mock-exams/progress', async (req, res, next) => {
  try {
    noStore(res);
    res.json(await buildMockProgress(req));
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Practice: mastery change and hints
// ---------------------------------------------------------------------------

function masterySnapshot(counts: { attempted: number; correct: number }): TopicMasterySnapshot {
  return { attempted: counts.attempted, correct: counts.correct, accuracy: accuracyOf(counts), level: masteryLevelOf(counts) };
}

/**
 * Per-topic and per-unit mastery before vs after one session. "After" is the
 * student's whole answer history (fetchTopicMastery, the same aggregate the
 * curriculum colours use); "before" is that minus this session's own answer
 * rows, so the two are exactly comparable. Session correct/total count the
 * session's question set per topic, unanswered questions included.
 */
async function computeMasteryChange(req: Request, session: PracticeSessionRow): Promise<PracticeMasteryChange> {
  const questionIds = [...new Set(session.question_ids)];
  const questionTopics: { id: string; topic_id: string; subject_id: SubjectId }[] = [];
  for (const chunk of uuidChunks(questionIds)) {
    const { data, error } = await supabaseAdmin.from('questions').select('id, topic_id, subject_id').in('id', chunk);
    if (error) throw error;
    questionTopics.push(...((data ?? []) as { id: string; topic_id: string; subject_id: SubjectId }[]));
  }
  const topicOfQuestion = new Map(questionTopics.map((q) => [q.id, q.topic_id]));
  const subjects = new Set(questionTopics.map((q) => q.subject_id));

  const [answersRes, mastery, catalog] = await Promise.all([
    userClient(req).from('practice_session_answers').select('question_id, is_correct').eq('session_id', session.id),
    fetchTopicMastery(req, subjects.size === 1 ? [...subjects][0] : undefined),
    loadCurriculumCatalog(),
  ]);
  if (answersRes.error) throw answersRes.error;
  const answers = (answersRes.data ?? []) as { question_id: string; is_correct: boolean }[];

  const sessionByTopic = new Map<string, { total: number; correct: number; answeredRows: number; correctRows: number }>();
  for (const id of session.question_ids) {
    const topicId = topicOfQuestion.get(id);
    if (!topicId) continue;
    const entry = sessionByTopic.get(topicId) ?? { total: 0, correct: 0, answeredRows: 0, correctRows: 0 };
    entry.total += 1;
    sessionByTopic.set(topicId, entry);
  }
  for (const answer of answers) {
    const entry = sessionByTopic.get(topicOfQuestion.get(answer.question_id) ?? '');
    if (!entry) continue;
    entry.answeredRows += 1;
    if (answer.is_correct) {
      entry.correct += 1;
      entry.correctRows += 1;
    }
  }

  const topicsById = new Map(catalog.topics.map((t) => [t.id, t]));
  const unitsById = new Map(catalog.units.map((u) => [u.id, u]));
  const unitKey = (topic: TopicRow | undefined) => (topic?.unit_id && unitsById.has(topic.unit_id) ? topic.unit_id : DEFAULT_UNIT_ID);
  const beforeCounts = (topicId: string) => {
    const after = mastery.get(topicId) ?? { attempted: 0, correct: 0 };
    const own = sessionByTopic.get(topicId);
    return {
      attempted: Math.max(0, after.attempted - (own?.answeredRows ?? 0)),
      correct: Math.max(0, after.correct - (own?.correctRows ?? 0)),
    };
  };

  const topics: TopicMasteryChange[] = Array.from(sessionByTopic.entries())
    .map(([topicId, own]) => {
      const topic = topicsById.get(topicId);
      const before = masterySnapshot(beforeCounts(topicId));
      const after = masterySnapshot(mastery.get(topicId) ?? { attempted: 0, correct: 0 });
      return {
        topicId,
        topicName: topic?.name ?? topicId,
        subjectId: topic?.subject_id ?? session.subject_id,
        unitId: topic ? unitKey(topic) : null,
        before,
        after,
        direction: masteryDirection(before.level, after.level),
        sessionCorrect: own.correct,
        sessionTotal: own.total,
      };
    })
    .sort((a, b) => (topicsById.get(a.topicId)?.sort_order ?? 0) - (topicsById.get(b.topicId)?.sort_order ?? 0) || a.topicName.localeCompare(b.topicName));

  const unitIds = [...new Set(topics.map((t) => t.unitId ?? DEFAULT_UNIT_ID))];
  const units: UnitMasteryBreakdown[] = unitIds
    .map((unitId) => {
      const unit = unitsById.get(unitId);
      const unitTopics = topics.filter((t) => (t.unitId ?? DEFAULT_UNIT_ID) === unitId);
      const unitTopicIds = catalog.topics
        .filter((t) => unitKey(t) === unitId && subjects.has(t.subject_id))
        .map((t) => t.id);
      const sum = (pick: (topicId: string) => { attempted: number; correct: number }) =>
        unitTopicIds.reduce(
          (acc, id) => {
            const c = pick(id);
            return { attempted: acc.attempted + c.attempted, correct: acc.correct + c.correct };
          },
          { attempted: 0, correct: 0 }
        );
      return {
        unitId,
        unitName: unit?.name ?? DEFAULT_UNIT_NAME,
        sortOrder: unit?.sort_order ?? DEFAULT_UNIT_SORT_ORDER,
        correct: unitTopics.reduce((s, t) => s + t.sessionCorrect, 0),
        total: unitTopics.reduce((s, t) => s + t.sessionTotal, 0),
        levelBefore: masteryLevelOf(sum(beforeCounts)),
        level: masteryLevelOf(sum((id) => mastery.get(id) ?? { attempted: 0, correct: 0 })),
        topics: unitTopics,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.unitName.localeCompare(b.unitName));

  return {
    sessionId: session.id,
    topics,
    units,
    summary: {
      improved: topics.filter((t) => t.direction === 'up').length,
      declined: topics.filter((t) => t.direction === 'down').length,
      unchanged: topics.filter((t) => t.direction === 'same').length,
    },
  };
}

/** GET /api/practice-sessions/:sessionId/mastery-change — PracticeMasteryChange (same as the finish response's `masteryChange`). */
studentRouter.get('/practice-sessions/:sessionId/mastery-change', async (req, res, next) => {
  try {
    noStore(res);
    const session = await fetchOwnedSession(req, req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }
    res.json(await computeMasteryChange(req, session));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/practice-sessions/:sessionId/questions/:questionId/hint —
 * QuestionHint. Only for a question in the caller's own session, and never
 * the key itself (see lib/hints.ts). Rate-limited like the answer route.
 */
studentRouter.get('/practice-sessions/:sessionId/questions/:questionId/hint', async (req, res, next) => {
  try {
    noStore(res);
    const { questionId } = req.params;
    const query = applyQuestionVisibility(
      supabaseAdmin
        .from('questions')
        .select('formula_hint, explanation, correct_option_id, options, is_open_question, sub_parts, authoring_context')
        .eq('id', questionId),
      req.user!.centerId,
      { id: req.user!.id, role: req.user!.role }
    );
    // Independent reads run together; nothing is returned until the limit
    // and the session-membership checks have passed.
    const [limit, session, { data, error }] = await Promise.all([
      enforce(`practice_hint:user:${req.user!.id}`, 120, 60).then(() => null, (err: unknown) => err),
      fetchOwnedSession(req, req.params.sessionId),
      query.maybeSingle(),
    ]);
    if (limit) {
      if (limit instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(limit.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw limit;
    }
    if (!session) {
      res.status(404).json({ error: 'session_not_found' });
      return;
    }
    if (!session.question_ids.includes(questionId)) {
      res.status(400).json({ error: 'question_not_in_session' });
      return;
    }
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'question_not_found' });
      return;
    }
    const { hint, source } = questionHint(data as unknown as HintQuestionRow);
    const body: QuestionHint = { questionId, hint, source };
    res.json(body);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Home dashboard
// ---------------------------------------------------------------------------

type RecentAnswerRow = {
  question_id: string;
  is_correct: boolean;
  time_spent_seconds: number;
  answered_at: string;
  selected_option_id: string | null;
  answer_text: string | null;
  dont_know: boolean;
  questions: { subject_id: SubjectId } | null;
};

/**
 * English writing answers are ungraded, so they are excluded from accuracy.
 * authoring_context is not readable by the authenticated role, so the module
 * is looked up server-side for just the English question ids involved.
 */
async function writingQuestionIds(questionIds: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const chunk of uuidChunks([...new Set(questionIds)])) {
    const { data, error } = await supabaseAdmin
      .from('questions')
      .select('id')
      .in('id', chunk)
      .eq('authoring_context->>module', 'writing');
    if (error) throw error;
    for (const row of (data ?? []) as { id: string }[]) out.add(row.id);
  }
  return out;
}

/**
 * GET /api/dashboard — DashboardData for the home screen (also the source of
 * the Profile/History stats). Every figure is computed from the caller's own
 * rows; a card with no data gets null/empty values, never a filler number.
 */
studentRouter.get('/dashboard', async (req, res, next) => {
  try {
    noStore(res);
    const uid = req.user!.id;
    const today = utcDay(new Date());
    const historySince = new Date(Date.now() - DASHBOARD_HISTORY_DAYS * 86_400_000).toISOString();
    // Every read below is independent of the others, so they start together:
    // the profile, mock results and definitions are shared promises rather
    // than being re-fetched by the helpers that also need them.
    const profilePromise = fetchProfile(req);
    const mockResultsPromise = fetchOwnMockResults(req);
    const enrolledPromise = profilePromise.then((p) => new Set((p.enrolled_subjects ?? []) as SubjectId[]));
    // Awaited inside pendingWrongQuestionCounts only after its own reads; mark
    // it handled so an early failure there cannot leave it unobserved.
    enrolledPromise.catch(() => undefined);

    const [
      profile,
      practiceResults,
      mockResults,
      recentAnswers,
      readinessRes,
      mastery,
      catalog,
      questionCounts,
      wrong,
      standing,
      mockProgress,
    ] = await Promise.all([
      profilePromise,
      fetchAllRows<{ completed_at: string; correct_answers: number; wrong_answers: number; ungraded_count: number | null }>((from, to) =>
        userClient(req)
          .from('practice_results')
          .select('completed_at, correct_answers, wrong_answers, ungraded_count')
          .eq('user_id', uid)
          .order('completed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      mockResultsPromise,
      fetchAllRows<RecentAnswerRow>((from, to) =>
        userClient(req)
          .from('practice_session_answers')
          .select('question_id, is_correct, time_spent_seconds, answered_at, selected_option_id, answer_text, dont_know, practice_sessions!inner(user_id), questions!inner(subject_id)')
          .eq('practice_sessions.user_id', uid)
          .gte('answered_at', historySince)
          .order('answered_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      userClient(req)
        .from('subject_readiness_snapshots')
        .select('subject_id, readiness_score, confidence, calculated_at')
        .eq('user_id', uid)
        .order('calculated_at', { ascending: false }),
      fetchTopicMastery(req),
      loadCurriculumCatalog(),
      loadQuestionCountsByTopic(),
      pendingWrongQuestionCounts(req, enrolledPromise),
      xpRankStanding(null, [uid]),
      buildMockProgress(req, mockResultsPromise, profilePromise),
    ]);
    if (readinessRes.error) throw readinessRes.error;
    const enrolled = (profile.enrolled_subjects ?? []) as SubjectId[];
    const enrolledSet = new Set(enrolled);
    const englishAnswerIds = recentAnswers.filter((a) => a.questions?.subject_id === 'english').map((a) => a.question_id);
    const writingIds = englishAnswerIds.length > 0 ? await writingQuestionIds(englishAnswerIds) : new Set<string>();

    // Countdown
    const activityDays = new Set<string>();
    for (const r of practiceResults) {
      if (r.correct_answers + r.wrong_answers + (r.ungraded_count ?? 0) > 0) activityDays.add(utcDay(r.completed_at));
    }
    for (const r of mockResults) activityDays.add(utcDay(r.completed_at));
    const firstActivity = [...activityDays].sort()[0] ?? null;
    const preparationStartDate = firstActivity ?? utcDay(profile.created_at);
    const examDate = profile.target_exam_date ?? null;
    const countdown: DashboardCountdown = {
      subjectId: profile.target_subject,
      examDate,
      daysLeft: examDate ? daysUntil(examDate, today) : null,
      preparationStartDate,
      preparationStartSource: firstActivity ? 'first_activity' : 'account_created',
      preparationProgress: preparationProgress(preparationStartDate, examDate, today),
      targetGrade: profile.target_grade || null,
    };

    // Streak
    const current = currentStreak(profile.streak_days, profile.last_active_date, today);
    const streak: DashboardStreak = {
      current,
      longest: Math.max(longestStreak(activityDays), current),
      days: lastSevenDays(activityDays, today),
    };

    // Weekly study time + 30-day accuracy
    const timed: TimedActivity[] = [
      ...recentAnswers.map((a) => ({ at: a.answered_at, seconds: a.time_spent_seconds })),
      ...mockResults.map((r) => ({ at: r.completed_at, seconds: r.time_spent_seconds })),
    ];
    const weekDays = weeklyTime(timed, today);
    const graded: GradedActivity[] = [
      ...recentAnswers
        .filter((a) => !writingIds.has(a.question_id))
        .filter((a) => hasSubmittedPracticeAnswer({ question_id: '', selected_option_id: a.selected_option_id, answer_text: a.answer_text, dont_know: a.dont_know }))
        .map((a) => ({ at: a.answered_at, correct: a.is_correct ? 1 : 0, total: 1 })),
      ...mockResults.map((r) => ({ at: r.completed_at, correct: r.correct_answers, total: r.correct_answers + r.wrong_answers + r.unanswered })),
    ];
    const trend = accuracyTrend(graded, today);

    // Subject grades
    const latestReadiness = new Map<SubjectId, { readiness_score: number; confidence: DashboardSubjectGrade['confidence'] }>();
    for (const row of (readinessRes.data ?? []) as { subject_id: SubjectId; readiness_score: number; confidence: DashboardSubjectGrade['confidence'] }[]) {
      if (!latestReadiness.has(row.subject_id)) latestReadiness.set(row.subject_id, row);
    }
    const subjectGrades: DashboardSubjectGrade[] = enrolled.map((subjectId) => {
      const snapshot = latestReadiness.get(subjectId);
      const grade = snapshot ? certificateGrade(snapshot.readiness_score) : null;
      return {
        subjectId,
        grade,
        gradeStep: certificateGradeStep(grade),
        readinessScore: snapshot?.readiness_score ?? null,
        confidence: snapshot?.confidence ?? null,
      };
    });

    // Weak topics, plan, stats
    const topicsById = new Map(catalog.topics.map((t) => [t.id, t]));
    const weakTopics: DashboardWeakTopic[] = weakTopicsFrom(mastery, topicsById, enrolledSet)
      .slice(0, WEAK_TOPIC_LIMIT)
      .map(({ topicId, m, topic }) => ({
        topicId,
        topicName: topic.name,
        subjectId: topic.subject_id,
        accuracy: m.accuracy,
        attempted: m.attempted,
        correct: m.correct,
        level: masteryLevel(m),
      }));

    const planSubjects = enrolledSet.has(profile.target_subject)
      ? [profile.target_subject, ...enrolled.filter((s) => s !== profile.target_subject)]
      : enrolled;
    const todayPlan: DashboardPlanItem[] = [];
    const skill = recommendSkill(mastery, catalog, questionCounts, planSubjects);
    if (skill) {
      todayPlan.push({ kind: 'skill', subjectId: skill.subjectId, topicId: skill.topicId, topicName: skill.topicName, reason: skill.reason, accuracy: skill.accuracy, questionCount: SKILL_WINDOW_QUESTIONS });
    }
    if (wrong.count > 0) todayPlan.push({ kind: 'wrong_questions', pendingCount: wrong.count });
    const nextMock = mockProgress.series.next ?? mockProgress.items.find((item) => item.status === 'available') ?? null;
    if (nextMock) todayPlan.push({ kind: 'mock', mockId: nextMock.mockId, title: nextMock.title, sequenceNumber: nextMock.sequenceNumber });

    const masteredSkills = Array.from(mastery.entries())
      .filter(([topicId, m]) => topicsById.has(topicId) && !LEGACY_STUB_TOPIC_IDS.has(topicId) && masteryLevel(m) === 'mastered')
      .length;
    const mine = standing.get(uid);

    const body: DashboardData = {
      generatedAt: new Date().toISOString(),
      timeZone: PROGRESS_TIME_ZONE,
      countdown,
      streak,
      weeklyTime: { totalSeconds: weekDays.reduce((s, d) => s + d.seconds, 0), days: weekDays },
      accuracyTrend: trend,
      subjectGrades,
      todayPlan: todayPlan.slice(0, 3),
      weakTopics,
      mockProgress: mockProgress.series,
      stats: {
        questionsSolved: profile.total_questions_solved,
        accuracy: Math.round(Number(profile.overall_accuracy)),
        masteredSkills,
        leaderboardRank: mine?.rank ?? null,
        leaderboardRankChange: mine?.rankChange ?? null,
      },
      wrongQuestionsCount: wrong.count,
    };
    res.json(body);
  } catch (err) {
    next(err);
  }
});
