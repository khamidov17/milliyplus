/**
 * Maslahat (hint) for a practice question without handing out its key.
 *
 * Order: the authored `formula_hint`, otherwise the opening of the
 * explanation, but only if that opening provably does not state the answer.
 * Explanations are written to justify the key, so anything that names the
 * correct option, quotes its text or an accepted open answer, or announces
 * "the answer is ..." is dropped and no hint is returned rather than risking
 * a leak. Deliberately conservative: a short numeric key (e.g. "4") rejects
 * any explanation containing that number.
 */

export type HintSource = 'formula_hint' | 'explanation';

export interface HintQuestionRow {
  formula_hint: string | null;
  explanation: string | null;
  correct_option_id: string | null;
  options: unknown;
  is_open_question: boolean;
  sub_parts: unknown;
  authoring_context: unknown;
}

const MAX_HINT_LENGTH = 240;

const ANSWER_ANNOUNCEMENT = [
  /to['‘’`ʻʼ]?g['‘’`ʻʼ]?ri\s+javob/i,
  /javob\s*[:=：]/i,
  /javobi\s/i,
  /\banswer\s*(is|:|=)/i,
  /\bcorrect\s+(option|answer)/i,
  /правильн/i,
  /ответ/i,
  /\(\s*[A-D]\s*\)/,
  /(^|\s)[A-D]\s*\)/,
  /\bvariant\s*[A-D]\b/i,
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '').replace(/[.,;:!?'"`«»]/g, '');
}

function answerStrings(row: HintQuestionRow): string[] {
  const out: string[] = [];
  if (!row.is_open_question && row.correct_option_id && Array.isArray(row.options)) {
    const option = (row.options as { id?: unknown; text?: unknown }[]).find((o) => o?.id === row.correct_option_id);
    if (option && typeof option.text === 'string') out.push(option.text);
  }
  const context = row.authoring_context && typeof row.authoring_context === 'object'
    ? (row.authoring_context as { acceptedAnswers?: unknown })
    : null;
  if (Array.isArray(context?.acceptedAnswers)) {
    for (const answer of context.acceptedAnswers) if (typeof answer === 'string') out.push(answer);
  }
  if (Array.isArray(row.sub_parts)) {
    for (const part of row.sub_parts as { correctAnswers?: unknown }[]) {
      if (Array.isArray(part?.correctAnswers)) {
        for (const answer of part.correctAnswers) if (typeof answer === 'string') out.push(answer);
      }
    }
  }
  return out.map(normalize).filter(Boolean);
}

function firstSentences(text: string): string {
  const trimmed = text.trim();
  const match = /^(.+?[.!?])(\s|$)/s.exec(trimmed);
  const sentence = (match ? match[1] : trimmed).trim();
  return sentence.length > MAX_HINT_LENGTH ? `${sentence.slice(0, MAX_HINT_LENGTH - 1).trimEnd()}…` : sentence;
}

export function explanationHint(row: HintQuestionRow): string | null {
  const explanation = row.explanation?.trim();
  if (!explanation) return null;
  const candidate = firstSentences(explanation);
  if (candidate.length < 12) return null;
  if (ANSWER_ANNOUNCEMENT.some((pattern) => pattern.test(candidate))) return null;
  const normalizedCandidate = normalize(candidate);
  if (answerStrings(row).some((answer) => normalizedCandidate.includes(answer))) return null;
  return candidate;
}

export function questionHint(row: HintQuestionRow): { hint: string | null; source: HintSource | null } {
  const formula = row.formula_hint?.trim();
  if (formula) return { hint: formula, source: 'formula_hint' };
  const fromExplanation = explanationHint(row);
  if (fromExplanation) return { hint: fromExplanation, source: 'explanation' };
  return { hint: null, source: null };
}
