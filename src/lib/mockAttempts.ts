import { api, ApiError } from './api';

export type CloseMockAttemptOutcome =
  | { status: 'closed'; kind: 'reset' | 'forfeited' }
  | { status: 'not_found' }
  | { status: 'in_progress'; expiresAt: string | null }
  | { status: 'completed'; resultId: string | null }
  | { status: 'failed' };

/**
 * DELETE /api/mock-exams/:mockId/attempts/:attemptId — `forfeit` is required
 * only to close an attempt whose clock is still running; an already-expired
 * one closes without it.
 */
export async function closeMockAttempt(
  mockId: string,
  attemptId: string,
  options: { forfeit?: boolean } = {}
): Promise<CloseMockAttemptOutcome> {
  try {
    const res = await api.delete<{ status: 'reset' | 'forfeited'; attemptId: string }>(
      `/api/mock-exams/${mockId}/attempts/${attemptId}`,
      options.forfeit ? { forfeit: true } : undefined
    );
    return { status: 'closed', kind: res?.status === 'forfeited' ? 'forfeited' : 'reset' };
  } catch (err) {
    if (!(err instanceof ApiError)) return { status: 'failed' };
    if (err.code === 'mock_attempt_not_found') return { status: 'not_found' };
    if (err.code === 'mock_attempt_in_progress') {
      return { status: 'in_progress', expiresAt: typeof err.body?.expiresAt === 'string' ? err.body.expiresAt : null };
    }
    if (err.code === 'mock_attempt_completed') {
      return { status: 'completed', resultId: typeof err.body?.resultId === 'string' ? err.body.resultId : null };
    }
    return { status: 'failed' };
  }
}

/** "12 daqiqa" / "45 soniya" — remaining time on a still-running attempt. */
export function formatRemaining(expiresAt: string | null): string {
  if (!expiresAt) return '';
  const seconds = Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000));
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} daqiqa`;
  return `${seconds} soniya`;
}
