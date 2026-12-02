import type { MockExamResult } from '../../types';

export type MockGrade = MockExamResult['grade'];

/** Per-mock card state for the mock list. Keyed by MockExamDefinition.id in MockStatusMap. */
export type MockCardStatus =
  | {
      state: 'locked';
      /** 1-based position in the unlock sequence; falls back to list order. */
      order?: number;
      /** The mock that must be finished first. Used for the "Mock N dan keyin ochiladi" line. */
      unlocksAfterMockId?: string;
    }
  | {
      state: 'available';
      order?: number;
      /** An unexpired attempt is open: starting resumes it (same timer, saved answers). */
      inProgress?: boolean;
    }
  | {
      state: 'done';
      order?: number;
      grade: MockGrade;
      /** Latest result for this mock; opens MockExamResultView when it is in mockResults. */
      resultId?: string;
      score?: number;
      maxScore?: number;
      percentage?: number;
      completedAt?: string;
    };

export type MockStatusMap = Record<string, MockCardStatus>;
