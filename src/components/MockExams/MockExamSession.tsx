import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Flag,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
  AlertTriangle,
  Loader2,
  RotateCcw
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { mockSessionDraftKey } from '../../lib/sessionDrafts';
import { MockAnswerValue, MockExamDefinition, MockExamResult, Question } from '../../types';
import { hasMockAnswer, selectedOptionId, subPartAnswer, openAnswerText } from './mockAnswers';
import { api, ApiError } from '../../lib/api';
import { closeMockAttempt, formatRemaining } from '../../lib/mockAttempts';
import { QuestionDiagram } from '../QuestionDiagram';
import { MathText } from '../MathText';
import { QuestionStem } from '../QuestionStem';
import { logQuestionView } from '../../lib/questionViews';

interface MockExamSessionProps {
  mockDef: MockExamDefinition;
  homeworkAssignmentId?: string;
  onFinishMock: (result: MockExamResult) => void;
  onCancelMock: () => void;
}

interface MockSessionDraft {
  questionIds: string[];
  userAnswers: Record<string, MockAnswerValue>;
  flaggedIds: string[];
  /** MCQ options the student crossed out, per question id. */
  struckOptions?: Record<string, string[]>;
  currentIndex: number;
  remainingSeconds: number;
  savedAt: number;
  resultId: string;
}

interface MockAttempt {
  attemptId: string;
  questionIds: string[];
  startedAt: string;
  expiresAt: string;
  serverNow: string;
}

const IMAGE_MARKDOWN = /!\[[^\]]*\]\([^)]+\)/g;

/** Pulls `![](url)` figures out of the stem so they can sit in their own pane; each one still renders through MathText. */
function splitFigures(text: string): { stem: string; images: string[] } {
  const images = text.match(IMAGE_MARKDOWN) ?? [];
  if (images.length === 0) return { stem: text, images };
  return { stem: text.replace(IMAGE_MARKDOWN, ' ').replace(/[ \t]{2,}/g, ' ').trim(), images };
}

type NavFilter = 'all' | 'empty' | 'flag';

function readStruckOptions(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [questionId, ids] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(ids)) continue;
    const clean = ids.filter((id): id is string => typeof id === 'string');
    if (clean.length) out[questionId] = clean;
  }
  return out;
}

function readDraft(key: string, durationSeconds: number): MockSessionDraft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockSessionDraft>;
    if (!Array.isArray(parsed.questionIds) || parsed.questionIds.length === 0 || !parsed.resultId) return null;
    const elapsed = Math.max(0, Math.floor((Date.now() - Number(parsed.savedAt ?? Date.now())) / 1000));
    return {
      questionIds: parsed.questionIds.filter((id): id is string => typeof id === 'string'),
      userAnswers: parsed.userAnswers && typeof parsed.userAnswers === 'object' ? parsed.userAnswers : {},
      flaggedIds: Array.isArray(parsed.flaggedIds) ? parsed.flaggedIds.filter((id): id is string => typeof id === 'string') : [],
      struckOptions: readStruckOptions(parsed.struckOptions),
      currentIndex: Math.max(0, Number(parsed.currentIndex ?? 0)),
      remainingSeconds: Math.max(0, Math.min(durationSeconds, Number(parsed.remainingSeconds ?? durationSeconds) - elapsed)),
      savedAt: Date.now(),
      resultId: parsed.resultId,
    };
  } catch {
    sessionStorage.removeItem(key);
    return null;
  }
}

export const MockExamSession: React.FC<MockExamSessionProps> = ({
  mockDef,
  homeworkAssignmentId,
  onFinishMock,
  onCancelMock
}) => {
  const { addMockResult, telegramUser } = useApp();
  const anonymousDraftOwnerRef = useRef(crypto.randomUUID());
  // Bind browser-local recovery state to the authenticated account. A later
  // account in the same tab must never inherit answers, flags, or a stable
  // result id from the previous student; the same account still resumes on
  // refresh because its user id and exam id are stable.
  const draftKey = mockSessionDraftKey(telegramUser?.id ?? `anonymous-${anonymousDraftOwnerRef.current}`, mockDef.id);
  const draftRef = useRef<MockSessionDraft | null>(readDraft(draftKey, mockDef.durationMinutes * 60));
  const resultIdRef = useRef(draftRef.current?.resultId ?? crypto.randomUUID());

  // Pick questions matching subject or all — fetched fresh from the DB via
  // a real random sample (GET /api/questions/random), not filtered out of
  // the shared `allQuestions` client cache. That cache caps at 1000 rows
  // loaded with no explicit ORDER BY, so for a bank this size (37k+
  // questions across many subjects) it could easily not contain a single
  // question for whatever subject this mock is scoped to — silently
  // starting a mock with zero questions.
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [attempt, setAttempt] = useState<MockAttempt | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expiredAttemptId, setExpiredAttemptId] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const attemptReceivedAtRef = useRef(Date.now());
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setQuestions(null);
        setLoadError(null);
        setExpiredAttemptId(null);
        const attemptRes = await api.post<MockAttempt>(`/api/mock-exams/${mockDef.id}/attempts`, {
          ...(homeworkAssignmentId ? { homeworkAssignmentId } : {}),
        });
        attemptReceivedAtRef.current = Date.now();
        const res = await api.post<{ items: Question[] }>('/api/questions/by-ids', { ids: attemptRes.questionIds });
        if (!cancelled) {
          autoSubmittedRef.current = false;
          setAttempt(attemptRes);
          const remaining = Math.max(0, Math.ceil((new Date(attemptRes.expiresAt).getTime() - Date.now()) / 1000));
          setRemainingSeconds(remaining);
          if (res.items.length === 0) {
            setLoadError("Bu imtihon uchun hozircha savollar topilmadi.");
          }
          setQuestions(res.items);
        }
      } catch (err) {
        if (cancelled) return;
        setQuestions([]);
        if (err instanceof ApiError && err.code === 'mock_attempt_expired') {
          const staleAttemptId = typeof err.body?.attemptId === 'string' ? err.body.attemptId : null;
          setExpiredAttemptId(staleAttemptId);
          setLoadError(staleAttemptId
            ? "Bu imtihonning tugallanmagan urinishi bor va uning vaqti allaqachon tugagan. Qayta urinish yordam bermaydi — eski urinishni bekor qilib, imtihonni boshidan boshlash kerak. Eski javoblaringiz saqlanmaydi."
            : "Bu imtihonning tugallanmagan urinishi bor va uning vaqti allaqachon tugagan. Uni shu yerdan bekor qilib bo‘lmadi — Profil > Yordam orqali murojaat qiling.");
          return;
        }
        console.error('Failed to load random mock questions', err);
        setLoadError("Savollarni yuklab bo'lmadi. Ulanishni tekshirib, qayta urinib ko'ring.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [homeworkAssignmentId, mockDef.id, reloadKey]);

  const [currentIndex, setCurrentIndex] = useState(draftRef.current?.currentIndex ?? 0);
  const [userAnswers, setUserAnswers] = useState<Record<string, MockAnswerValue>>(draftRef.current?.userAnswers ?? {});
  const [flaggedIds, setFlaggedIds] = useState<string[]>(draftRef.current?.flaggedIds ?? []);
  const [struckOptions, setStruckOptions] = useState<Record<string, string[]>>(draftRef.current?.struckOptions ?? {});
  const [strikeMode, setStrikeMode] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(draftRef.current?.remainingSeconds ?? mockDef.durationMinutes * 60);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);
  const [showQuestionGrid, setShowQuestionGrid] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const [navFilter, setNavFilter] = useState<NavFilter>('all');
  const questionPaneRef = useRef<HTMLDivElement>(null);

  // Always-current ref to handleSubmitExam. The interval effect below only
  // runs once (mount), so without this it would call a stale closure of
  // handleSubmitExam captured from the FIRST render — one where
  // userAnswers was still {}. That meant auto-submit at 00:00 silently
  // discarded every answer the student had actually selected and scored
  // them as 0/N unanswered.
  //
  // Assigned right after handleSubmitExam is declared (below), not from an
  // effect: this component returns early while questions load, and an effect
  // reading the not-yet-initialised const threw "Cannot access
  // 'handleSubmitExam' before initialization", crashing every mock start.
  const handleSubmitExamRef = useRef<() => void>(() => {});

  // Countdown derived from the attempt's server deadline on every tick, not
  // decremented: setInterval is throttled or frozen while a phone is locked or
  // the tab is in the background, and a decrementing clock then lags real time
  // until the server rejects the late submission. serverNow corrects for a
  // skewed device clock.
  useEffect(() => {
    if (!questions?.length || !attempt) return;
    const serverNowMs = new Date(attempt.serverNow).getTime();
    const skewMs = Number.isFinite(serverNowMs) ? serverNowMs - attemptReceivedAtRef.current : 0;
    const deadline = new Date(attempt.expiresAt).getTime() - skewMs;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleSubmitExamRef.current(); // Auto submit on zero, using latest answers
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, [attempt, questions]);

  useEffect(() => {
    const q = questions?.[currentIndex];
    if (q) logQuestionView(q.id);
  }, [questions, currentIndex]);

  useEffect(() => {
    questionPaneRef.current?.scrollTo({ top: 0 });
  }, [currentIndex]);

  // The exam hall covers the whole viewport; stop the page behind it scrolling.
  const hasQuestions = Boolean(questions?.length);
  useEffect(() => {
    if (!hasQuestions) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [hasQuestions]);

  useEffect(() => {
    if (!questions?.length || isSubmitting) return;
    const draft: MockSessionDraft = {
      questionIds: questions.map((question) => question.id),
      userAnswers,
      flaggedIds,
      struckOptions,
      currentIndex,
      remainingSeconds,
      savedAt: Date.now(),
      resultId: resultIdRef.current,
    };
    sessionStorage.setItem(draftKey, JSON.stringify(draft));
  }, [currentIndex, draftKey, flaggedIds, isSubmitting, questions, remainingSeconds, struckOptions, userAnswers]);

  const handleCancel = () => {
    sessionStorage.removeItem(draftKey);
    onCancelMock();
  };

  const restartFromScratch = () => {
    sessionStorage.removeItem(draftKey);
    resultIdRef.current = crypto.randomUUID();
    setUserAnswers({});
    setFlaggedIds([]);
    setStruckOptions({});
    setCurrentIndex(0);
    setReloadKey((value) => value + 1);
  };

  const handleRestartExpiredAttempt = async () => {
    if (!expiredAttemptId || isRecovering) return;
    setIsRecovering(true);
    const outcome = await closeMockAttempt(mockDef.id, expiredAttemptId);
    setIsRecovering(false);
    if (outcome.status === 'closed' || outcome.status === 'not_found') {
      restartFromScratch();
      return;
    }
    if (outcome.status === 'in_progress') {
      const remaining = formatRemaining(outcome.expiresAt);
      setExpiredAttemptId(null);
      setLoadError(remaining
        ? `Bu urinish hali davom etmoqda — tugashiga ${remaining} qoldi. Shu vaqt ichida imtihonga qaytib, javoblaringizni yuborishingiz mumkin.`
        : 'Bu urinish hali davom etmoqda. Imtihonga qaytib, javoblaringizni yuboring.');
      return;
    }
    if (outcome.status === 'completed') {
      setExpiredAttemptId(null);
      setLoadError('Bu urinish allaqachon baholangan va qaytadan yechilmaydi. Natijani "Natijalarim" ro‘yxatidan ko‘rishingiz mumkin.');
      return;
    }
    setLoadError("Eski urinishni bekor qilib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.");
  };

  const handleConfirmExit = async () => {
    if (isExiting) return;
    if (!attempt) {
      handleCancel();
      return;
    }
    setIsExiting(true);
    const outcome = await closeMockAttempt(mockDef.id, attempt.attemptId, { forfeit: true });
    setIsExiting(false);
    if (outcome.status === 'failed') {
      setExitError("Urinishni yopib bo‘lmadi. Internetni tekshirib qayta urinib ko‘ring yoki imtihonda qoling.");
      return;
    }
    setShowExitModal(false);
    handleCancel();
  };

  if (questions === null) {
    return (
      <div className="max-w-4xl mx-auto py-24 flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-gray-200 dark:border-gray-800 border-t-brand-500 rounded-full animate-spin" />
      </div>
    );
  }

  if (loadError || questions.length === 0) {
    return (
      <div className="neu-raised max-w-lg mx-auto my-12 rounded-[28px] dark:border dark:border-gray-800 dark:bg-gray-900 p-8 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-warning-500 mx-auto" />
        <p className="text-base font-semibold leading-6 text-gray-900 dark:text-white/90">
          {loadError ?? "Bu imtihon uchun hozircha savollar topilmadi."}
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button onClick={handleCancel} className="neu-raised-sm h-[52px] px-6 rounded-xl font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90">
            Orqaga
          </button>
          {expiredAttemptId ? (
            <button onClick={handleRestartExpiredAttempt} disabled={isRecovering} className="neu-primary-shadow h-[52px] px-6 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-50">
              {isRecovering ? 'Bekor qilinmoqda…' : 'Boshidan boshlash'}
            </button>
          ) : (
            <button onClick={() => setReloadKey((value) => value + 1)} className="neu-primary-shadow h-[52px] px-6 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600">
              Qayta urinish
            </button>
          )}
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  if (!currentQuestion) return null;

  const openSubParts = currentQuestion.isOpenQuestion && currentQuestion.openAnswerType === 'subparts'
    ? currentQuestion.subParts ?? []
    : [];

  const handleSelectOption = (optionId: 'A' | 'B' | 'C' | 'D') => {
    setUserAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionId
    }));
    // Choosing a crossed-out option brings it back.
    if (struckOptions[currentQuestion.id]?.includes(optionId)) toggleStrike(currentQuestion.id, optionId);
  };

  // Crossing out is a note to self: it never selects or clears the answer.
  const toggleStrike = (questionId: string, optionId: string) => {
    setStruckOptions((prev) => {
      const current = prev[questionId] ?? [];
      const next = current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId];
      const { [questionId]: _removed, ...rest } = prev;
      return next.length ? { ...rest, [questionId]: next } : rest;
    });
  };

  const handleOpenTextChange = (text: string) => {
    setUserAnswers((prev) => ({ ...prev, [currentQuestion.id]: { text } }));
  };

  const handleSubPartChange = (subPartId: string, text: string) => {
    setUserAnswers((prev) => {
      const current = prev[currentQuestion.id];
      const subParts = current && typeof current === 'object' ? current.subParts ?? {} : {};
      return { ...prev, [currentQuestion.id]: { subParts: { ...subParts, [subPartId]: text } } };
    });
  };

  const formatPoints = (points: number) => String(points).replace('.', ',');

  const toggleFlag = (qId: string) => {
    setFlaggedIds((prev) => (prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]));
  };

  const formatTime = (secs: number) => {
    const hours = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const mmss = `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return hours > 0 ? `${hours}:${mmss}` : mmss;
  };

  // The client intentionally has no answer key. These derived fields are
  // placeholders required by the shared type; POST /api/mock-results ignores
  // them and returns the authoritative grade.
  const handleSubmitExam = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    const topicBreakdown: Record<string, { correct: number; total: number }> = {};

    questions.forEach((q) => {
      if (!topicBreakdown[q.topicId]) {
        topicBreakdown[q.topicId] = { correct: 0, total: 0 };
      }
      topicBreakdown[q.topicId].total++;
    });

    const totalQ = questions.length;
    const answeredCount = Object.values(userAnswers).filter(hasMockAnswer).length;

    const result: MockExamResult = {
      // Stable across retries so the server can return an already-persisted
      // result after an ambiguous network failure without awarding XP twice.
      id: resultIdRef.current,
      mockId: mockDef.id,
      mockTitle: mockDef.title,
      subjectId: mockDef.subjectId,
      type: mockDef.type,
      score: 0,
      maxScore: 100,
      grade: 'F',
      percentage: 0,
      correctAnswers: 0,
      wrongAnswers: 0,
      unanswered: Math.max(0, totalQ - answeredCount),
      timeSpentSeconds: mockDef.durationMinutes * 60 - remainingSeconds,
      completedAt: new Date().toISOString(),
      topicBreakdown,
      userAnswers,
      questionIds: questions.map((q) => q.id),
      homeworkAssignmentId,
      attemptId: attempt?.attemptId,
    };

    try {
      const saved = await addMockResult(result);
      sessionStorage.removeItem(draftKey);
      onFinishMock(saved);
    } catch (err) {
      console.error('Failed to submit mock exam', err);
      submittingRef.current = false;
      setIsSubmitting(false);
      setShowConfirmModal(true);
      setSubmitError("Imtihonni yuborish muvaffaq bo'lmadi. Ulanishni tekshiring va qayta urinib ko'ring.");
    }
  };
  handleSubmitExamRef.current = handleSubmitExam;

  const answeredCount = Object.values(userAnswers).filter(hasMockAnswer).length;

  const { stem, images } = splitFigures(currentQuestion.questionText);
  const hasFigure = images.length > 0 || Boolean(currentQuestion.svgDiagramType);
  const isFlagged = flaggedIds.includes(currentQuestion.id);
  const isLowTime = remainingSeconds < 300;
  const emptyCount = questions.filter((q) => !hasMockAnswer(userAnswers[q.id])).length;

  const figure = hasFigure ? (
    <div className="flex flex-col items-center gap-3 [&_img]:mx-auto [&_img]:my-0 [&_img]:border-0">
      {images.length > 0 && <MathText text={images.join(' ')} />}
      {currentQuestion.svgDiagramType && <QuestionDiagram type={currentQuestion.svgDiagramType} />}
    </div>
  ) : null;

  const navCell = (q: Question, idx: number) => {
    const isAns = hasMockAnswer(userAnswers[q.id]);
    const isFlg = flaggedIds.includes(q.id);
    const isCur = idx === currentIndex;
    const matches = navFilter === 'all' || (navFilter === 'empty' && !isAns) || (navFilter === 'flag' && isFlg);
    return (
      <button
        key={q.id}
        onClick={() => {
          setCurrentIndex(idx);
          setShowQuestionGrid(false);
        }}
        aria-label={`${idx + 1}-savol${isAns ? ', javob berilgan' : ', javobsiz'}${isFlg ? ', belgilangan' : ''}`}
        aria-current={isCur ? 'true' : undefined}
        className={`relative h-10 rounded-[9px] text-sm font-semibold transition-opacity ${
          isAns
            ? 'neu-primary-shadow bg-brand-500 text-white'
            : 'neu-raised-sm text-gray-900 dark:border-[1.5px] dark:border-dashed dark:border-gray-600 dark:bg-gray-900 dark:text-white/90'
        } ${isCur ? 'outline outline-[2.5px] outline-offset-2 outline-brand-500 dark:outline-white' : ''} ${matches ? '' : 'opacity-20'}`}
      >
        {idx + 1}
        {isFlg && <span className="absolute -right-1.5 -top-1.5 h-3 w-3 rounded-[3px] bg-warning-500 ring-2 ring-white dark:ring-gray-900" />}
      </button>
    );
  };

  const mcqEntries = questions.map((q, idx) => ({ q, idx })).filter(({ q }) => !q.isOpenQuestion);
  const openEntries = questions.map((q, idx) => ({ q, idx })).filter(({ q }) => q.isOpenQuestion);
  const rangeLabel = (entries: { idx: number }[]) =>
    entries.length ? `${entries[0].idx + 1}–${entries[entries.length - 1].idx + 1}` : '';

  const prevButton = (className: string) => (
    <button
      onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
      disabled={currentIndex === 0}
      className={`neu-raised-sm h-12 items-center gap-1 rounded-xl px-4 text-[15px] font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm disabled:opacity-40 sm:px-5 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-gray-800 ${className}`}
    >
      <ChevronLeft className="h-4 w-4 sm:hidden" /> Orqaga
    </button>
  );

  const questionBody = (
    <div className="mx-auto w-full max-w-[820px] px-4 py-5 sm:px-8 sm:py-8">
      {/* Question toolbar */}
      <div className="flex items-center gap-2.5 border-b-[1.5px] border-dashed border-gray-300 pb-4 dark:border-gray-700">
        <span className="neu-primary-shadow flex h-10 min-w-10 items-center justify-center rounded-[10px] bg-brand-900 px-2 font-display text-lg font-semibold text-white dark:bg-brand-500">
          {currentIndex + 1}
        </span>
        <button
          onClick={() => toggleFlag(currentQuestion.id)}
          aria-pressed={isFlagged}
          aria-label={isFlagged ? 'Belgini olib tashlash' : 'Keyin qaytish uchun belgilash'}
          className={`flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold transition-colors dark:border-[1.5px] ${
            isFlagged
              ? 'neu-inset-sm text-warning-700 dark:border-warning-500/40 dark:bg-warning-500/15 dark:text-warning-300'
              : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
          }`}
        >
          <Flag className="h-4 w-4" fill={isFlagged ? 'currentColor' : 'none'} />
          <span className={isFlagged ? '' : 'hidden sm:inline'}>{isFlagged ? 'Belgilangan' : 'Keyin qaytish uchun belgilash'}</span>
        </button>
        <span className="ml-1 hidden text-sm text-gray-500 md:inline dark:text-gray-400">
          {currentQuestion.isOpenQuestion ? 'Ochiq javobli qism' : 'Test qismi'}
        </span>
        <span className="ml-auto hidden text-sm text-gray-500 sm:inline dark:text-gray-400">
          {currentIndex + 1} / {questions.length}
        </span>
        {!currentQuestion.isOpenQuestion && (
          <button
            onClick={() => setStrikeMode((on) => !on)}
            aria-pressed={strikeMode}
            title="Variantlarni chiqarib tashlash vositasi"
            className={`ml-auto flex h-10 shrink-0 items-center gap-2.5 rounded-[10px] px-3 text-sm font-semibold transition-colors sm:ml-0 ${
              strikeMode
                ? 'neu-inset-sm text-brand-600 dark:bg-brand-500 dark:text-white'
                : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
            }`}
          >
            <span aria-hidden="true" className="relative font-bold tracking-[0.04em]">
              ABC<span className="absolute -left-[3px] -right-[3px] top-1/2 h-[2px] -rotate-12 bg-current" />
            </span>
            <span className={strikeMode ? '' : 'hidden sm:inline'}>{strikeMode ? 'Chiqarish yoqilgan' : 'Chiqarish'}</span>
          </button>
        )}
      </div>

      {stem && (
        <div className="pt-5 sm:pt-6">
          <QuestionStem
            text={stem}
            className="text-lg font-semibold leading-snug text-gray-900 sm:text-[22px] dark:text-white/90"
          />
        </div>
      )}

      {figure && (
        <div className="mt-5 flex justify-center rounded-[24px] bg-white p-4 lg:hidden dark:border dark:border-gray-800 dark:bg-gray-900">
          {figure}
        </div>
      )}

      {/* Open-answer input(s) — an imported maths paper is 35 MCQ + 10 open
          questions, each open one worth a third of the paper between its
          a/b sub-parts. Grading stays entirely server-side. */}
      {currentQuestion.isOpenQuestion ? (
        <div className="space-y-4 pt-6">
          {openSubParts.length > 0 ? (
            openSubParts.map((part) => (
              <div key={part.id} className="neu-raised space-y-3 rounded-[24px] p-4 sm:p-5 dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-brand-900 px-2 font-display text-sm font-semibold text-white dark:bg-brand-500">
                    {part.label})
                  </span>
                  {typeof part.points === 'number' && (
                    <span className="neu-inset-sm rounded-full px-2.5 py-1 text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{formatPoints(part.points)} ball</span>
                  )}
                </div>
                {part.questionText && (
                  <QuestionStem text={part.questionText} className="text-base leading-relaxed text-gray-900 dark:text-white/90" />
                )}
                <label className="flex max-w-[420px] flex-col gap-2">
                  <span className="text-[15px] font-semibold text-gray-900 dark:text-white/90">Javobingiz</span>
                  <input
                    type="text"
                    value={subPartAnswer(userAnswers[currentQuestion.id], part.id)}
                    onChange={(event) => handleSubPartChange(part.id, event.target.value)}
                    placeholder="Javobni kiriting"
                    className="neu-inset h-[54px] w-full rounded-[14px] px-4 text-lg font-medium text-gray-900 outline-none placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-950 dark:text-white/90"
                  />
                </label>
              </div>
            ))
          ) : (
            <label className="flex max-w-[420px] flex-col gap-2">
              <span className="text-[15px] font-semibold text-gray-900 dark:text-white/90">Javobingiz</span>
              <input
                type="text"
                value={openAnswerText(userAnswers[currentQuestion.id])}
                onChange={(event) => handleOpenTextChange(event.target.value)}
                placeholder="Javobni kiriting"
                className="neu-inset h-[54px] w-full rounded-[14px] px-4 text-lg font-medium text-gray-900 outline-none placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-950 dark:text-white/90"
              />
            </label>
          )}
          <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">
            Javobni son yoki qisqa ifoda ko‘rinishida yozing. 25/2, 12.5 va 12,5 teng hisoblanadi.
          </p>
        </div>
      ) : (
        <div className={`grid gap-2.5 pt-6 ${hasFigure ? 'md:grid-cols-2 lg:grid-cols-1' : 'md:grid-cols-2 xl:grid-cols-1'}`}>
          {currentQuestion.options.map((option) => {
            const isSelected = selectedOptionId(userAnswers[currentQuestion.id]) === option.id;
            const isStruck = struckOptions[currentQuestion.id]?.includes(option.id) ?? false;
            return (
              <div key={option.id} className="flex items-center gap-2 sm:gap-3">
                <button
                  onClick={() => handleSelectOption(option.id)}
                  aria-pressed={isSelected}
                  className={`relative flex min-h-[60px] min-w-0 flex-1 items-center gap-3.5 rounded-[14px] px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'neu-inset-sm outline outline-2 outline-offset-[-2px] outline-brand-500 dark:bg-brand-500/15'
                      : isStruck
                        ? 'neu-surface border-[1.5px] border-dashed border-gray-300 hover:border-gray-400 dark:border-gray-700 dark:bg-transparent'
                        : 'neu-raised-sm hover:outline hover:outline-[1.5px] hover:outline-offset-[-1.5px] hover:outline-brand-300 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:hover:border-brand-400'
                  }`}
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    isSelected
                      ? 'bg-brand-500 text-white'
                      : isStruck
                        ? 'border-[1.5px] border-gray-400 text-gray-500 dark:border-gray-600 dark:text-gray-400'
                        : 'border-[1.5px] border-gray-900 text-gray-900 dark:border-gray-300 dark:text-white/90'
                  }`}>
                    {option.id}
                  </span>
                  <span className={`min-w-0 text-base font-medium sm:text-lg ${isStruck ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white/90'}`}><MathText text={option.text} /></span>
                  {isStruck && (
                    <>
                      <span aria-hidden="true" className="pointer-events-none absolute inset-x-2.5 top-1/2 h-[2px] bg-gray-700 dark:bg-gray-300" />
                      <span className="sr-only">(chiqarilgan)</span>
                    </>
                  )}
                </button>
                {(strikeMode || isStruck) && (
                  <button
                    onClick={() => toggleStrike(currentQuestion.id, option.id)}
                    aria-pressed={isStruck}
                    aria-label={isStruck ? `${option.id} variantini qaytarish` : `${option.id} variantini chiqarib tashlash`}
                    className="neu-raised-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm sm:w-[92px] dark:bg-transparent dark:text-white/90 dark:hover:bg-gray-800"
                  >
                    {isStruck ? (
                      <>
                        <RotateCcw className="h-5 w-5 sm:hidden" aria-hidden="true" />
                        <span className="hidden underline sm:inline">Qaytarish</span>
                      </>
                    ) : (
                      <span className="relative flex h-[30px] w-[30px] items-center justify-center rounded-full border-[1.5px] border-gray-900 text-xs font-bold dark:border-gray-300">
                        {option.id}
                        <span className="absolute -inset-x-[5px] top-1/2 h-[2px] bg-current" />
                      </span>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="animate-fade-in">
      {createPortal(
        <div className="neu-surface fixed inset-0 z-50 flex flex-col font-outfit text-gray-900 dark:bg-gray-950 dark:text-white/90">
          {/* Exam-hall top bar */}
          <header className="flex h-14 shrink-0 items-center gap-3 bg-brand-900 px-3 text-white sm:h-16 sm:px-8 dark:bg-brand-950">
            <div className="flex min-w-0 flex-1 basis-0 items-center gap-2 sm:gap-3">
              <button
                onClick={() => { setExitError(null); setShowExitModal(true); }}
                aria-label="Imtihondan chiqish"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
              <span className="truncate text-sm font-semibold sm:text-[15px]" title={mockDef.title}>{mockDef.title}</span>
            </div>
            <div
              role="timer"
              aria-label={`Qolgan vaqt ${formatTime(remainingSeconds)}`}
              className={`shrink-0 font-display text-xl font-semibold tabular-nums tracking-tight sm:text-2xl ${isLowTime ? 'animate-pulse text-error-300' : 'text-white'}`}
            >
              {formatTime(remainingSeconds)}
            </div>
            <div className="flex flex-1 basis-0 justify-end">
              <button
                onClick={() => setShowConfirmModal(true)}
                className="flex h-10 items-center gap-2 rounded-xl bg-error-500 px-3.5 text-sm font-semibold text-white hover:bg-error-600 sm:h-[42px] sm:px-5 sm:text-[15px]"
              >
                <Check className="hidden h-4 w-4 sm:block" />
                <span><span className="hidden lg:inline">Imtihonni </span>yakunlash</span>
              </button>
            </div>
          </header>

          {/* Question area */}
          {hasFigure ? (
            <main className="min-h-0 flex-1 lg:grid lg:grid-cols-2">
              <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto border-r-[1.5px] border-dashed border-gray-300 p-8 lg:flex dark:border-r-4 dark:border-solid dark:border-gray-800 dark:bg-gray-900/40">
                <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Rasm</span>
                <div className="flex flex-1 items-center justify-center rounded-[24px] bg-white p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
                  {figure}
                </div>
              </aside>
              <div ref={questionPaneRef} className="h-full min-h-0 overflow-y-auto">
                {questionBody}
              </div>
            </main>
          ) : (
            <main ref={questionPaneRef} className="min-h-0 flex-1 overflow-y-auto">
              {questionBody}
            </main>
          )}

          {/* Bottom bar */}
          <footer className="neu-raised-sm relative flex h-[72px] shrink-0 items-center gap-2 px-3 sm:h-20 sm:gap-3 sm:px-8 dark:border-t-[1.5px] dark:border-dashed dark:border-gray-700 dark:bg-gray-950">
            <div className="flex flex-1 basis-0 items-center">
              {prevButton('flex sm:hidden')}
              <span className="hidden text-[15px] text-gray-500 sm:inline dark:text-gray-400">
                {answeredCount} / {questions.length} javob berildi
              </span>
            </div>
            <button
              onClick={() => setShowQuestionGrid((open) => !open)}
              aria-expanded={showQuestionGrid}
              aria-label="Savollar xaritasi"
              className="neu-primary-shadow flex h-[52px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[14px] bg-brand-900 px-4 text-white hover:bg-brand-800 sm:px-[18px] dark:bg-brand-500"
            >
              <span className="font-display text-[17px] font-semibold tabular-nums">
                {currentIndex + 1}<span className="opacity-65">/{questions.length}</span>
              </span>
              {showQuestionGrid ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
            <div className="flex flex-1 basis-0 justify-end gap-2.5">
              {prevButton('hidden sm:flex')}
              <button
                onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                disabled={currentIndex === questions.length - 1}
                className="neu-primary-shadow flex h-12 items-center gap-1 rounded-xl bg-brand-500 px-4 text-[15px] font-semibold text-white hover:bg-brand-600 disabled:opacity-40 sm:px-6"
              >
                Keyingi <ChevronRight className="h-4 w-4 sm:hidden" />
              </button>
            </div>
          </footer>

          {/* Question navigator */}
          {showQuestionGrid && (
            <>
              <div className="absolute inset-0 z-10" onClick={() => setShowQuestionGrid(false)} aria-hidden="true" />
              <div
                role="dialog"
                aria-label="Savollar xaritasi"
                className="absolute bottom-[84px] left-1/2 z-20 flex max-h-[calc(100%-160px)] w-[calc(100%-24px)] max-w-[640px] -translate-x-1/2 flex-col gap-4 overflow-y-auto rounded-[28px] neu-raised p-5 sm:bottom-24 sm:p-6 dark:border dark:border-gray-800 dark:bg-gray-900"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-[17px] font-semibold text-brand-900 dark:text-white">{questions.length} ta topshiriq</span>
                  <button
                    onClick={() => setShowQuestionGrid(false)}
                    aria-label="Yopish"
                    className="neu-raised-sm flex h-9 w-9 items-center justify-center rounded-[10px] text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:bg-gray-800 dark:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {([
                    ['all', `Hammasi (${questions.length})`],
                    ['empty', `Javobsiz (${emptyCount})`],
                    ['flag', `Belgilangan (${flaggedIds.filter((id) => questions.some((q) => q.id === id)).length})`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setNavFilter(key)}
                      className={`h-9 rounded-full px-3.5 text-sm ${
                        navFilter === key
                          ? 'neu-inset-sm font-semibold text-brand-600 dark:bg-brand-500 dark:text-white'
                          : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {mcqEntries.length > 0 && (
                  <>
                    {openEntries.length > 0 && <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Test qismi, {rangeLabel(mcqEntries)}</span>}
                    <div className="grid grid-cols-6 gap-[7px] sm:grid-cols-12">
                      {mcqEntries.map(({ q, idx }) => navCell(q, idx))}
                    </div>
                  </>
                )}
                {openEntries.length > 0 && (
                  <>
                    <span className="text-sm font-semibold text-gray-500 dark:text-gray-400">Ochiq javobli qism, {rangeLabel(openEntries)}</span>
                    <div className="grid grid-cols-6 gap-[7px] sm:grid-cols-12">
                      {openEntries.map(({ q, idx }) => navCell(q, idx))}
                    </div>
                  </>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-3 dark:border-t text-[13px] text-gray-500 dark:border-gray-800 dark:text-gray-400">
                  <span className="flex items-center gap-1.5"><span className="neu-primary-shadow h-3.5 w-3.5 rounded bg-brand-500" />Javob berilgan</span>
                  <span className="flex items-center gap-1.5"><span className="neu-raised-sm h-3.5 w-3.5 rounded dark:border-[1.5px] dark:border-dashed dark:border-gray-400" />Javobsiz</span>
                  <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-[3px] bg-warning-500" />Belgilangan</span>
                  <span className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded outline outline-2 outline-offset-1 outline-brand-500 dark:outline-white" />Hozirgi</span>
                </div>
              </div>
            </>
          )}
        </div>,
        document.body
      )}

      {/* Exit Confirmation Modal — leaving forfeits the attempt on the server
          (DELETE .../attempts/:attemptId with forfeit), so the paper is
          released instead of holding the mock hostage until its clock runs
          out. Portalled after the exam hall so it stacks above it. */}
      {showExitModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-950/50 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" aria-labelledby="mock-exit-title" className="neu-modal w-full max-w-md space-y-4 rounded-[28px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
            <h4 id="mock-exit-title" className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Imtihondan chiqasizmi?</h4>
            <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">
              Chiqsangiz bu urinish yopiladi va berilgan javoblar baholanmaydi. Ammo imtihon bloklanib qolmaydi — istagan paytda uni boshidan boshlashingiz mumkin. Javoblaringizni saqlash uchun avval “Imtihonni yakunlash” tugmasini bosing.
            </p>
            {exitError && (
              <p role="alert" className="rounded-xl border border-error-200 bg-error-50 p-3 text-sm font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">{exitError}</p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                onClick={() => setShowExitModal(false)}
                disabled={isExiting}
                className="neu-raised-sm h-12 rounded-xl px-5 text-sm font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm disabled:opacity-50 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                Imtihonda qolaman
              </button>
              <button
                onClick={handleConfirmExit}
                disabled={isExiting}
                className="flex h-12 items-center gap-2 rounded-xl bg-error-500 px-5 text-sm font-semibold text-white hover:bg-error-600 disabled:opacity-60"
              >
                {isExiting && <Loader2 className="w-4 h-4 animate-spin" />}
                Chiqaman va urinishni yopaman
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Submit Confirmation Modal — same portal, same reason. */}
      {showConfirmModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-950/50 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" aria-labelledby="mock-submit-title" className="neu-modal w-full max-w-md space-y-4 rounded-[28px] p-6 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
            <h4 id="mock-submit-title" className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Imtihonni yakunlaysizmi?</h4>
            <div className="flex items-baseline justify-center gap-1">
              <span className="font-display text-4xl font-semibold tracking-tight text-brand-900 dark:text-white">{answeredCount}</span>
              <span className="text-base text-gray-500 dark:text-gray-400">/ {questions.length} javob berildi</span>
            </div>
            <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">
              Yuborilgach, ball va sertifikat darajangiz hisoblanadi.
            </p>
            {questions.length - answeredCount > 0 && (
              <button
                onClick={() => { setShowConfirmModal(false); setNavFilter('empty'); setShowQuestionGrid(true); }}
                disabled={isSubmitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-[1.5px] border-warning-300 bg-warning-50 px-3 text-sm font-semibold text-warning-800 dark:border-warning-500/40 dark:bg-warning-500/15 dark:text-warning-300"
              >
                <AlertTriangle className="h-4 w-4" />
                {questions.length - answeredCount} ta javobsiz savolni ko‘rish
              </button>
            )}

            {submitError && (
              <p role="alert" className="rounded-xl border border-error-200 bg-error-50 p-3 text-sm font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">{submitError}</p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
                className="neu-raised-sm h-12 rounded-xl px-5 text-sm font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm disabled:opacity-50 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                Imtihonga qaytish
              </button>
              <button
                onClick={() => {
                  setSubmitError(null);
                  setShowConfirmModal(false);
                  handleSubmitExam();
                }}
                disabled={isSubmitting}
                className="neu-primary-shadow flex h-12 items-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Tasdiqlash va yuborish
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
};
