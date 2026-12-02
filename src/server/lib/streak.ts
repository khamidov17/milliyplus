/**
 * Real streak + daily-goal-progress bookkeeping. Ported logic (the original
 * frontend prototype's `finishActivePracticeSession` incremented
 * `todayQuestionsSolved` unconditionally, forever, and `streakDays` was never
 * touched anywhere — a static seeded number). Both are now derived from
 * `profiles.last_active_date` compared to "today":
 *
 *   - same day as last_active_date -> just add today's count, streak unchanged
 *   - exactly one day after last_active_date -> streak continues (+1), counter resets
 *   - any bigger gap (or first-ever activity) -> streak resets to 1, counter resets
 *
 * Dates are Asia/Tashkent calendar days (progressDay), the same calendar
 * the finish_practice_session / complete_mock_result RPCs write
 * `profiles.last_active_date` in.
 */
import { progressDay } from './progress';

export interface DailyActivityProfile {
  streak_days: number;
  last_active_date: string; // YYYY-MM-DD
  today_questions_solved: number;
}

export interface DailyActivityUpdate {
  streak_days: number;
  last_active_date: string;
  today_questions_solved: number;
}

function isExactlyOneDayAfter(earlier: string, later: string): boolean {
  const a = new Date(`${earlier}T00:00:00Z`).getTime();
  const b = new Date(`${later}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return Math.round((b - a) / 86_400_000) === 1;
}

/**
 * `questionsSolvedNow` is the count to add to today's tally for THIS event
 * (e.g. a finished practice session's question count). Pass 0 for an event
 * that should count as daily activity for streak purposes without
 * contributing to the practice-question daily-goal counter (e.g. finishing
 * a mock exam).
 */
export function applyDailyActivity(profile: DailyActivityProfile, questionsSolvedNow: number): DailyActivityUpdate {
  const today = progressDay(new Date());

  if (profile.last_active_date === today) {
    // profiles.last_active_date defaults to current_date at row creation
    // (signup), before any activity — streak_days is still 0 at that point.
    // The Math.max bootstraps a brand-new same-day user to 1 instead of
    // leaving their very first practice session at streak 0.
    return {
      streak_days: Math.max(profile.streak_days, 1),
      last_active_date: today,
      today_questions_solved: profile.today_questions_solved + questionsSolvedNow,
    };
  }

  const continuesStreak = isExactlyOneDayAfter(profile.last_active_date, today);
  return {
    streak_days: continuesStreak ? profile.streak_days + 1 : 1,
    last_active_date: today,
    today_questions_solved: questionsSolvedNow,
  };
}
