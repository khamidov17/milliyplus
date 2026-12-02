/**
 * Hooks for the Registon redesign widgets. Each returns `undefined` until
 * real data has loaded (and stays `undefined` on error), so a component that
 * takes the value as an optional prop simply keeps its own fallback.
 */
import { useEffect, useRef, useState } from 'react';
import type { DashboardData, MockProgressResponse, PracticeMasteryChange, SkillRecommendation, SubjectId } from '../types';
import type { HomeDashboardData } from '../components/dashboard/HomeCards';
import type { MockStatusMap } from '../components/MockExams/mockStatus';
import type { CourseChallengeUnitResult } from '../components/CourseChallenge';
import type { PracticeMasteryChange as FinishViewMasteryChange } from '../components/Practice/PracticeFinishView';
import type { TopicMasteryLevels } from '../pages/Lessons/bankTypes';
import {
  cached,
  fetchDashboard,
  fetchMockProgress,
  fetchSkillRecommendation,
  fetchTopicStats,
  getMasteryChange,
  subscribeRegistonData,
  toCourseChallengeUnits,
  toFinishViewMasteryChanges,
  toHomeDashboardData,
  toMockStatusMap,
  toTopicMasteryLevels,
} from '../lib/registonApi';

/** Loads `key` through the shared cache, and reloads it whenever invalidateRegistonData() runs. */
function useCachedResource<T>(key: string | null, load: () => Promise<T>): T | undefined {
  const [state, setState] = useState<{ key: string; value: T } | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => subscribeRegistonData(() => setVersion((v) => v + 1)), []);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    cached(key, () => loadRef.current())
      .then((value) => {
        if (alive) setState({ key, value });
      })
      .catch((err) => console.error(`Failed to load ${key}`, err));
    return () => {
      alive = false;
    };
  }, [key, version]);

  return state && state.key === key ? state.value : undefined;
}

/** Raw GET /api/dashboard (DashboardData). */
export function useDashboardData(enabled = true): DashboardData | undefined {
  return useCachedResource(enabled ? 'dashboard' : null, fetchDashboard);
}

/** `<Dashboard home={useHomeDashboard()} />` */
export function useHomeDashboard(enabled = true): HomeDashboardData | undefined {
  const data = useDashboardData(enabled);
  return data ? toHomeDashboardData(data) : undefined;
}

/** Pending wrong questions (enrolled subjects), for the "Xatolarim" nav badge. Shares the dashboard request. */
export function useWrongQuestionCount(enabled = true): number | undefined {
  return useDashboardData(enabled)?.wrongQuestionsCount;
}

/** Raw GET /api/mock-exams/progress. */
export function useMockProgress(enabled = true): MockProgressResponse | undefined {
  return useCachedResource(enabled ? 'mock-progress' : null, fetchMockProgress);
}

/** `<MockExamsContainer mockStatuses={useMockStatuses()} />` — keyed by mock id, all visible mocks. */
export function useMockStatuses(enabled = true): MockStatusMap | undefined {
  const progress = useMockProgress(enabled);
  return progress ? toMockStatusMap(progress) : undefined;
}

/** Recommended next skill (weakest topic, else the next untouched one in curriculum order). */
export function useSkillRecommendation(subjectId?: SubjectId, enabled = true): SkillRecommendation | null | undefined {
  return useCachedResource(enabled ? `skill-rec:${subjectId ?? '*'}` : null, () => fetchSkillRecommendation(subjectId));
}

/** `<PracticeSetup topicMastery={useTopicMasteryLevels(subjectId)} />` */
export function useTopicMasteryLevels(subjectId?: SubjectId, enabled = true): TopicMasteryLevels | undefined {
  const stats = useCachedResource(enabled ? `topic-stats:${subjectId ?? '*'}` : null, () => fetchTopicStats(subjectId));
  return stats ? toTopicMasteryLevels(stats.items) : undefined;
}

/** Mastery before/after for a finished session (primed from the finish response, else fetched). */
export function usePracticeMasteryChange(sessionId: string | null | undefined, enabled = true): PracticeMasteryChange | undefined {
  const [state, setState] = useState<{ id: string; value: PracticeMasteryChange } | undefined>(undefined);
  useEffect(() => {
    if (!sessionId || !enabled) return;
    let alive = true;
    getMasteryChange(sessionId)
      .then((value) => {
        if (alive) setState({ id: sessionId, value });
      })
      .catch((err) => console.error('Failed to load mastery change', err));
    return () => {
      alive = false;
    };
  }, [sessionId, enabled]);
  return state && state.id === sessionId ? state.value : undefined;
}

/** `<PracticeFinishView masteryChanges={...}>` via PracticeContainer. */
export function useFinishViewMasteryChanges(sessionId: string | null | undefined, enabled = true): FinishViewMasteryChange[] | undefined {
  const change = usePracticeMasteryChange(sessionId, enabled);
  return change ? toFinishViewMasteryChanges(change) : undefined;
}

/** `<CourseChallengeResult units={...}>` for a finished Course Challenge session. */
export function useCourseChallengeUnits(sessionId: string | null | undefined, enabled = true): CourseChallengeUnitResult[] | undefined {
  const change = usePracticeMasteryChange(sessionId, enabled);
  return change ? toCourseChallengeUnits(change) : undefined;
}
