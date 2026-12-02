/**
 * Typed client for the Registon redesign data, plus thin adapters from the
 * API shapes (src/types.ts) to the prop shapes the presentational components
 * already declare. Hooks live in src/hooks/useRegiston.ts.
 *
 * Endpoints (all require auth, all read only the caller's own data):
 *   GET  /api/dashboard                                          DashboardData
 *   GET  /api/wrong-questions/count                              { count, bySubject }
 *   GET  /api/skills/recommended?subjectId=                      { recommendation }
 *   GET  /api/mock-exams/progress                                MockProgressResponse
 *   GET  /api/practice-sessions/:id/mastery-change               PracticeMasteryChange
 *   GET  /api/practice-sessions/:id/questions/:questionId/hint   QuestionHint
 *   GET  /api/topics/stats?subjectId=                            (existing) per-topic counts
 *   PATCH /api/practice-sessions/:id/answer { dontKnow: true }   Bilmayman, via AppContext.updateActiveSessionAnswer
 */
import { api } from './api';
import { SUBJECTS_DATA } from '../data/subjects';
import type {
  DashboardData,
  MasteryLevel,
  MockExamResult,
  MockProgressResponse,
  PracticeMasteryChange,
  QuestionHint,
  SkillRecommendation,
  SubjectId,
} from '../types';
import type { HomeDashboardData, SubjectGrade, TodayPlanItem } from '../components/dashboard/HomeCards';
import type { MockStatusMap } from '../components/MockExams/mockStatus';
import type { CourseChallengeMasteryLevel, CourseChallengeUnitResult } from '../components/CourseChallenge';
import type { PracticeMasteryChange as FinishViewMasteryChange } from '../components/Practice/PracticeFinishView';
import type { ProfileStats, ProfileSubjectGrade } from '../components/Profile/Profile';
import type { HistoryStats } from '../components/History';
import type { TopicMasteryLevels } from '../pages/Lessons/bankTypes';

/** Questions in one untimed skill-window session ("ko'nikma oynasi"). */
export const SKILL_WINDOW_QUESTIONS = 10;

// ---------------------------------------------------------------------------
// Fetchers
// ---------------------------------------------------------------------------

export const fetchDashboard = () => api.get<DashboardData>('/api/dashboard');

export const fetchWrongQuestionCount = () =>
  api.get<{ count: number; bySubject: Partial<Record<SubjectId, number>> }>('/api/wrong-questions/count');

export const fetchSkillRecommendation = (subjectId?: SubjectId) =>
  api
    .get<{ recommendation: SkillRecommendation | null }>(
      `/api/skills/recommended${subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : ''}`
    )
    .then((r) => r.recommendation);

export const fetchMockProgress = () => api.get<MockProgressResponse>('/api/mock-exams/progress');

export const fetchPracticeMasteryChange = (sessionId: string) =>
  api.get<PracticeMasteryChange>(`/api/practice-sessions/${encodeURIComponent(sessionId)}/mastery-change`);

/** Maslahat. Resolves to null when there is no hint that would not give the answer away. */
export const fetchQuestionHint = (sessionId: string, questionId: string) =>
  api
    .get<QuestionHint>(
      `/api/practice-sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}/hint`
    )
    .then((r) => r.hint);

export const fetchTopicStats = (subjectId?: SubjectId) =>
  api.get<{ items: { topicId: string; attempted: number; correct: number; accuracy: number; timeSpentSeconds: number }[] }>(
    `/api/topics/stats${subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : ''}`
  );

// ---------------------------------------------------------------------------
// Tiny shared cache so the home, profile and history screens share one
// /api/dashboard request, and a finish/mock submit can invalidate it.
// ---------------------------------------------------------------------------

type Entry<T> = { at: number; promise: Promise<T> };
const CACHE_TTL_MS = 30_000;
const cache = new Map<string, Entry<unknown>>();
const listeners = new Set<() => void>();

export function cached<T>(key: string, load: () => Promise<T>, force = false): Promise<T> {
  const hit = cache.get(key) as Entry<T> | undefined;
  if (!force && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.promise;
  const promise = load().catch((err) => {
    cache.delete(key);
    throw err;
  });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}

/** Drop cached progress data (called after a practice finish or mock submit). */
export function invalidateRegistonData(): void {
  for (const key of [...cache.keys()]) if (!key.startsWith('mastery-change:')) cache.delete(key);
  for (const listener of listeners) listener();
}

export function subscribeRegistonData(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Seed the mastery change the finish response already carried, so the result screen needs no second request. */
export function primeMasteryChange(sessionId: string, change: PracticeMasteryChange): void {
  cache.set(`mastery-change:${sessionId}`, { at: Date.now(), promise: Promise.resolve(change) });
}

export function getMasteryChange(sessionId: string): Promise<PracticeMasteryChange> {
  const key = `mastery-change:${sessionId}`;
  const hit = cache.get(key) as Entry<PracticeMasteryChange> | undefined;
  if (hit) return hit.promise;
  return cached(key, () => fetchPracticeMasteryChange(sessionId));
}

// ---------------------------------------------------------------------------
// Adapters to component prop shapes
// ---------------------------------------------------------------------------

/** Same rule as the server (masteryLevel in student.ts / lib/progress.ts). */
export function masteryLevelFromCounts(attempted: number, correct: number): MasteryLevel {
  if (attempted === 0) return 'untouched';
  if (attempted < 5) return 'started';
  const accuracy = Math.round((correct / attempted) * 100);
  if (accuracy < 50) return 'weak';
  if (accuracy < 75) return 'learning';
  if (accuracy < 90) return 'strong';
  return 'mastered';
}

/** MasteryLevel -> the Course Challenge 0-4 tile scale (boshlanmagan, urinilgan, tanish, yaxshi, mukammal). */
export function toCourseChallengeLevel(level: MasteryLevel): CourseChallengeMasteryLevel {
  const map: Record<MasteryLevel, CourseChallengeMasteryLevel> = {
    untouched: 0,
    started: 1,
    weak: 1,
    learning: 2,
    strong: 3,
    mastered: 4,
  };
  return map[level];
}

/** Mock grades are F..A+; the design's C..A+ scale has no F, which becomes null. */
function mockGradeToSubjectGrade(grade: MockExamResult['grade'] | null | undefined): SubjectGrade | null {
  return grade && grade !== 'F' ? grade : null;
}

function subjectName(subjectId: SubjectId): string {
  return SUBJECTS_DATA[subjectId]?.name ?? subjectId;
}

/** DashboardData -> <Dashboard home={...}>. Cards with no real data are left out, so the card's own fallback shows. */
export function toHomeDashboardData(d: DashboardData): HomeDashboardData {
  const home: HomeDashboardData = { wrongQuestionCount: d.wrongQuestionsCount };

  if (d.countdown.examDate && d.countdown.daysLeft !== null) {
    home.examCountdown = {
      daysLeft: d.countdown.daysLeft,
      examDate: d.countdown.examDate,
      subjectName: subjectName(d.countdown.subjectId),
      prepStartedAt: d.countdown.preparationStartDate,
      ...(d.countdown.targetGrade ? { targetGrade: d.countdown.targetGrade } : {}),
    };
  }

  home.streak = {
    current: d.streak.current,
    longest: d.streak.longest,
    days: d.streak.days.map((day) => ({
      date: day.date,
      status: day.state === 'done' ? 'active' : day.state === 'frozen' ? 'freeze' : 'none',
    })),
  };

  home.timeOnSite = {
    totalSeconds: d.weeklyTime.totalSeconds,
    days: d.weeklyTime.days.map((day) => ({ date: day.date, seconds: day.seconds })),
  };

  if (d.accuracyTrend.accuracy !== null) {
    home.accuracyTrend = {
      current: d.accuracyTrend.accuracy,
      ...(d.accuracyTrend.change !== null ? { deltaPct: d.accuracyTrend.change } : {}),
      points: d.accuracyTrend.points
        .filter((p): p is { date: string; accuracy: number; answered: number } => p.accuracy !== null)
        .map((p) => ({ date: p.date, accuracy: p.accuracy })),
    };
  }

  if (d.subjectGrades.length > 0) {
    home.subjectLevels = {
      subjects: d.subjectGrades.map((g) => ({
        subjectId: g.subjectId,
        name: subjectName(g.subjectId),
        grade: g.grade,
        score: g.readinessScore,
        ...(g.confidence === 'insufficient' || g.confidence === null ? { note: "Hali ma'lumot kam" } : {}),
      })),
    };
  }

  home.todayPlan = {
    items: d.todayPlan.map((item): TodayPlanItem => {
      if (item.kind === 'skill') {
        return {
          id: `skill:${item.topicId}`,
          title: `${item.topicName}, ${item.questionCount} savol`,
          detail: item.reason === 'weak' && item.accuracy !== null
            ? `Tavsiya etilgan ko'nikma · ${item.accuracy}%`
            : "Tavsiya etilgan ko'nikma",
          action: { kind: 'topic', subjectId: item.subjectId, topicId: item.topicId, count: item.questionCount },
        };
      }
      if (item.kind === 'wrong_questions') {
        return {
          id: 'wrong_questions',
          title: 'Xatolarni qayta yechish',
          detail: `${item.pendingCount} ta savol kutmoqda`,
          action: { kind: 'wrong_questions', count: item.pendingCount },
        };
      }
      return { id: `mock:${item.mockId}`, title: item.title, detail: 'Navbatdagi mock', action: { kind: 'mock' } };
    }),
  };

  home.weakTopics = {
    topics: d.weakTopics.map((t) => ({ topicId: t.topicId, subjectId: t.subjectId, name: t.topicName, accuracy: t.accuracy, attempted: t.attempted })),
  };

  if (d.mockProgress.total > 0) {
    home.mockProgress = {
      completed: d.mockProgress.completed,
      total: d.mockProgress.total,
      results: d.mockProgress.results.map((r) => ({ percentage: r.percentage, grade: mockGradeToSubjectGrade(r.grade) })),
      lastGrade: mockGradeToSubjectGrade(d.mockProgress.lastGrade),
      ...(d.mockProgress.next ? { nextMockTitle: d.mockProgress.next.title } : {}),
    };
  }

  home.overallStats = {
    solved: d.stats.questionsSolved,
    accuracy: d.stats.accuracy,
    masteredSkills: d.stats.masteredSkills,
    ...(d.stats.leaderboardRank !== null ? { rank: d.stats.leaderboardRank } : {}),
  };

  return home;
}

export function toProfileStats(d: DashboardData): ProfileStats {
  return { masteredSkills: d.stats.masteredSkills, rank: d.stats.leaderboardRank };
}

/** Only subjects that actually reach a grade (readiness >= 46). */
export function toProfileSubjectGrades(d: DashboardData): ProfileSubjectGrade[] {
  return d.subjectGrades
    .filter((g): g is typeof g & { grade: NonNullable<typeof g.grade> } => g.grade !== null)
    .map((g) => ({ subjectId: g.subjectId, grade: g.grade }));
}

export function toHistoryStats(d: DashboardData): HistoryStats {
  return { totalQuestionsSolved: d.stats.questionsSolved, masteredSkills: d.stats.masteredSkills, rank: d.stats.leaderboardRank };
}

/** MockProgressResponse -> <MockExamsContainer mockStatuses={...}>. */
export function toMockStatusMap(progress: MockProgressResponse): MockStatusMap {
  const map: MockStatusMap = {};
  for (const item of progress.items) {
    const order = item.sequenceNumber ?? undefined;
    if (item.status === 'done' && item.lastResult) {
      map[item.mockId] = {
        state: 'done',
        order,
        grade: item.lastResult.grade,
        resultId: item.lastResult.resultId,
        score: item.lastResult.score,
        maxScore: item.lastResult.maxScore,
        percentage: item.lastResult.percentage,
        completedAt: item.lastResult.completedAt,
      };
    } else if (item.status === 'locked') {
      map[item.mockId] = { state: 'locked', order, ...(item.unlocksAfterMockId ? { unlocksAfterMockId: item.unlocksAfterMockId } : {}) };
    } else {
      map[item.mockId] = { state: 'available', order, ...(item.hasOpenAttempt ? { inProgress: true } : {}) };
    }
  }
  return map;
}

/** PracticeMasteryChange -> <PracticeFinishView masteryChanges={...}>. */
export function toFinishViewMasteryChanges(change: PracticeMasteryChange): FinishViewMasteryChange[] {
  return change.topics.map((t) => ({ topicId: t.topicId, topicName: t.topicName, from: t.before.level, to: t.after.level }));
}

/** PracticeMasteryChange -> <CourseChallengeResult units={...}>. */
export function toCourseChallengeUnits(change: PracticeMasteryChange): CourseChallengeUnitResult[] {
  return change.units.map((unit) => ({
    unitId: unit.unitId,
    name: unit.unitName,
    skills: unit.topics.map((t) => ({
      skillId: t.topicId,
      name: t.topicName,
      before: toCourseChallengeLevel(t.before.level),
      after: toCourseChallengeLevel(t.after.level),
    })),
  }));
}

/** GET /api/topics/stats -> <PracticeSetup topicMastery={...}>. Topics never attempted are absent (= untouched). */
export function toTopicMasteryLevels(items: { topicId: string; attempted: number; correct: number }[]): TopicMasteryLevels {
  const out: TopicMasteryLevels = {};
  for (const item of items) out[item.topicId] = masteryLevelFromCounts(item.attempted, item.correct);
  return out;
}
