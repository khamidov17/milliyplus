import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Loader2, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { api } from '../../lib/api';
import { realExplanation } from '../../lib/questionExplanation';
import type { Question, SubjectId } from '../../types';
import { QuestionStem } from '../QuestionStem';

/** Questions the practice start route serves per wrong_questions session (same as Dashboard/Profile). */
const RETRY_SESSION_SIZE = 10;

async function loadQuestionsByIds(ids: string[]): Promise<Question[]> {
  const uniqueIds = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let index = 0; index < uniqueIds.length; index += 300) chunks.push(uniqueIds.slice(index, index + 300));
  const responses = await Promise.all(chunks.map((chunk) => api.post<{ items: Question[] }>('/api/questions/by-ids', { ids: chunk })));
  return responses.flatMap((response) => response.items);
}

/** "Xatolarim": every saved wrong answer, grouped by subject, with one button into the wrong_questions practice mode. */
export const Mistakes: React.FC = () => {
  const { wrongQuestionIds, userProfile, startPracticeSession, getSubjectInfo, getTopicName } = useApp();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [closedSubjects, setClosedSubjects] = useState<Set<SubjectId>>(new Set());

  const idsKey = wrongQuestionIds.join('|');
  useEffect(() => {
    let cancelled = false;
    if (wrongQuestionIds.length === 0) {
      setQuestions([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    loadQuestionsByIds(wrongQuestionIds)
      .then((items) => {
        if (cancelled) return;
        const byId = new Map(items.map((question) => [question.id, question]));
        setQuestions(wrongQuestionIds.map((id) => byId.get(id)).filter((question): question is Question => Boolean(question)));
      })
      .catch((err) => {
        console.error('Failed to load wrong questions', err);
        if (!cancelled) setError("Savollarni yuklab bo'lmadi. Qayta urinib ko'ring.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // The key stands for the id set; the array identity changes on every optimistic update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, reloadKey]);

  // Only subjects the student still studies: the wrong_questions session
  // (and the nav badge) leave the rest out too.
  const enrolled = useMemo(() => new Set(userProfile.enrolledSubjects ?? []), [userProfile.enrolledSubjects]);
  const groups = useMemo(() => {
    const bySubject = new Map<SubjectId, Question[]>();
    for (const question of questions) {
      if (enrolled.size > 0 && !enrolled.has(question.subjectId)) continue;
      const list = bySubject.get(question.subjectId) ?? [];
      list.push(question);
      bySubject.set(question.subjectId, list);
    }
    return [...bySubject.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [questions, enrolled]);
  const total = groups.reduce((sum, [, list]) => sum + list.length, 0);

  // The start route requires an enrolled subject; the session itself draws
  // from every enrolled subject's saved mistakes.
  const sessionSubject: SubjectId | undefined = enrolled.has(userProfile.targetSubject)
    ? userProfile.targetSubject
    : groups[0]?.[0] ?? userProfile.enrolledSubjects?.[0];
  const retryCount = Math.min(RETRY_SESSION_SIZE, total);
  const startRetry = () => {
    if (!sessionSubject || retryCount === 0) return;
    startPracticeSession(sessionSubject, 'all', 'mixed', retryCount, 'wrong_questions');
  };

  const toggleSubject = (subjectId: SubjectId) =>
    setClosedSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(subjectId)) next.delete(subjectId);
      else next.add(subjectId);
      return next;
    });

  const card = 'neu-raised rounded-[24px] dark:border dark:border-gray-800 dark:bg-gray-900';

  return (
    <div className="mx-auto w-full max-w-[1000px] space-y-6 pb-16 animate-fade-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-brand-900 sm:text-[32px] dark:text-white/90">Xatolarim</h1>
          <p className="text-[15px] text-gray-500 dark:text-gray-400">
            Noto‘g‘ri javob bergan har bir savolingiz shu yerda saqlanadi. To‘g‘ri yechganingizda ro‘yxatdan chiqadi.
          </p>
        </div>
        {retryCount > 0 && (
          <button
            type="button"
            onClick={startRetry}
            className="flex h-[52px] shrink-0 items-center gap-2 rounded-xl bg-brand-500 px-6 font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Qayta yechish
          </button>
        )}
      </div>

      {loading && questions.length === 0 ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-brand-500" /></div>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-error-200 bg-error-50 p-4 text-sm text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="font-semibold underline">Qayta urinish</button>
        </div>
      ) : total === 0 ? (
        <div className="neu-inset rounded-[24px] p-10 text-center text-gray-500 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
          <CheckCircle2 className="mx-auto mb-3 h-9 w-9 text-success-500" aria-hidden="true" />
          <p className="text-[15px] font-semibold text-gray-900 dark:text-white/90">Hozircha xatolar yo‘q</p>
          <p className="mt-1 text-sm">Noto‘g‘ri javob bergan savollaringiz shu yerda paydo bo‘ladi.</p>
        </div>
      ) : (
        <div className="space-y-3">
            {groups.map(([subjectId, list]) => {
              const isOpen = !closedSubjects.has(subjectId) || groups.length === 1;
              return (
                <section key={subjectId} className={card}>
                  <button
                    type="button"
                    onClick={() => toggleSubject(subjectId)}
                    aria-expanded={isOpen}
                    disabled={groups.length === 1}
                    className="flex w-full items-center justify-between gap-3 rounded-[24px] px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 sm:px-6"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="truncate font-display text-[17px] font-semibold tracking-[-0.01em] text-brand-900 dark:text-white/90">{getSubjectInfo(subjectId).name}</span>
                      <span className="flex h-[22px] min-w-[26px] items-center justify-center rounded-full neu-inset-sm px-1.5 text-[13px] font-bold text-error-700 dark:bg-error-500/15 dark:text-error-400">{list.length}</span>
                    </span>
                    {groups.length > 1 && (
                      <ChevronDown className={`h-5 w-5 shrink-0 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    )}
                  </button>
                  {isOpen && (
                    <ul className="px-5 pb-2 sm:px-6 dark:border-t dark:border-gray-800">
                      {list.map((q) => {
                        const explanation = realExplanation(q.explanation);
                        return (
                          <li key={q.id} className="space-y-2 py-5 first:pt-1 dark:border-t dark:border-gray-800 dark:first:border-t-0">
                            <p className="text-[13px] font-semibold text-brand-500 dark:text-brand-400">{q.subtopic || getTopicName(q.topicId)}</p>
                            <QuestionStem text={q.questionText} className="text-[15px] font-medium leading-relaxed text-gray-900 dark:text-white/90" />
                            {explanation && (
                              <p className="neu-inset-sm rounded-2xl p-3.5 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                                <span className="font-semibold text-brand-500 dark:text-brand-400">Izoh: </span>{explanation}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
        </div>
      )}
    </div>
  );
};
