import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Clock, Loader2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { closeMockAttempt, formatRemaining } from '../../lib/mockAttempts';
import { useApp } from '../../context/useApp';
import type { MockExamDefinition, MockExamResult, Question } from '../../types';
import { ListeningSolver } from '../../features/subjects/english/ListeningSolver';
import { WritingSolver } from '../../features/subjects/english/WritingSolver';

type Attempt = { attemptId: string; questionIds: string[]; startedAt: string; expiresAt: string };
type Section = 'reading' | 'listening' | 'writing';
type StoredDraft = { objective: Record<string, 'A' | 'B' | 'C' | 'D'>; text: Record<string, string>; section: Section };

const keyFor = (userId: string, mockId: string) => `milliy-english-mock:${userId}:${mockId}`;

export function EnglishMockSession({ mockDef, homeworkAssignmentId, onFinishMock, onCancelMock }: {
  mockDef: MockExamDefinition; homeworkAssignmentId?: string; onFinishMock: (result: MockExamResult) => void; onCancelMock: () => void;
}) {
  const { addMockResult, telegramUser } = useApp();
  const key = keyFor(telegramUser?.id ?? 'anonymous', mockDef.id);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [objective, setObjective] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [text, setText] = useState<Record<string, string>>({});
  const [section, setSection] = useState<Section>('reading');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expiredAttemptId, setExpiredAttemptId] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [exitError, setExitError] = useState('');
  const draftTimers = useRef<Record<string, number>>({});

  useEffect(() => {
    const timers = draftTimers.current;
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) ?? '{}') as Partial<StoredDraft>;
      if (stored.objective) setObjective(stored.objective);
      if (stored.text) setText(stored.text);
      if (stored.section) setSection(stored.section);
    } catch { sessionStorage.removeItem(key); }
    let cancelled = false;
    (async () => {
      try {
        setError(''); setExpiredAttemptId(null);
        const nextAttempt = await api.post<Attempt>(`/api/mock-exams/${mockDef.id}/attempts`, homeworkAssignmentId ? { homeworkAssignmentId } : {});
        const [loaded, responses] = await Promise.all([
          api.post<{ items: Question[] }>('/api/questions/by-ids', { ids: nextAttempt.questionIds }),
          api.get<{ items: Array<{ questionId: string; responseText: string }> }>(`/api/mock-exams/${mockDef.id}/attempts/${nextAttempt.attemptId}/english-responses`),
        ]);
        if (cancelled) return;
        if (loaded.items.some((q) => q.subjectId !== 'english')) throw new Error('not_english_mock');
        setAttempt(nextAttempt); setQuestions(loaded.items);
        setText((current) => ({ ...current, ...Object.fromEntries(responses.items.map((item) => [item.questionId, item.responseText])) }));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'mock_attempt_expired') {
          const staleAttemptId = typeof err.body?.attemptId === 'string' ? err.body.attemptId : null;
          setExpiredAttemptId(staleAttemptId);
          setError(staleAttemptId
            ? "Bu imtihonning tugallanmagan urinishi bor va uning vaqti allaqachon tugagan. Qayta urinish yordam bermaydi — eski urinishni bekor qilib, imtihonni boshidan boshlash kerak. Eski javoblaringiz saqlanmaydi."
            : "Bu imtihonning tugallanmagan urinishi bor va uning vaqti allaqachon tugagan. Uni shu yerdan bekor qilib bo‘lmadi — Profil > Yordam orqali murojaat qiling.");
          return;
        }
        setError("English imtihonini yuklab bo‘lmadi. Qayta urinib ko‘ring.");
      }
    })();
    return () => { cancelled = true; Object.values(timers).forEach(clearTimeout); };
  }, [homeworkAssignmentId, key, mockDef.id, reloadKey]);

  useEffect(() => {
    if (!attempt) return;
    const update = () => setSeconds(Math.max(0, Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000)));
    update(); const interval = window.setInterval(update, 1000); return () => clearInterval(interval);
  }, [attempt]);

  useEffect(() => { sessionStorage.setItem(key, JSON.stringify({ objective, text, section } satisfies StoredDraft)); }, [key, objective, section, text]);

  const saveWriting = (questionId: string, value: string) => {
    setText((current) => ({ ...current, [questionId]: value }));
    if (!attempt || seconds === 0) return;
    clearTimeout(draftTimers.current[questionId]);
    draftTimers.current[questionId] = window.setTimeout(() => {
      api.put(`/api/mock-exams/${mockDef.id}/attempts/${attempt.attemptId}/english-responses/${questionId}`, { responseText: value }).catch(() => setError('Yozma javob serverga saqlanmadi; internetni tekshirib qayta yozing.'));
    }, 700);
  };

  const submit = async () => {
    if (!attempt || submitting) return;
    setSubmitting(true); setError('');
    try {
      for (const [questionId, responseText] of Object.entries(text)) {
        await api.put(`/api/mock-exams/${mockDef.id}/attempts/${attempt.attemptId}/english-responses/${questionId}`, { responseText });
      }
      const objectiveQuestions = questions.filter((q) => q.authoringContext?.module !== 'writing');
      if (!objectiveQuestions.length) throw new Error('writing_only_requires_teacher_review');
      const result = await addMockResult({
        id: crypto.randomUUID(), mockId: mockDef.id, mockTitle: mockDef.title, subjectId: 'english', type: mockDef.type,
        score: 0, maxScore: 100, grade: 'F', percentage: 0, correctAnswers: 0, wrongAnswers: 0,
        unanswered: objectiveQuestions.filter((q) => !objective[q.id]).length,
        timeSpentSeconds: Math.max(0, Math.round((Date.now() - new Date(attempt.startedAt).getTime()) / 1000)), completedAt: new Date().toISOString(),
        topicBreakdown: {}, userAnswers: objective, questionIds: questions.map((q) => q.id), homeworkAssignmentId, attemptId: attempt.attemptId,
      });
      sessionStorage.removeItem(key); onFinishMock(result);
    } catch (err) {
      setError(err instanceof Error && err.message === 'writing_only_requires_teacher_review'
        ? 'Bu test faqat yozish topshirig‘idan iborat. Ustoz baholashi uchun saqlandi, ammo rasmiy avtomatik natija chiqarilmaydi.'
        : 'Yuborish yakunlanmadi. Javoblar saqlanib qoldi; qayta urinib ko‘ring.');
      setSubmitting(false);
    }
  };

  const restartExpiredAttempt = async () => {
    if (!expiredAttemptId || recovering) return;
    setRecovering(true);
    const outcome = await closeMockAttempt(mockDef.id, expiredAttemptId);
    setRecovering(false);
    if (outcome.status === 'closed' || outcome.status === 'not_found') {
      sessionStorage.removeItem(key);
      setObjective({}); setText({}); setSection('reading');
      setReloadKey((value) => value + 1);
      return;
    }
    if (outcome.status === 'in_progress') {
      const remaining = formatRemaining(outcome.expiresAt);
      setExpiredAttemptId(null);
      setError(remaining
        ? `Bu urinish hali davom etmoqda — tugashiga ${remaining} qoldi. Shu vaqt ichida imtihonga qaytib, javoblaringizni yuborishingiz mumkin.`
        : 'Bu urinish hali davom etmoqda. Imtihonga qaytib, javoblaringizni yuboring.');
      return;
    }
    if (outcome.status === 'completed') {
      setExpiredAttemptId(null);
      setError('Bu urinish allaqachon baholangan va qaytadan yechilmaydi. Natijani "Natijalarim" ro‘yxatidan ko‘rishingiz mumkin.');
      return;
    }
    setError("Eski urinishni bekor qilib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.");
  };

  const confirmExitAndForfeit = async () => {
    if (exiting) return;
    if (!attempt) { onCancelMock(); return; }
    setExiting(true);
    const outcome = await closeMockAttempt(mockDef.id, attempt.attemptId, { forfeit: true });
    setExiting(false);
    if (outcome.status === 'failed') {
      setExitError("Urinishni yopib bo‘lmadi. Internetni tekshirib qayta urinib ko‘ring yoki imtihonda qoling.");
      return;
    }
    sessionStorage.removeItem(key);
    setConfirmExit(false);
    onCancelMock();
  };

  const byModule = (module: Section) => questions.filter((q) => q.authoringContext?.module === module);
  const readable = byModule('reading');
  if (error && !questions.length) return <div className="mx-auto max-w-xl p-8 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-rose-600" /><p className="mt-3 text-sm font-semibold text-gray-800 dark:text-white/90">{error}</p><div className="mt-5 flex flex-wrap justify-center gap-3"><button className="neu-raised-sm rounded-xl px-4 py-2.5 text-xs font-bold text-gray-700 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200" onClick={onCancelMock}>Orqaga</button>{expiredAttemptId && <button disabled={recovering} className="neu-primary-shadow rounded-xl bg-brand-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-600 disabled:opacity-50" onClick={restartExpiredAttempt}>{recovering ? 'Bekor qilinmoqda…' : 'Boshidan boshlash'}</button>}</div></div>;
  if (!attempt) return <div className="flex justify-center p-20"><Loader2 className="h-8 w-8 animate-spin text-brand-600" /></div>;
  return <div className="mx-auto max-w-6xl space-y-5 pb-12">
    <header className="neu-raised sticky top-16 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[24px] p-4 dark:border dark:border-gray-800 dark:bg-gray-900"><div><p className="text-xs font-bold uppercase tracking-wide text-brand-700">English assessment</p><h1 className="font-bold text-gray-900 dark:text-white">{mockDef.title}</h1><p className="text-xs text-gray-500">Yozish javobi serverda saqlanadi; avtomatik ball faqat obyektiv savollar uchun.</p></div><div className="flex items-center gap-3"><button type="button" onClick={() => { setExitError(''); setConfirmExit(true); }} className="neu-raised-sm flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-gray-700 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"><ArrowLeft className="h-4 w-4" /> Chiqish</button><span className="neu-inset-sm flex items-center gap-1 rounded-xl px-3 py-2 font-mono font-bold text-gray-900 dark:bg-gray-800 dark:text-white"><Clock className="h-4 w-4" />{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</span><button disabled={submitting} onClick={submit} className="neu-primary-shadow rounded-xl bg-brand-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{submitting ? 'Yuborilmoqda…' : 'Yakunlash va yuborish'}</button></div></header>
    {confirmExit && <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/60 p-4" role="dialog" aria-modal="true" aria-labelledby="english-mock-exit-title">
      <div className="neu-modal w-full max-w-md rounded-[28px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
        <h2 id="english-mock-exit-title" className="text-base font-bold text-gray-900 dark:text-white">Imtihondan chiqasizmi?</h2>
        <p className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-300">Chiqsangiz bu urinish darhol yopiladi va berilgan javoblar baholanmaydi. Ammo imtihon bloklanib qolmaydi — istagan paytda uni boshidan boshlashingiz mumkin. Javoblaringizni saqlash uchun avval “Yakunlash va yuborish” tugmasini bosing.</p>
        {exitError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{exitError}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button type="button" disabled={exiting} onClick={() => setConfirmExit(false)} className="neu-raised-sm rounded-xl px-4 py-2.5 text-xs font-bold text-gray-700 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-200 disabled:opacity-50">Imtihonda qolaman</button>
          <button type="button" disabled={exiting} onClick={confirmExitAndForfeit} className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60">{exiting ? 'Yopilmoqda…' : 'Chiqaman va urinishni yopaman'}</button>
        </div>
      </div>
    </div>}
    <nav className="flex gap-2 overflow-x-auto" aria-label="English sections">{(['reading', 'listening', 'writing'] as Section[]).map((item) => <button key={item} disabled={!byModule(item).length} onClick={() => setSection(item)} className={`rounded-xl px-4 py-2 text-sm font-bold capitalize ${section === item ? 'neu-inset-sm text-brand-700 dark:bg-brand-700 dark:text-white' : 'neu-raised-sm text-gray-700 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200'} disabled:opacity-40`}>{item}</button>)}</nav>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {section === 'listening' && <ListeningSolver questions={questions} mockAttemptId={attempt.attemptId} drafts={objective} onDraftChange={(id, value) => setObjective((current) => ({ ...current, [id]: value as 'A' | 'B' | 'C' | 'D' }))} submitted={seconds === 0} />}
    {section === 'writing' && <WritingSolver questions={questions} drafts={text} onDraftChange={saveWriting} submitted={seconds === 0} />}
    {section === 'reading' && <section className="space-y-5">{readable.map((question, index) => <article key={question.id} className="neu-raised rounded-[24px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900"><p className="text-xs font-bold text-brand-700">Reading {index + 1}</p>{question.authoringContext?.passageText && <div className="neu-inset mt-3 whitespace-pre-line rounded-xl p-4 text-sm leading-7 text-gray-800 dark:bg-gray-800 dark:text-gray-100">{question.authoringContext.passageText}</div>}<p className="mt-4 font-semibold text-gray-900 dark:text-white">{question.questionText}</p><div className="mt-4 grid gap-2">{question.options.map((option) => <button disabled={seconds === 0} key={option.id} onClick={() => setObjective((current) => ({ ...current, [question.id]: option.id }))} className={`rounded-xl p-3 text-left text-sm ${objective[question.id] === option.id ? 'neu-inset-sm font-bold text-brand-900 outline outline-2 outline-offset-[-2px] outline-brand-700 dark:bg-brand-500/15 dark:text-white' : 'neu-raised-sm active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900'}`}>{option.id}. {option.text}</button>)}</div></article>)}</section>}
  </div>;
}
