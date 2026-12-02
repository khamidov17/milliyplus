import React, { useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { api, ApiError } from '../../../lib/api';

/**
 * Every field is optional on purpose: the Gemini path enforces a response
 * schema but the OpenAI path only guarantees valid JSON, so the shape differs
 * between deployments and the panel must render whatever actually arrived.
 */
export interface WritingEvaluation {
  overallBand?: string;
  totalScore?: number;
  maxScore?: number;
  summary?: string;
  criteria?: Record<string, { score?: number; feedback?: string }>;
  suggestions?: Array<{ originalText?: string; suggestedFix?: string; explanation?: string }>;
}

export interface WritingEvaluationRequest {
  taskType?: string;
  promptText?: string;
  instructions?: string;
  rubric?: string;
  minWords?: number;
  maxWords?: number;
  studentEssay: string;
}

const MIN_WORDS_TO_EVALUATE = 10;

const asText = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined);
const asNumber = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

function normalise(raw: unknown): WritingEvaluation {
  const source = (raw ?? {}) as Record<string, unknown>;
  const criteriaSource = (source.criteria ?? {}) as Record<string, unknown>;
  const criteria: WritingEvaluation['criteria'] = {};
  for (const [key, value] of Object.entries(criteriaSource)) {
    const item = (value ?? {}) as Record<string, unknown>;
    const entry = { score: asNumber(item.score), feedback: asText(item.feedback) };
    if (entry.score !== undefined || entry.feedback) criteria[key] = entry;
  }
  const suggestions = Array.isArray(source.suggestions)
    ? source.suggestions
        .map((value) => {
          const item = (value ?? {}) as Record<string, unknown>;
          return { originalText: asText(item.originalText), suggestedFix: asText(item.suggestedFix), explanation: asText(item.explanation) };
        })
        .filter((item) => item.suggestedFix || item.explanation)
    : undefined;
  return {
    overallBand: asText(source.overallBand),
    totalScore: asNumber(source.totalScore),
    maxScore: asNumber(source.maxScore),
    summary: asText(source.summary),
    criteria: Object.keys(criteria).length ? criteria : undefined,
    suggestions: suggestions?.length ? suggestions : undefined,
  };
}

export const WritingFeedbackPanel: React.FC<{
  request: () => WritingEvaluationRequest;
  wordCount: number;
  /** Resets the panel whenever the underlying task changes. */
  taskKey: string;
  className?: string;
}> = ({ request, wordCount, taskKey, className = '' }) => {
  const [evaluatedKey, setEvaluatedKey] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluation, setEvaluation] = useState<WritingEvaluation | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);

  if (evaluatedKey !== taskKey && (evaluation || error || unavailable)) {
    setEvaluation(null);
    setError('');
    setUnavailable(false);
  }

  const handleEvaluate = async () => {
    if (isEvaluating || wordCount < MIN_WORDS_TO_EVALUATE) return;
    setIsEvaluating(true);
    setEvaluation(null);
    setError('');
    setUnavailable(false);
    setEvaluatedKey(taskKey);
    try {
      const result = await api.post<unknown>('/api/evaluate-writing', request());
      setEvaluation(normalise(result));
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setUnavailable(true);
      } else if (err instanceof ApiError && err.status === 429) {
        setError("Juda ko‘p so‘rov yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.");
      } else {
        console.error('Failed to evaluate writing response:', err);
        setError('AI fikr-mulohazasini hozir yuklab bo‘lmadi. Javobingiz saqlanib qoldi; keyinroq qayta urinib ko‘ring.');
      }
    } finally {
      setIsEvaluating(false);
    }
  };

  const hasContent = Boolean(
    evaluation && (evaluation.overallBand || evaluation.totalScore !== undefined || evaluation.summary || evaluation.criteria || evaluation.suggestions)
  );

  return (
    <div className={`rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-gray-900 dark:text-white">AI fikr-mulohazasi</h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Mashq uchun izoh beradi; rasmiy CEFR natijasi yoki sertifikat balli emas.</p>
        </div>
        <button
          type="button"
          onClick={handleEvaluate}
          disabled={isEvaluating || wordCount < MIN_WORDS_TO_EVALUATE}
          className="flex h-10 items-center gap-2 rounded-xl bg-brand-700 px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isEvaluating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {isEvaluating ? 'Tahlil qilinmoqda…' : evaluation || unavailable || error ? 'Qayta tahlil qilish' : 'Tahlil qilish'}
        </button>
      </div>

      {wordCount < MIN_WORDS_TO_EVALUATE && (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Tahlil uchun kamida {MIN_WORDS_TO_EVALUATE} so‘z yozing.</p>
      )}

      {unavailable && (
        <p className="mt-3 rounded-xl bg-gray-50 p-3 text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
          AI fikr-mulohazasi bu platformada hozircha yoqilmagan. Javobingiz saqlandi va baholanishiga ta’sir qilmaydi.
        </p>
      )}

      {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{error}</p>}

      {evaluation && !hasContent && (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Tahlil qaytdi, ammo o‘qiladigan izoh kelmadi. Qayta urinib ko‘ring.</p>
      )}

      {hasContent && evaluation && (
        <div className="mt-4 space-y-4 text-sm">
          {(evaluation.overallBand || evaluation.totalScore !== undefined) && (
            <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
              <p className="font-bold text-gray-900 dark:text-white">Taxminiy tahlil: {evaluation.overallBand ?? '—'}</p>
              {evaluation.totalScore !== undefined && (
                <p className="text-xs text-gray-500 dark:text-gray-400">{evaluation.totalScore}{evaluation.maxScore !== undefined ? ` / ${evaluation.maxScore}` : ''}</p>
              )}
            </div>
          )}
          {evaluation.summary && <p className="text-gray-700 dark:text-gray-200">{evaluation.summary}</p>}
          {evaluation.criteria && Object.entries(evaluation.criteria).map(([key, item]) => (
            <div key={key} className="border-t border-gray-200 pt-3 dark:border-gray-800">
              <p className="font-semibold text-gray-900 dark:text-white">{key.replace(/([A-Z])/g, ' $1').trim()}</p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
                {item.feedback ?? 'Izoh berilmadi'}{item.score !== undefined ? ` (${item.score})` : ''}
              </p>
            </div>
          ))}
          {evaluation.suggestions && (
            <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
              <p className="font-semibold text-gray-900 dark:text-white">Takliflar</p>
              <ul className="mt-2 list-disc space-y-2 pl-4 text-xs text-gray-600 dark:text-gray-300">
                {evaluation.suggestions.map((item, index) => (
                  <li key={`${item.originalText ?? 'suggestion'}-${index}`}>
                    {item.suggestedFix ?? item.explanation}
                    {item.suggestedFix && item.explanation && <span className="block text-gray-500 dark:text-gray-400">{item.explanation}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
