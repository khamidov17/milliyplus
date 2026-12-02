import React, { useEffect } from 'react';
import { Check, X, Minus, Clock, ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { PracticeSessionState } from '../../types';
import { MathText } from '../MathText';
import { QuestionStem } from '../QuestionStem';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

interface PracticeSessionReviewProps {
  session: PracticeSessionState;
  onBack: () => void;
  backLabel?: string;
  /** Scrolls this question's card into view on open ("Yechimni ko'rish" on the result screen). */
  focusQuestionId?: string;
}

/**
 * Full per-question breakdown for a completed session — used both right
 * after finishing (PracticeFinishView) and from the History page, where it
 * must render in place without touching activeTab/activePracticeSession (a
 * History "review" that navigated into Question Bank was the reported bug).
 */
export const PracticeSessionReview: React.FC<PracticeSessionReviewProps> = ({
  session,
  onBack,
  backLabel = 'Natijalarga qaytish',
  focusQuestionId
}) => {
  const { getSubjectInfo } = useApp();

  useEffect(() => {
    if (!focusQuestionId) return;
    document.getElementById(`review-q-${focusQuestionId}`)?.scrollIntoView({ block: 'start' });
  }, [focusQuestionId]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-16 animate-fade-in">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex h-11 items-center gap-2 rounded-2xl neu-raised-sm px-4 text-sm font-semibold text-gray-900 transition hover:text-brand-700 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-gray-800 dark:hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" /> {backLabel}
      </button>
      <h3 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Barcha savollar ({session.questions.length})</h3>

      <div className="space-y-4">
        {session.questions.map((q, idx) => {
          const answer = session.answers[q.id];
          const subjectInfo = getSubjectInfo(q.subjectId);
          const topicName = subjectInfo.topics.find((t) => t.id === q.topicId)?.name ?? q.topicId;

          return (
            <div
              key={q.id}
              id={`review-q-${q.id}`}
              className={`scroll-mt-24 space-y-3 rounded-[24px] border-2 neu-raised-sm p-5 dark:bg-gray-900 ${q.id === focusQuestionId ? 'border-brand-500' : 'border-transparent dark:border-gray-800'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-display font-semibold text-brand-900 dark:text-brand-300">{idx + 1}-savol</span> · {subjectInfo.name} · {q.subtopic || topicName}
                </span>
                <div className="flex shrink-0 items-center gap-3">
                  {answer && (
                    <span className="flex items-center gap-1 text-xs font-semibold text-gray-500 dark:text-gray-400">
                      <Clock className="h-3.5 w-3.5" /> {formatDuration(answer.timeSpentSeconds)}
                    </span>
                  )}
                  {!answer ? (
                    <span className="flex items-center gap-1 rounded-full neu-inset-sm px-2.5 py-0.5 text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                      <Minus className="h-3.5 w-3.5" /> O'tkazib yuborilgan
                    </span>
                  ) : q.authoringContext?.module === 'writing' ? (
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">Yozma javob saqlangan · baholanmagan</span>
                  ) : answer.isCorrect ? (
                    <span className="flex items-center gap-1 rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-300">
                      <Check className="h-3.5 w-3.5" strokeWidth={3} /> To'g'ri
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 rounded-full bg-error-50 px-2.5 py-0.5 text-xs font-semibold text-error-700 dark:bg-error-500/15 dark:text-error-300">
                      <X className="h-3.5 w-3.5" strokeWidth={3} /> Noto'g'ri
                    </span>
                  )}
                </div>
              </div>

              <QuestionStem text={q.questionText} className="text-base leading-relaxed text-gray-900 dark:text-white/90" />

              {answer?.answerText && <p className="whitespace-pre-wrap rounded-2xl neu-inset-sm p-3.5 text-sm dark:bg-gray-800">{answer.answerText}</p>}
              <div className="space-y-2">
                {q.options.map((option) => {
                  const isCorrectOption = option.id === q.correctOptionId;
                  const isSelected = answer?.selectedOptionId === option.id;
                  const isWrongPick = isSelected && !isCorrectOption;
                  const row = isCorrectOption
                    ? 'neu-inset-sm border-2 border-success-500 bg-success-50 dark:bg-success-500/15'
                    : isWrongPick
                    ? 'neu-inset-sm border-2 border-error-500 bg-error-50 dark:bg-error-500/15'
                    : 'border-2 border-transparent text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400';
                  const chip = isCorrectOption
                    ? 'bg-success-500 text-white'
                    : isWrongPick
                    ? 'bg-error-500 text-white'
                    : 'neu-inset-sm text-gray-900 dark:bg-gray-800 dark:text-white/90';
                  return (
                    <div key={option.id} className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2 text-sm ${row}`}>
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${chip}`}>
                        {isCorrectOption ? <Check className="h-4 w-4" strokeWidth={3} aria-label="To'g'ri javob" /> : isWrongPick ? <X className="h-4 w-4" strokeWidth={3} aria-label="Sizning javobingiz" /> : option.id}
                      </span>
                      <span className="min-w-0 flex-1 text-gray-900 dark:text-white/90"><MathText text={option.text} /></span>
                      {isCorrectOption && <span className="hidden shrink-0 text-xs font-semibold text-success-700 dark:text-success-300 sm:inline">To'g'ri javob</span>}
                      {isWrongPick && <span className="hidden shrink-0 text-xs font-semibold text-error-700 dark:text-error-300 sm:inline">Siz tanladingiz</span>}
                    </div>
                  );
                })}
              </div>
              {q.explanation && (
                <div className="whitespace-pre-line rounded-2xl neu-inset-sm p-3.5 text-sm leading-relaxed text-gray-900 dark:bg-gray-800 dark:text-white/90">
                  <span className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">Yechim</span>
                  <MathText text={q.explanation} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
