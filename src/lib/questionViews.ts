import { api } from './api';

const VIEW_THROTTLE_MS = 3 * 60 * 60 * 1000; // 3 hours
const STORAGE_PREFIX = 'dtm_qview_';

/**
 * Logs that a question was viewed — throttled to once per ~3h per question
 * per browser (localStorage), not once per open. A hit here is a single
 * insert (see POST /api/questions/:id/view + migration
 * 0028_question_view_events.sql); the throttle is what keeps that from
 * firing on every single render/open at scale, not the server.
 */
export function logQuestionView(questionId: string): void {
  const key = `${STORAGE_PREFIX}${questionId}`;
  const last = Number(localStorage.getItem(key) ?? 0);
  const now = Date.now();
  if (now - last < VIEW_THROTTLE_MS) return;
  localStorage.setItem(key, String(now));
  // Fire-and-forget — a failed view log is never worth surfacing to the student.
  api.post(`/api/questions/${questionId}/view`).catch(() => {});
}
