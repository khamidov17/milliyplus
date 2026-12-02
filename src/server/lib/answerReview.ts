export interface PracticeAnswerEvidence {
  question_id: string;
  selected_option_id: string | null;
  answer_text: string | null;
  /** Bilmayman: an explicit give-up counts as answered, so its key may be reviewed. */
  dont_know?: boolean;
}

export interface MockAnswerEvidence {
  question_ids: string[];
  user_answers: Record<string, unknown> | null;
}

const OPTION_IDS = new Set(['A', 'B', 'C', 'D']);

export function hasSubmittedPracticeAnswer(answer: PracticeAnswerEvidence): boolean {
  return answer.selected_option_id !== null || Boolean(answer.answer_text?.trim()) || answer.dont_know === true;
}

/** An open-answer mock submission: `{ text }` or `{ subParts: { [id]: text } }`. */
function hasSubmittedMockOpenAnswer(answer: unknown): boolean {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false;
  const { text, subParts } = answer as { text?: unknown; subParts?: unknown };
  if (typeof text === 'string' && text.trim()) return true;
  if (!subParts || typeof subParts !== 'object' || Array.isArray(subParts)) return false;
  return Object.values(subParts as Record<string, unknown>).some((value) => typeof value === 'string' && value.trim());
}

export function answeredQuestionIds(
  practiceAnswers: PracticeAnswerEvidence[],
  mockResults: MockAnswerEvidence[]
): Set<string> {
  const ids = new Set<string>();
  for (const answer of practiceAnswers) {
    if (hasSubmittedPracticeAnswer(answer)) ids.add(answer.question_id);
  }
  for (const result of mockResults) {
    for (const questionId of result.question_ids ?? []) {
      const answer = result.user_answers?.[questionId];
      if (typeof answer === 'string' && OPTION_IDS.has(answer)) ids.add(questionId);
      else if (hasSubmittedMockOpenAnswer(answer)) ids.add(questionId);
    }
  }
  return ids;
}
