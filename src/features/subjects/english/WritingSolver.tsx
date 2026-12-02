import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import type { Question } from '../../../types';
import { WritingFeedbackPanel } from './WritingFeedbackPanel';

interface WritingSolverProps {
  questions?: Question[];
  drafts?: Record<string, string>;
  onDraftChange?: (questionId: string, value: string) => void;
  submitted?: boolean;
}

const countWords = (value: string) => value.trim() ? value.trim().split(/\s+/).length : 0;

export const WritingSolver: React.FC<WritingSolverProps> = ({
  questions = [],
  drafts,
  onDraftChange,
  submitted = false,
}) => {
  const writingQuestions = useMemo(
    () => questions.filter((question) => question.authoringContext?.module === 'writing'),
    [questions]
  );
  const [activeId, setActiveId] = useState('');
  const [localDrafts, setLocalDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!writingQuestions.length) return;
    if (!writingQuestions.some((question) => question.id === activeId)) setActiveId(writingQuestions[0].id);
  }, [activeId, writingQuestions]);

  const activeQuestion = writingQuestions.find((question) => question.id === activeId);
  const context = activeQuestion?.authoringContext;
  const essayText = activeQuestion ? (drafts?.[activeQuestion.id] ?? localDrafts[activeQuestion.id] ?? '') : '';
  const wordCount = countWords(essayText);
  const minWords = context?.minWords;
  const maxWords = context?.maxWords;
  const withinRange = (!minWords || wordCount >= minWords) && (!maxWords || wordCount <= maxWords);

  const setEssayText = (value: string) => {
    if (!activeQuestion || submitted) return;
    setLocalDrafts((current) => ({ ...current, [activeQuestion.id]: value }));
    onDraftChange?.(activeQuestion.id, value);
  };

  if (!writingQuestions.length) {
    return (
      <div className="mx-auto w-full max-w-3xl p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertCircle className="mb-3 h-6 w-6" />
          <h2 className="font-semibold">Yozish topshirig‘i biriktirilmagan</h2>
          <p className="mt-1 text-sm">Bu sessiyada muallif yaratgan yozish mavzusi, ko‘rsatmasi va so‘z chegarasi yo‘q. Tasodifiy namunaviy savol ko‘rsatilmaydi.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-400"><Sparkles className="h-4 w-4" /> Yozish bo‘limi</p>
            <h2 className="mt-1 text-xl font-bold text-gray-900 dark:text-white">Muallif tayyorlagan topshiriqlar</h2>
            <p className="mt-1 text-xs text-gray-500">AI tahlili mashq uchun fikr-mulohaza beradi; u rasmiy CEFR natijasi yoki sertifikat balli emas.</p>
          </div>
          <div className="flex max-w-full gap-2 overflow-x-auto" role="tablist" aria-label="Yozish topshiriqlari">
            {writingQuestions.map((question, index) => (
              <button key={question.id} type="button" role="tab" aria-selected={activeId === question.id} onClick={() => setActiveId(question.id)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${activeId === question.id ? 'bg-brand-700 text-white' : 'border border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-200'}`}>
                {question.authoringContext?.taskType || question.authoringContext?.title || `${index + 1}-topshiriq`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeQuestion && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
          <main className="space-y-4">
            <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-blue-950 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{context?.title || context?.taskType || 'Writing task'}</h3>
                {(minWords || maxWords) && <span className="text-xs font-bold">{minWords && maxWords ? `${minWords}–${maxWords}` : minWords ? `kamida ${minWords}` : `ko‘pi bilan ${maxWords}`} so‘z</span>}
              </div>
              {context?.instructions && <p className="mt-3 whitespace-pre-line text-sm leading-6">{context.instructions}</p>}
              <p className="mt-3 whitespace-pre-line text-sm font-medium leading-6">{activeQuestion.questionText}</p>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={`font-bold ${withinRange ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-600 dark:text-gray-300'}`}>{wordCount} so‘z {withinRange && <CheckCircle2 className="ml-1 inline h-4 w-4" />}</span>
                <span className="text-gray-500">Javob brauzerda avtomatik saqlanadi</span>
              </div>
              <textarea value={essayText} onChange={(event) => setEssayText(event.target.value)} disabled={submitted} aria-label="Yozma javob" placeholder="Javobingizni shu yerga yozing…" rows={16} className="w-full resize-y rounded-xl border border-gray-300 bg-white p-4 text-sm leading-7 text-gray-900 outline-none focus:border-brand-700 focus:ring-1 focus:ring-brand-700 disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-950 dark:text-white dark:disabled:bg-gray-800" />
              <p className="mt-4 text-xs text-gray-500">{minWords && wordCount < minWords ? `Yana ${minWords - wordCount} so‘z kerak.` : maxWords && wordCount > maxWords ? `Chegaradan ${wordCount - maxWords} so‘z oshdi.` : 'Javob so‘z chegarasiga mos.'}</p>
            </section>
          </main>

          <WritingFeedbackPanel
            taskKey={activeQuestion.id}
            wordCount={wordCount}
            request={() => ({
              taskType: context?.taskType || context?.title || 'English writing task',
              promptText: activeQuestion.questionText,
              instructions: context?.instructions,
              rubric: context?.rubric,
              minWords,
              maxWords,
              studentEssay: essayText,
            })}
          />
        </div>
      )}
    </div>
  );
};
