/**
 * Pure calculations behind GET /api/dashboard and the practice mastery-change
 * responses. No I/O here: every function takes rows the route already read
 * for the caller, so the rules can be tested without a database.
 *
 * Calendar days are Asia/Tashkent days (UTC+5, no DST), the students' own
 * midnight. profiles.streak_days and last_active_date are maintained on the
 * same calendar by finish_practice_session and complete_mock_result
 * (20260926013552_tashkent_calendar_days.sql), and the streak dots must
 * agree with that number.
 */
import type {
  CertificateGrade,
  MasteryLevel,
  StreakDay,
  StreakDayState,
  WeeklyTimeDay,
  AccuracyTrendPoint,
} from '../../types';

export const PROGRESS_TIME_ZONE = 'Asia/Tashkent';
const DAY_MS = 86_400_000;

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PROGRESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Milliy Sertifikat grade bands applied to subject_readiness_snapshots.
 * readiness_score (0-100). These are the national certificate's own
 * percentage cut-offs: A+ >= 70, A >= 65, B+ >= 60, B >= 55, C+ >= 50,
 * C >= 46; below 46 no certificate grade is awarded (null).
 * readiness_score already discounts thin evidence (see
 * 20260824191253_add_subject_readiness_snapshots.sql), so a grade here is a
 * learning signal, never a prediction of the real exam result.
 */
export const CERTIFICATE_GRADE_THRESHOLDS: readonly { grade: CertificateGrade; minScore: number }[] = [
  { grade: 'A+', minScore: 70 },
  { grade: 'A', minScore: 65 },
  { grade: 'B+', minScore: 60 },
  { grade: 'B', minScore: 55 },
  { grade: 'C+', minScore: 50 },
  { grade: 'C', minScore: 46 },
];

/** Ascending scale, for bar segments: index 0 = C ... 5 = A+. */
export const CERTIFICATE_GRADE_SCALE: readonly CertificateGrade[] = ['C', 'C+', 'B', 'B+', 'A', 'A+'];

export function certificateGrade(readinessScore: number): CertificateGrade | null {
  for (const band of CERTIFICATE_GRADE_THRESHOLDS) {
    if (readinessScore >= band.minScore) return band.grade;
  }
  return null;
}

/** 1 = C ... 6 = A+, 0 = below C. Lets a 6-segment bar fill `gradeStep` segments. */
export function certificateGradeStep(grade: CertificateGrade | null): number {
  return grade ? CERTIFICATE_GRADE_SCALE.indexOf(grade) + 1 : 0;
}

/** Below this many answers an accuracy figure is noise (same rule as GET /api/curriculum). */
export const MASTERY_MIN_ATTEMPTS = 5;

export interface MasteryCounts {
  attempted: number;
  correct: number;
}

export function accuracyOf(counts: MasteryCounts): number {
  return counts.attempted > 0 ? Math.round((counts.correct / counts.attempted) * 100) : 0;
}

export function masteryLevelOf(counts: MasteryCounts | undefined): MasteryLevel {
  if (!counts || counts.attempted === 0) return 'untouched';
  if (counts.attempted < MASTERY_MIN_ATTEMPTS) return 'started';
  const accuracy = accuracyOf(counts);
  if (accuracy < 50) return 'weak';
  if (accuracy < 75) return 'learning';
  if (accuracy < 90) return 'strong';
  return 'mastered';
}

/**
 * Ordinal used only to say whether a topic went up or down. 'started' and
 * 'weak' share a rank: moving from "too few answers to judge" to "judged
 * weak" is not an improvement, and presenting it as one would be dishonest.
 */
const MASTERY_RANK: Record<MasteryLevel, number> = {
  untouched: 0,
  started: 1,
  weak: 1,
  learning: 2,
  strong: 3,
  mastered: 4,
};

export function masteryDirection(before: MasteryLevel, after: MasteryLevel): 'up' | 'down' | 'same' {
  const delta = MASTERY_RANK[after] - MASTERY_RANK[before];
  return delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
}

/** The Tashkent calendar day (YYYY-MM-DD) an instant falls on. */
export function progressDay(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const parts = dayFormatter.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * @deprecated Kept under its old name for existing callers (student.ts);
 * it now returns the Tashkent day like progressDay.
 */
export const utcDay = progressDay;

function addDays(day: string, delta: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + delta * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday (Uzbek week: Du, Se, Ch, Pa, Ju, Sh, Ya). */
export function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/**
 * The streak the student actually holds today. profiles.streak_days is only
 * rewritten on activity, so after a missed day it still shows the old run
 * until the next session; a streak whose last active day is before yesterday
 * is already broken.
 */
export function currentStreak(streakDays: number, lastActiveDate: string | null, today: string): number {
  if (!lastActiveDate) return 0;
  // `>=` rather than two equalities: a date after `today` can only come from
  // a writer already on a later calendar (the DB switched to Tashkent days
  // before this server did), and it is still a live streak.
  return lastActiveDate >= addDays(today, -1) ? streakDays : 0;
}

/** Longest run of consecutive active days in the history. */
export function longestStreak(activeDays: Iterable<string>): number {
  const sorted = [...new Set(activeDays)].sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of sorted) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

/**
 * The last seven days, oldest first, ending today. 'frozen' is part of the
 * contract for the design's streak-freeze state, but nothing emits it: there
 * is no streak-freeze mechanic in the product yet. Today is 'pending' until
 * the student has done something today, so it never shows as missed early.
 */
export function lastSevenDays(activeDays: Set<string>, today: string): StreakDay[] {
  const days: StreakDay[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const date = addDays(today, -offset);
    const state: StreakDayState = activeDays.has(date) ? 'done' : date === today ? 'pending' : 'missed';
    days.push({ date, weekday: weekdayIndex(date), state, isToday: date === today });
  }
  return days;
}

/** Monday..Sunday of the week containing `today`. */
export function currentWeekDays(today: string): string[] {
  const monday = addDays(today, -weekdayIndex(today));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export interface TimedActivity {
  at: string;
  seconds: number;
}

/**
 * Seconds of recorded study time per weekday of the current week. Only real,
 * already-bounded server timers are summed: practice answers
 * (practice_session_answers.time_spent_seconds, capped at 600 each) and
 * mock results (mock_exam_results.time_spent_seconds, server-bounded to the
 * attempt window). practice_sessions.time_spent_seconds is the sum of its own
 * answers, so adding it too would double count.
 */
export function weeklyTime(entries: TimedActivity[], today: string): WeeklyTimeDay[] {
  const week = currentWeekDays(today);
  const totals = new Map(week.map((day) => [day, 0]));
  for (const entry of entries) {
    const day = progressDay(entry.at);
    if (totals.has(day)) totals.set(day, (totals.get(day) ?? 0) + Math.max(0, entry.seconds || 0));
  }
  return week.map((date) => ({
    date,
    weekday: weekdayIndex(date),
    seconds: totals.get(date) ?? 0,
    isToday: date === today,
    isFuture: date > today,
  }));
}

export interface GradedActivity {
  at: string;
  correct: number;
  total: number;
}

export interface AccuracyTrendResult {
  points: AccuracyTrendPoint[];
  accuracy: number | null;
  previousAccuracy: number | null;
  change: number | null;
}

/**
 * 30 daily points ending today plus the change against the 30 days before.
 * A day without graded answers has accuracy null (a gap, not a zero).
 * `change` is in percentage points and null unless both windows have data.
 */
export function accuracyTrend(entries: GradedActivity[], today: string, windowDays = 30): AccuracyTrendResult {
  const start = addDays(today, -(windowDays - 1));
  const previousStart = addDays(start, -windowDays);
  const perDay = new Map<string, { correct: number; total: number }>();
  const previous = { correct: 0, total: 0 };
  const current = { correct: 0, total: 0 };
  for (const entry of entries) {
    if (entry.total <= 0) continue;
    const day = progressDay(entry.at);
    if (day > today || day < previousStart) continue;
    if (day < start) {
      previous.correct += entry.correct;
      previous.total += entry.total;
      continue;
    }
    current.correct += entry.correct;
    current.total += entry.total;
    const bucket = perDay.get(day) ?? { correct: 0, total: 0 };
    bucket.correct += entry.correct;
    bucket.total += entry.total;
    perDay.set(day, bucket);
  }
  const points: AccuracyTrendPoint[] = Array.from({ length: windowDays }, (_, i) => {
    const date = addDays(start, i);
    const bucket = perDay.get(date);
    return {
      date,
      accuracy: bucket && bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : null,
      answered: bucket?.total ?? 0,
    };
  });
  const accuracy = current.total > 0 ? Math.round((current.correct / current.total) * 100) : null;
  const previousAccuracy = previous.total > 0 ? Math.round((previous.correct / previous.total) * 100) : null;
  return {
    points,
    accuracy,
    previousAccuracy,
    change: accuracy !== null && previousAccuracy !== null ? accuracy - previousAccuracy : null,
  };
}

/** Whole days from `today` to `examDate` (0 on the day, negative once past). */
export function daysUntil(examDate: string, today: string): number {
  return Math.round((new Date(`${examDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / DAY_MS);
}

/** Share of the preparation window already elapsed, 0..1; null without an exam date. */
export function preparationProgress(startDate: string, examDate: string | null, today: string): number | null {
  if (!examDate) return null;
  const total = daysUntil(examDate, startDate);
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, daysUntil(today, startDate) / total));
}

// ---------------------------------------------------------------------------
// Sequential mock series
// ---------------------------------------------------------------------------

/**
 * The numbered standard mathematics mock papers are the ids
 * `mock_math_<N>` with no center (the existing convention: `mock_math_1`).
 * Only those form a sequential series; every other mock (B2B, other
 * subjects, custom) is never locked.
 */
const SEQUENTIAL_MOCK_ID = /^mock_math_(\d+)$/;

export function sequentialMockNumber(mock: { id: string; center_id: string | null; subject_id: string | null }): number | null {
  if (mock.center_id || mock.subject_id !== 'mathematics') return null;
  const match = SEQUENTIAL_MOCK_ID.exec(mock.id);
  return match ? Number(match[1]) : null;
}

/**
 * Mock N+1 unlocks once mock N (the previous paper that exists in the
 * series) has a completed result. The first paper is always open. Returns
 * the id of the paper that must be completed first, or null when open.
 */
export function mockUnlockBlocker(
  mockId: string,
  series: { id: string; number: number }[],
  completedMockIds: Set<string>
): string | null {
  const ordered = [...series].sort((a, b) => a.number - b.number);
  const index = ordered.findIndex((m) => m.id === mockId);
  if (index <= 0) return null;
  const previous = ordered[index - 1];
  return completedMockIds.has(previous.id) ? null : previous.id;
}
