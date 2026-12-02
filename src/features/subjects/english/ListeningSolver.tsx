import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Headphones, LoaderCircle } from 'lucide-react';
import { api } from '../../../lib/api';
import type { Question } from '../../../types';

interface ListeningSolverProps {
  questions?: Question[];
  /** Required for student playback. Staff authoring previews may omit it. */
  practiceSessionId?: string;
  /** The mock-attempt equivalent of practiceSessionId — inside an English mock there is no practice session. */
  mockAttemptId?: string;
  /** The protected exam shell owns drafts, so a reload cannot lose answers. */
  drafts?: Record<string, string>;
  onDraftChange?: (questionId: string, value: string) => void;
  submitted?: boolean;
}

/**
 * Player URLs are deliberately requested on demand. Question payloads never
 * contain a permanent Storage path or a public audio URL.
 */
export const ListeningSolver: React.FC<ListeningSolverProps> = ({ questions = [], practiceSessionId, mockAttemptId, drafts, onDraftChange, submitted = false }) => {
  const listeningQuestions = useMemo(
    () => questions.filter((question) => question.authoringContext?.module === 'listening'),
    [questions]
  );
  const [activeId, setActiveId] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioError, setAudioError] = useState('');
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [localAnswers, setLocalAnswers] = useState<Record<string, string>>({});
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (listeningQuestions.length && !listeningQuestions.some((question) => question.id === activeId)) {
      setActiveId(listeningQuestions[0].id);
    }
  }, [activeId, listeningQuestions]);

  const activeQuestion = listeningQuestions.find((question) => question.id === activeId);
  const answerFor = (questionId: string) => drafts?.[questionId] ?? localAnswers[questionId] ?? '';
  const setAnswer = (questionId: string, value: string) => {
    if (submitted) return;
    setLocalAnswers((current) => ({ ...current, [questionId]: value }));
    onDraftChange?.(questionId, value);
  };

  const activeQuestionId = activeQuestion?.id;
  useEffect(() => {
    let cancelled = false;
    setAudioUrl('');
    setAudioError('');
    if (!activeQuestionId) return;
    setLoadingAudio(true);
    const sessionQuery = practiceSessionId
      ? `?practiceSessionId=${encodeURIComponent(practiceSessionId)}`
      : mockAttemptId
        ? `?mockAttemptId=${encodeURIComponent(mockAttemptId)}`
        : '';
    api.get<{ url: string }>(`/api/questions/${activeQuestionId}/audio-url${sessionQuery}`)
      .then(({ url }) => { if (!cancelled) setAudioUrl(url); })
      .catch(() => { if (!cancelled) setAudioError("Audio hozir yuklanmadi. Muallif fayl biriktirganini tekshirib, qayta urinib ko‘ring."); })
      .finally(() => { if (!cancelled) setLoadingAudio(false); });
    return () => { cancelled = true; };
  }, [activeQuestionId, mockAttemptId, practiceSessionId]);

  if (!listeningQuestions.length) {
    return <div className="mx-auto w-full max-w-3xl p-6"><div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950"><AlertCircle className="mb-3 h-6 w-6" /><h2 className="font-semibold">Tinglash topshirig‘i biriktirilmagan</h2><p className="mt-1 text-sm">Bu sessiyada muallif yaratgan tinglash savollari yo‘q. Namunaviy audio yoki javob ko‘rsatilmaydi.</p></div></div>;
  }

  return <section className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 md:p-6">
    <header className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700"><Headphones className="h-4 w-4" /> Tinglash bo‘limi</p><h2 className="mt-1 text-xl font-bold text-gray-900 dark:text-white">Muallif biriktirgan audio topshiriqlar</h2><p className="mt-1 text-xs text-gray-500">Audio xavfsiz, vaqtinchalik havola orqali tinglanadi.</p></div><div className="flex max-w-full gap-2 overflow-x-auto" role="tablist" aria-label="Tinglash topshiriqlari">{listeningQuestions.map((question, index) => <button key={question.id} type="button" role="tab" aria-selected={activeId === question.id} onClick={() => setActiveId(question.id)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${activeId === question.id ? 'bg-emerald-600 text-white' : 'border border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-200'}`}>{question.authoringContext?.title || `Topshiriq ${index + 1}`}</button>)}</div></div></header>
    {activeQuestion && <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><main className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><h3 className="font-semibold text-gray-900 dark:text-white">{activeQuestion.authoringContext?.title || 'Audio topshiriq'}</h3>{activeQuestion.authoringContext?.instructions && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-gray-700 dark:text-gray-200">{activeQuestion.authoringContext.instructions}</p>}<p className="mt-4 whitespace-pre-line text-sm font-medium leading-6 text-gray-900 dark:text-white">{activeQuestion.questionText}</p><div className="mt-5 border-t border-gray-200 pt-5 dark:border-gray-800">{loadingAudio ? <p className="flex items-center gap-2 text-sm text-gray-600"><LoaderCircle className="h-4 w-4 animate-spin" /> Audio tayyorlanmoqda…</p> : audioUrl ? <audio ref={audioRef} src={audioUrl} controls preload="metadata" className="w-full" /> : <p role="alert" className="text-sm text-rose-700">{audioError || 'Audio manbasi topilmadi.'}</p>}</div></main><section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900"><h3 className="font-semibold text-gray-900 dark:text-white">Javobingiz</h3>{activeQuestion.options?.length ? <div className="mt-4 grid gap-2">{activeQuestion.options.map((option) => <button key={option.id} type="button" disabled={submitted} onClick={() => setAnswer(activeQuestion.id, option.id)} className={`rounded-xl border p-3 text-left text-sm disabled:cursor-not-allowed ${answerFor(activeQuestion.id) === option.id ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100' : 'border-gray-300 text-gray-800 dark:border-gray-700 dark:text-gray-200'}`}>{option.text}</button>)}</div> : <textarea value={answerFor(activeQuestion.id)} disabled={submitted} onChange={(event) => setAnswer(activeQuestion.id, event.target.value)} rows={6} className="mt-4 w-full rounded-xl border border-gray-300 p-3 text-sm dark:border-gray-700 dark:bg-gray-950" placeholder="Javobingizni yozing…" />}</section></div>}
  </section>;
};
