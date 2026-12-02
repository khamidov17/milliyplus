import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Bookmark,
  ChevronLeft,
  CheckCircle2,
  Check,
  X,
  Loader2,
  Flag,
  Headphones,
  BookOpen,
  PenTool,
  Lightbulb
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { QuestionDiagram } from '../QuestionDiagram';
import { playCorrectChime } from '../../lib/sounds';
import { logQuestionView } from '../../lib/questionViews';
import { MathText } from '../MathText';
import { QuestionStem } from '../QuestionStem';
import { api } from '../../lib/api';
import type { Question } from '../../types';
import { WritingFeedbackPanel } from '../../features/subjects/english/WritingFeedbackPanel';

/**
 * English material is rendered inside the normal protected practice session,
 * rather than a separate client-only workspace. That keeps the timer,
 * refresh recovery and final submission path identical to other subjects.
 * Audio is requested only after the server verifies the question belongs to
 * the student's own session; the Storage object path is never in this view.
 */
const EnglishAssessmentContext: React.FC<{ question: Question; practiceSessionId: string }> = ({ question, practiceSessionId }) => {
  const context = question.authoringContext;
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioState, setAudioState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [audioRetry, setAudioRetry] = useState(0);
  const isListening = context?.module === 'listening';

  useEffect(() => {
    let cancelled = false;
    setAudioUrl(null);
    if (!isListening) {
      setAudioState('idle');
      return;
    }
    setAudioState('loading');
    api.get<{ url: string }>(`/api/questions/${question.id}/audio-url?practiceSessionId=${encodeURIComponent(practiceSessionId)}`)
      .then(({ url }) => {
        if (!cancelled) {
          setAudioUrl(url);
          setAudioState('idle');
        }
      })
      .catch(() => {
        if (!cancelled) setAudioState('error');
      });
    return () => { cancelled = true; };
  }, [audioRetry, isListening, practiceSessionId, question.id]);

  if (!context?.module) return null;
  const ModuleIcon = context.module === 'listening' ? Headphones : context.module === 'writing' ? PenTool : BookOpen;
  const moduleLabel = context.module === 'listening' ? 'Tinglash' : context.module === 'writing' ? 'Yozish' : 'O‘qish';

  return (
    <div className="overflow-hidden rounded-[24px] neu-raised dark:border dark:border-gray-800 dark:bg-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-4 dark:border-b dark:border-gray-800 dark:bg-gray-800/60 dark:pb-3 dark:pt-3">
        <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-900 dark:text-brand-300"><ModuleIcon className="h-4 w-4" /> {moduleLabel} topshirig‘i</span>
        {(context.minWords || context.maxWords) && <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">{context.minWords && context.maxWords ? `${context.minWords}–${context.maxWords}` : context.minWords ? `kamida ${context.minWords}` : `ko‘pi bilan ${context.maxWords}`} so‘z</span>}
      </div>
      <div className="space-y-3 px-5 py-4">
        {context.title && <h2 className="text-base font-semibold tracking-tight text-brand-900 dark:text-white">{context.title}</h2>}
        {context.instructions && <p className="whitespace-pre-line text-sm leading-6 text-gray-700 dark:text-gray-200">{context.instructions}</p>}
        {context.passageText && <div className="whitespace-pre-line border-l-2 border-brand-500 pl-4 text-[15px] leading-7 text-gray-800 dark:text-gray-100">{context.passageText}</div>}
        {isListening && (audioState === 'loading' ? <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><Loader2 className="h-4 w-4 animate-spin" /> Audio tayyorlanmoqda…</p> : audioUrl ? <audio controls preload="metadata" onError={() => { setAudioUrl(null); setAudioState('error'); }} className="w-full" src={audioUrl}>Brauzeringiz audio tinglashni qo‘llamaydi.</audio> : <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-700 dark:text-rose-300"><span>Audio hozir ochilmadi.</span><button type="button" onClick={() => setAudioRetry((value) => value + 1)} className="rounded-xl neu-raised-sm px-3 py-1.5 text-xs font-semibold transition hover:text-rose-800 active:neu-inset-sm dark:border-[1.5px] dark:border-rose-700 dark:bg-gray-900 dark:hover:bg-rose-950/30">Qayta urinish</button></div>)}
        {context.module === 'writing' && <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300"><p>Javobingiz brauzerda qoralama sifatida saqlanadi va “Tekshirish” tugmasi orqali sessiyaga yuboriladi. Yozma ish avtomatik to‘g‘ri yoki noto‘g‘ri deb baholanmaydi va test aniqligiga qo‘shilmaydi.</p>{context.rubric && <div className="rounded-2xl neu-inset-sm p-3.5 text-gray-800 dark:bg-gray-800 dark:text-gray-100"><p className="font-semibold text-brand-900 dark:text-white">Baholash mezonlari</p><p className="mt-1 whitespace-pre-line leading-5">{context.rubric}</p></div>}</div>}
      </div>
    </div>
  );
};

/**
 * Optional hooks the backend wiring supplies. Each control is hidden when its
 * prop is absent, so this view renders the same as before without them.
 */
export interface PracticeSessionViewProps {
  /** X button in the top bar. Leaves the session unfinished (resumable), never cancels it. */
  onExit?: () => void;
  /** "Maslahat": resolves to the hint text for this question, or null when it has none. */
  onHint?: (questionId: string) => Promise<string | null>;
  /** "Bilmayman": records the question as a skipped (wrong) answer. The session in context must reflect it once this resolves. */
  onSkip?: (questionId: string) => Promise<void>;
}

export const PracticeSessionView: React.FC<PracticeSessionViewProps> = ({ onExit, onHint, onSkip }) => {
  const {
    activePracticeSession,
    updateActiveSessionAnswer,
    finishActivePracticeSession,
    toggleBookmark,
    isBookmarked,
    getSubjectInfo,
    reportQuestion
  } = useApp();

  // On a fresh start these are both just 0 (no answers yet). On a page
  // refresh mid-session, PracticeContainer already has the restored session
  // (GET /api/practice-sessions/active — answers and time_spent_seconds are
  // real, persisted server-side) by the time this mounts, but the timer and
  // "which question am I on" are local UI state that isn't part of that
  // payload — without seeding them here they silently snapped back to 0/Q1
  // on every refresh, which read as "my answers got lost" even though nothing
  // was actually lost server-side.
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (!activePracticeSession) return 0;
    const firstUnanswered = activePracticeSession.questions.findIndex(
      (q) => !activePracticeSession.answers[q.id]
    );
    return firstUnanswered === -1 ? Math.max(0, activePracticeSession.questions.length - 1) : firstUnanswered;
  });
  const [elapsedSeconds, setElapsedSeconds] = useState(() => activePracticeSession?.timeSpentSeconds ?? 0);
  const [questionStartTime, setQuestionStartTime] = useState(Date.now());
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Course Challenge picks are optimistic: the pick shows at once and saves in
  // the background (AppContext chains the PATCHes in order). Gating the next
  // question's options on the previous save used to swallow a quick tap on a
  // slow connection.
  const [ccPicks, setCcPicks] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [ccSavesInFlight, setCcSavesInFlight] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  // Picked but not yet submitted — nothing is graded/revealed until the
  // student presses "Tekshirish" (Check). Resets whenever the question
  // changes (see the effect below).
  const [pendingOptionId, setPendingOptionId] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const draftStorageKey = activePracticeSession ? `practice-open-drafts:${activePracticeSession.id}` : '';
  const [pendingAnswerText, setPendingAnswerText] = useState(() => {
    if (!activePracticeSession) return '';
    try {
      const currentQuestion = activePracticeSession.questions.find((question) => !activePracticeSession.answers[question.id]);
      if (!currentQuestion?.isOpenQuestion) return '';
      const saved = sessionStorage.getItem(`practice-open-drafts:${activePracticeSession.id}`);
      const drafts = saved ? JSON.parse(saved) as Record<string, string> : {};
      return typeof drafts[currentQuestion.id] === 'string' ? drafts[currentQuestion.id] : '';
    } catch {
      return '';
    }
  });
  // A question with sub-parts (imported mock papers' Q36-45 shape: a), b)…)
  // uses this instead of pendingAnswerText — one text value per sub-part id,
  // the same MockOpenAnswer.subParts shape a mock exam submits.
  const [pendingSubPartAnswers, setPendingSubPartAnswers] = useState<Record<string, string>>(() => {
    if (!activePracticeSession) return {};
    try {
      const currentQuestion = activePracticeSession.questions.find((question) => !activePracticeSession.answers[question.id]);
      if (!currentQuestion?.subParts?.length) return {};
      const saved = sessionStorage.getItem(`practice-subpart-drafts:${activePracticeSession.id}`);
      const drafts = saved ? JSON.parse(saved) as Record<string, Record<string, string>> : {};
      return drafts[currentQuestion.id] ?? {};
    } catch {
      return {};
    }
  });
  // Tracks which question a Check just fired for, so the chime effect below
  // only fires right after a fresh check — not every time a
  // previously-answered question scrolls back into view.
  const justCheckedQuestionId = useRef<string | null>(null);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportComment, setReportComment] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitted, setReportSubmitted] = useState(false);

  const [hints, setHints] = useState<Record<string, string | null>>({});
  const [hintOpenFor, setHintOpenFor] = useState<string | null>(null);
  const [hintLoadingFor, setHintLoadingFor] = useState<string | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);

  // Timer tick effect
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeQuestion = activePracticeSession?.questions[currentIndex];
  const activeAnswer = activeQuestion ? activePracticeSession?.answers[activeQuestion.id] : undefined;
  const activeIsChecking = isSaving;

  // Keyed on the id, not the object: the question object is replaced after
  // every answer save and must not log a second view.
  const activeQuestionId = activeQuestion?.id;
  useEffect(() => {
    if (activeQuestionId) logQuestionView(activeQuestionId);
  }, [activeQuestionId]);

  // Khan Academy-style feedback: a pleasant chime on correct, silence on
  // wrong (never a negative buzzer) — Question Bank only, per the request.
  useEffect(() => {
    if (!activeQuestion || activeIsChecking) return;
    if (justCheckedQuestionId.current !== activeQuestion.id) return;
    justCheckedQuestionId.current = null;
    if (activeAnswer?.isCorrect) playCorrectChime();
  }, [activeQuestion, activeAnswer, activeIsChecking]);

  if (!activePracticeSession) return null;

  const questions = activePracticeSession.questions;
  const currentQuestion = questions[currentIndex];
  if (!currentQuestion) return null;

  const currentAnswer = activePracticeSession.answers[currentQuestion.id];
  const isAnswered = Boolean(currentAnswer);
  const isLastQuestion = currentIndex === questions.length - 1;
  const writingContext = currentQuestion.subjectId === 'english' && currentQuestion.authoringContext?.module === 'writing'
    ? currentQuestion.authoringContext
    : undefined;
  const pendingWordCount = pendingAnswerText.trim() ? pendingAnswerText.trim().split(/\s+/).length : 0;
  const writingEssayText = isAnswered ? currentAnswer?.answerText ?? '' : pendingAnswerText;
  const meetsWritingWordBounds = !writingContext
    || ((!writingContext.minWords || pendingWordCount >= writingContext.minWords)
      && (!writingContext.maxWords || pendingWordCount <= writingContext.maxWords));

  // Course Challenge (topicId 'all' + difficulty 'mixed' + mode 'practice' —
  // the same combination student.ts's server route treats as the diverse
  // sample, see selectDiverseCourseChallengeSet) grades everything at the
  // end like a mock exam, not per question: no Check button, no per-question
  // reveal, and picking an option can be changed anytime before moving on.
  const isCourseChallenge =
    activePracticeSession.topicId === 'all' &&
    activePracticeSession.difficulty === 'mixed' &&
    activePracticeSession.mode === 'practice' &&
    // English includes open writing tasks. It must retain the normal
    // check-and-save control rather than entering the multiple-choice-only
    // end-of-paper Course Challenge interaction.
    activePracticeSession.subjectId !== 'english' && !questions.some((q) => q.isOpenQuestion);

  const readOpenDraft = (questionId: string): string => {
    try {
      const raw = sessionStorage.getItem(draftStorageKey);
      const drafts = raw ? JSON.parse(raw) as Record<string, string> : {};
      return typeof drafts[questionId] === 'string' ? drafts[questionId] : '';
    } catch {
      return '';
    }
  };

  const saveOpenDraft = (questionId: string, value: string) => {
    try {
      const raw = sessionStorage.getItem(draftStorageKey);
      const drafts = raw ? JSON.parse(raw) as Record<string, string> : {};
      if (value) drafts[questionId] = value;
      else delete drafts[questionId];
      sessionStorage.setItem(draftStorageKey, JSON.stringify(drafts));
    } catch {
      // Browser storage can be disabled. The in-memory input remains usable
      // and the explicit server submission path still works.
    }
  };

  const subPartDraftStorageKey = activePracticeSession ? `practice-subpart-drafts:${activePracticeSession.id}` : '';

  const readSubPartDrafts = (questionId: string): Record<string, string> => {
    try {
      const raw = sessionStorage.getItem(subPartDraftStorageKey);
      const drafts = raw ? JSON.parse(raw) as Record<string, Record<string, string>> : {};
      return drafts[questionId] ?? {};
    } catch {
      return {};
    }
  };

  const saveSubPartDrafts = (questionId: string, value: Record<string, string>) => {
    try {
      const raw = sessionStorage.getItem(subPartDraftStorageKey);
      const drafts = raw ? JSON.parse(raw) as Record<string, Record<string, string>> : {};
      const hasAny = Object.values(value).some((entry) => entry.trim());
      if (hasAny) drafts[questionId] = value;
      else delete drafts[questionId];
      sessionStorage.setItem(subPartDraftStorageKey, JSON.stringify(drafts));
    } catch {
      // Browser storage can be disabled — see saveOpenDraft.
    }
  };

  const goToQuestion = (idx: number) => {
    setCurrentIndex(idx);
    setQuestionStartTime(Date.now());
    setPendingOptionId(null);
    const next = activePracticeSession.questions[idx];
    const nextUnanswered = next && !activePracticeSession.answers[next.id];
    setPendingAnswerText(nextUnanswered && next.isOpenQuestion && !next.subParts?.length ? readOpenDraft(next.id) : '');
    setPendingSubPartAnswers(nextUnanswered && next.subParts?.length ? readSubPartDrafts(next.id) : {});
    setShowReportModal(false);
    setReportComment('');
    setReportError(null);
    setReportSubmitted(false);
    setHintOpenFor(null);
    setHintError(null);
  };

  const handleOptionPick = async (optionId: 'A' | 'B' | 'C' | 'D') => {
    if (isFinishing) return;
    if (isCourseChallenge) {
      // Answer is recorded immediately (same server call as everywhere
      // else — real correctness is graded server-side regardless), but
      // never revealed here; only the finish screen shows results.
      const questionId = currentQuestion.id;
      const timeSpent = Math.max(1, Math.round((Date.now() - questionStartTime) / 1000));
      const isCorrect = optionId === currentQuestion.correctOptionId;
      setCcPicks((prev) => ({ ...prev, [questionId]: optionId }));
      setCcSavesInFlight((n) => n + 1); setSaveError(null);
      try { await updateActiveSessionAnswer(questionId, optionId, isCorrect, timeSpent); }
      catch {
        setCcPicks((prev) => {
          if (prev[questionId] !== optionId) return prev;
          const next = { ...prev };
          delete next[questionId];
          return next;
        });
        setSaveError('Javob saqlanmadi. Shu javobni qayta tanlang.');
      }
      finally { setCcSavesInFlight((n) => n - 1); }
      return;
    }
    if (isSaving) return;
    if (isAnswered) return; // already checked — locked in
    setPendingOptionId(optionId);
  };

  const hasSubParts = Boolean(currentQuestion.subParts?.length);
  // All-or-nothing: practice has no partial-credit storage (is_correct is a
  // bare boolean — see the server route), so every sub-part needs a value
  // before Check is even enabled, same as a plain open question needs text.
  const subPartsFilled = hasSubParts
    ? currentQuestion.subParts!.every((part) => (pendingSubPartAnswers[part.id] ?? '').trim())
    : false;

  const handleCheckAnswer = async () => {
    if (isSaving || isFinishing || !meetsWritingWordBounds) return;
    if (isAnswered || (currentQuestion.isOpenQuestion ? (hasSubParts ? !subPartsFilled : !pendingAnswerText.trim()) : !pendingOptionId)) return;
    const timeSpent = Math.max(1, Math.round((Date.now() - questionStartTime) / 1000));
    // The server always recomputes the real correctness from the answer key
    // and ignores this value (see PATCH /practice-sessions/:id/answer) — it
    // only drives the immediate local highlight before that response lands.
    const isCorrect = !currentQuestion.isOpenQuestion && pendingOptionId === currentQuestion.correctOptionId;
    justCheckedQuestionId.current = currentQuestion.id;
    setIsSaving(true); setSaveError(null);
    try {
    await updateActiveSessionAnswer(
      currentQuestion.id,
      currentQuestion.isOpenQuestion ? null : pendingOptionId,
      isCorrect,
      timeSpent,
      currentQuestion.isOpenQuestion && !hasSubParts ? pendingAnswerText.trim() : undefined,
      currentQuestion.isOpenQuestion && hasSubParts ? pendingSubPartAnswers : undefined
    );
    if (currentQuestion.isOpenQuestion) {
      if (hasSubParts) saveSubPartDrafts(currentQuestion.id, {});
      else saveOpenDraft(currentQuestion.id, '');
    }
    } catch { setSaveError('Javob saqlanmadi. Javobingiz shu yerda — qayta urinib ko‘ring.'); }
    finally { setIsSaving(false); }
  };

  const handleSubmitReport = async () => {
    if (!reportComment.trim()) return;
    setIsSubmittingReport(true);
    setReportError(null);
    try {
      await reportQuestion(currentQuestion.id, reportComment.trim());
      setReportSubmitted(true);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Xabar yuborilmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleNext = () => {
    if (isLastQuestion) {
      setShowFinishConfirm(true);
      return;
    }
    goToQuestion(currentIndex + 1);
  };

  const handlePrev = () => {
    if (currentIndex > 0) goToQuestion(currentIndex - 1);
  };

  const formatTime = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const answeredCount = isCourseChallenge
    ? new Set([...Object.keys(activePracticeSession.answers), ...Object.keys(ccPicks)]).size
    : Object.keys(activePracticeSession.answers).length;
  // The server hasn't confirmed grading yet — correctOptionId only gets
  // revealed on this question once the real answer lands (see loadFullSession
  // server-side), so briefly after pressing Check there's a gap where
  // isAnswered is true but we don't know the real outcome yet. Show a
  // neutral "checking" state instead of guessing (and possibly flashing the
  // wrong color) during that gap.
  const isChecking = isSaving;

  // Real display name, not the raw topic_id slug (e.g.
  // "mathematics_ildizlar_ildizlarga_oid_formulalarning_qo_llanilishi") —
  // look it up from the subject's real topic list the same way the topic
  // grid does, falling back to the slug only if a topic was somehow
  // deleted out from under an in-progress session.
  const currentSubjectInfo = getSubjectInfo(currentQuestion.subjectId);
  const currentTopicName =
    currentSubjectInfo.topics.find((t) => t.id === currentQuestion.topicId)?.name ?? currentQuestion.topicId;


  const sessionSubjectInfo = getSubjectInfo(activePracticeSession.subjectId);
  const sessionTitle = activePracticeSession.topicId !== 'all'
    ? sessionSubjectInfo.topics.find((t) => t.id === activePracticeSession.topicId)?.name ?? currentTopicName
    : isCourseChallenge
      ? `Kurs sinovi · ${sessionSubjectInfo.name}`
      : sessionSubjectInfo.name;
  const correctSoFar = Object.values(activePracticeSession.answers).filter((a) => a.isCorrect).length;

  const hintAvailable = Boolean(onHint) && !isCourseChallenge && !isAnswered;
  const skipAvailable = Boolean(onSkip) && !isCourseChallenge && !isAnswered;
  const hintOpen = hintOpenFor === currentQuestion.id;
  const hintLoading = hintLoadingFor === currentQuestion.id;
  const hintText = hints[currentQuestion.id];

  const handleHint = async () => {
    if (!onHint) return;
    const questionId = currentQuestion.id;
    if (hintOpenFor === questionId) {
      setHintOpenFor(null);
      return;
    }
    setHintOpenFor(questionId);
    setHintError(null);
    if (questionId in hints) return;
    setHintLoadingFor(questionId);
    try {
      const text = await onHint(questionId);
      setHints((prev) => ({ ...prev, [questionId]: text }));
    } catch {
      setHintError('Maslahat yuklanmadi. Qayta urinib ko‘ring.');
    } finally {
      setHintLoadingFor((prev) => (prev === questionId ? null : prev));
    }
  };

  const handleSkip = async () => {
    if (!onSkip || isSaving || isFinishing || isAnswered) return;
    const questionId = currentQuestion.id;
    setIsSaving(true); setSaveError(null);
    try {
      await onSkip(questionId);
      setPendingOptionId(null);
      setHintOpenFor(null);
      if (currentQuestion.isOpenQuestion) {
        if (hasSubParts) saveSubPartDrafts(questionId, {});
        else saveOpenDraft(questionId, '');
      }
    } catch { setSaveError('Javob saqlanmadi. Qayta urinib ko‘ring.'); }
    finally { setIsSaving(false); }
  };

  const showFeedback = isAnswered && !isChecking && !isCourseChallenge;
  const isSkipped = isAnswered && (currentQuestion.isOpenQuestion ? !currentAnswer?.answerText : currentAnswer?.selectedOptionId === null);
  const checkDisabled = isSaving || isFinishing || (currentQuestion.isOpenQuestion ? (hasSubParts ? !subPartsFilled : !pendingAnswerText.trim() || !meetsWritingWordBounds) : !pendingOptionId);
  const compactOptions = !currentQuestion.isOpenQuestion && currentQuestion.options.every((option) => option.text.length <= 14);

  type DotState = 'current' | 'right' | 'wrong' | 'done' | 'empty';
  const dotState = (questionId: string, idx: number): DotState => {
    const answer = activePracticeSession.answers[questionId] ?? (ccPicks[questionId] ? { isCorrect: false, gradingStatus: 'ungraded' as const } : undefined);
    const revealed = answer && !isCourseChallenge && answer.gradingStatus !== 'ungraded' && !(idx === currentIndex && isChecking);
    if (idx === currentIndex && !revealed) return 'current';
    if (!answer) return 'empty';
    if (!revealed) return 'done';
    return answer.isCorrect ? 'right' : 'wrong';
  };
  const DOT_FILL: Record<DotState, string> = {
    current: 'border-[3px] border-brand-500 neu-raised-sm dark:bg-gray-900',
    right: 'bg-success-500',
    wrong: 'bg-error-500',
    done: 'bg-brand-500',
    empty: 'neu-inset-sm dark:bg-gray-700',
  };
  const SEGMENT_FILL: Record<DotState, string> = { ...DOT_FILL, current: 'bg-brand-500' };
  const dotSize = questions.length <= 12 ? 'h-[18px] w-[18px]' : questions.length <= 20 ? 'h-3.5 w-3.5' : 'h-2.5 w-2.5';
  const dotGap = questions.length <= 12 ? 'gap-2' : questions.length <= 20 ? 'gap-1.5' : 'gap-1';

  const secondaryBtn = 'inline-flex h-12 items-center justify-center gap-2 rounded-2xl neu-raised-sm px-4 text-[15px] font-semibold text-gray-900 transition enabled:hover:text-brand-700 enabled:active:neu-inset-sm disabled:cursor-not-allowed disabled:opacity-40 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-gray-800 dark:enabled:hover:text-white sm:h-[52px] sm:px-5';
  const primaryBtn = 'inline-flex h-12 min-w-[132px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 text-[15px] font-semibold text-white neu-primary-shadow transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:bg-brand-100 disabled:text-brand-500 disabled:shadow-none dark:disabled:bg-brand-500/20 dark:disabled:text-brand-300 sm:h-[52px] sm:flex-none sm:text-base';
  const iconBtn = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl neu-raised-sm text-gray-900 transition hover:text-brand-700 active:neu-inset-sm aria-pressed:neu-inset-sm dark:bg-gray-800 dark:text-white/90 dark:hover:bg-gray-700';

  const questionStem = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[15px] font-semibold tracking-tight text-brand-900 dark:text-brand-300">
          {currentIndex + 1}-savol, {questions.length} tadan
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {currentSubjectInfo.name} · {currentQuestion.subtopic || currentTopicName}
        </span>
      </div>
      {currentQuestion.subjectId === 'english' && <EnglishAssessmentContext question={currentQuestion} practiceSessionId={activePracticeSession.id} />}
      {/* questionText IS the Uzbek text for the real ~37k-question bank
          (verified live) — no separate English/Uzbek pair to show. The
          rare exception was a handful of leftover English seed questions
          on legacy stub topics, now excluded from every sampling path
          (see LEGACY_STUB_TOPIC_IDS server-side), so there's nothing left
          that would need a second-language fallback here. */}
      <QuestionStem
        text={currentQuestion.questionText}
        className="text-lg leading-relaxed text-gray-900 dark:text-white/90 sm:text-xl lg:text-[22px] lg:leading-[1.6]"
      />
      {currentQuestion.svgDiagramType && (
        <figure className="m-0 rounded-[24px] neu-inset p-4 dark:bg-gray-900">
          <QuestionDiagram type={currentQuestion.svgDiagramType} />
        </figure>
      )}
    </div>
  );

  const inputClass = 'w-full rounded-2xl neu-inset px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-brand-500 disabled:text-gray-600 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:disabled:bg-gray-800 dark:disabled:text-gray-300';

  const answerArea = currentQuestion.isOpenQuestion && hasSubParts ? (
    <div className="flex flex-col gap-4">
      {/* Once answered, the server's stored answerText is "a) …; b) …"
          in the same order these sub-parts render in — split back by
          index rather than re-parsing the label, since a student's own
          answer text could itself contain "; ". */}
      {currentQuestion.subParts!.map((part, index) => {
        const answeredValue = isAnswered
          ? (currentAnswer?.answerText ?? '').split('; ')[index]?.replace(/^[^)]*\)\s*/, '') ?? ''
          : pendingSubPartAnswers[part.id] ?? '';
        return (
          <div key={part.id} className="flex flex-col gap-2">
            <label htmlFor={`sub-part-${part.id}`} className="flex items-baseline gap-2 text-[15px] text-gray-900 dark:text-white/90">
              <span className="font-display text-sm font-semibold text-brand-900 dark:text-brand-300">{part.label})</span>
              <MathText text={part.questionText} className="inline font-medium" />
            </label>
            <input
              id={`sub-part-${part.id}`}
              type="text"
              value={answeredValue}
              onChange={(event) => {
                const next = { ...pendingSubPartAnswers, [part.id]: event.target.value };
                setPendingSubPartAnswers(next);
                saveSubPartDrafts(currentQuestion.id, next);
              }}
              disabled={isAnswered || isSaving}
              placeholder="Javobingiz"
              className={`h-14 ${inputClass}`}
            />
          </div>
        );
      })}
    </div>
  ) : currentQuestion.isOpenQuestion ? (
    <div className="flex flex-col gap-2.5">
      <label htmlFor="open-answer" className="text-sm font-semibold text-gray-500 dark:text-gray-400">Javobingiz</label>
      <textarea
        id="open-answer"
        rows={currentQuestion.authoringContext?.questionType === 'essay' ? 8 : 3}
        value={isAnswered ? currentAnswer?.answerText ?? '' : pendingAnswerText}
        onChange={(event) => {
          const value = event.target.value;
          setPendingAnswerText(value);
          saveOpenDraft(currentQuestion.id, value);
        }}
        disabled={isAnswered || isSaving}
        placeholder="Javobni kiriting…"
        className={`${inputClass} rounded-[20px] p-4`}
      />
      {writingContext && !isAnswered && <p className={`text-xs font-semibold ${meetsWritingWordBounds ? 'text-success-700 dark:text-success-300' : 'text-warning-700 dark:text-warning-300'}`}>{pendingWordCount} so‘z{writingContext.minWords || writingContext.maxWords ? ` · ${writingContext.minWords && writingContext.maxWords ? `${writingContext.minWords}–${writingContext.maxWords}` : writingContext.minWords ? `kamida ${writingContext.minWords}` : `ko‘pi bilan ${writingContext.maxWords}`} so‘z talab qilinadi` : ''}</p>}
      {writingContext && (
        <WritingFeedbackPanel
          className="neu-inset !rounded-[24px] !border-transparent !bg-[var(--neu-bg)] dark:!border-gray-800 dark:!bg-gray-900"
          taskKey={currentQuestion.id}
          wordCount={writingEssayText.trim() ? writingEssayText.trim().split(/\s+/).length : 0}
          request={() => ({
            taskType: writingContext.taskType || writingContext.title || 'English writing task',
            promptText: currentQuestion.questionText,
            instructions: writingContext.instructions,
            rubric: writingContext.rubric,
            minWords: writingContext.minWords,
            maxWords: writingContext.maxWords,
            studentEssay: writingEssayText,
          })}
        />
      )}
    </div>
  ) : (
    <div className={`grid gap-3 ${compactOptions ? 'grid-cols-2 sm:grid-cols-1' : 'grid-cols-1'}`}>
      {currentQuestion.options.map((option) => {
        const isPending = !isAnswered && pendingOptionId === option.id;
        const isSelected = (isCourseChallenge ? ccPicks[currentQuestion.id] ?? currentAnswer?.selectedOptionId : currentAnswer?.selectedOptionId) === option.id;
        const isCorrectOption = option.id === currentQuestion.correctOptionId;
        // Course Challenge never reveals correctness here — grading only
        // shows up on the finish screen, same as a real exam.
        const showResult = showFeedback;
        const isPicked = isCourseChallenge && isSelected;
        // isChecking + isSelected deliberately reuses the exact same
        // "selected" look as isPending — the round trip to grade an answer
        // can take a moment, and downgrading the visual here made it look
        // like the pick got lost. Only the small spinner changes once the
        // real result lands.
        const looksSelected = isPending || (isChecking && isSelected) || isPicked;
        const isRight = showResult && isCorrectOption;
        const isWrong = showResult && isSelected && !currentAnswer?.isCorrect;

        const rowTone = isRight
          ? 'neu-inset-sm border-2 border-success-500 bg-success-50 dark:bg-success-500/15'
          : isWrong
          ? 'neu-inset-sm border-2 border-error-500 bg-error-50 dark:bg-error-500/15'
          : looksSelected
          ? 'neu-inset-sm border-2 border-brand-500 dark:bg-brand-500/15'
          : showResult
          ? 'neu-surface border-2 border-transparent opacity-50 dark:border-gray-800 dark:bg-gray-900'
          : 'neu-raised-sm border-2 border-transparent enabled:hover:border-brand-300 dark:border-gray-800 dark:bg-gray-900 dark:enabled:hover:border-brand-500/60';
        const chipTone = isRight
          ? 'bg-success-500 text-white'
          : isWrong
          ? 'bg-error-500 text-white'
          : looksSelected
          ? 'bg-brand-500 text-white'
          : 'neu-inset-sm text-gray-900 dark:bg-gray-800 dark:text-white/90';

        return (
          <button
            key={option.id}
            type="button"
            onClick={() => handleOptionPick(option.id)}
            disabled={isCourseChallenge ? isFinishing : isSaving || isFinishing || isAnswered}
            aria-pressed={looksSelected || isSelected}
            className={`flex min-h-14 w-full items-center gap-3 rounded-[18px] px-3.5 py-3 text-left text-gray-900 transition disabled:cursor-default dark:text-white/90 sm:gap-4 sm:px-4 lg:min-h-16 ${rowTone}`}
          >
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-sm font-semibold ${chipTone}`}>
              {isRight ? <Check className="h-4 w-4" strokeWidth={3} aria-label="To'g'ri" /> : isWrong ? <X className="h-4 w-4" strokeWidth={3} aria-label="Noto'g'ri" /> : option.id}
            </span>
            <span className="min-w-0 flex-1 text-base font-medium lg:text-lg"><MathText text={option.text} /></span>
            {isChecking && isSelected && !isCourseChallenge && (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-500 dark:text-brand-400" />
            )}
            {isRight && <span className="hidden shrink-0 text-sm font-semibold text-success-700 dark:text-success-300 sm:inline">To'g'ri javob</span>}
            {isWrong && <span className="hidden shrink-0 text-sm font-semibold text-error-700 dark:text-error-300 sm:inline">Siz tanladingiz</span>}
          </button>
        );
      })}
    </div>
  );

  const hintPanel = hintOpen && !isAnswered && (
    <div role="note" className="flex flex-col gap-1.5 rounded-[24px] bg-warning-50 px-4 py-4 dark:bg-warning-500/10 sm:px-5">
      <span className="text-sm font-bold text-warning-800 dark:text-warning-300">Maslahat</span>
      {hintLoading ? (
        <span className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><Loader2 className="h-4 w-4 animate-spin" /> Yuklanmoqda…</span>
      ) : hintError ? (
        <span className="text-sm text-error-700 dark:text-error-300">{hintError}</span>
      ) : (
        <span className="whitespace-pre-line text-base leading-relaxed text-gray-900 dark:text-white/90">
          {hintText ? <MathText text={hintText} /> : 'Bu savol uchun maslahat yo‘q.'}
        </span>
      )}
    </div>
  );

  const feedbackTone = writingContext || currentAnswer?.isCorrect;
  const feedbackTitle = writingContext
    ? 'Yozma javob saqlandi. Test aniqligiga qo‘shilmaydi.'
    : currentAnswer?.isCorrect
    ? currentQuestion.isOpenQuestion ? "To'g'ri javob" : "To'g'ri"
    : isSkipped
    ? currentQuestion.explanation ? 'Javob berilmadi. Yechimni ko‘ring' : 'Javob berilmadi'
    : currentQuestion.isOpenQuestion
    ? 'Javob mos kelmadi'
    : currentQuestion.explanation ? "Xato. Yechimni ko'ring" : 'Xato';

  const feedbackBox = showFeedback && (
    <div
      role="status"
      className={`flex flex-col gap-2.5 rounded-[24px] px-4 py-4 sm:px-5 ${feedbackTone ? 'bg-success-50 dark:bg-success-500/10' : 'neu-raised dark:border dark:border-gray-800 dark:bg-gray-900'}`}
    >
      <span className={`flex items-center gap-2 font-display text-base font-semibold tracking-tight ${feedbackTone ? 'text-success-700 dark:text-success-300' : 'text-error-700 dark:text-error-300'}`}>
        {feedbackTone ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <X className="h-5 w-5 shrink-0" />}
        {feedbackTitle}
      </span>
      {!writingContext && currentQuestion.explanation && (
        <div className="whitespace-pre-line text-base leading-relaxed text-gray-900 dark:text-white/90 lg:text-[17px]">
          <MathText text={currentQuestion.explanation} />
        </div>
      )}
      <button
        type="button"
        onClick={() => setShowReportModal(true)}
        className="self-start text-sm text-gray-600 underline-offset-2 hover:text-gray-800 hover:underline dark:text-gray-400 dark:hover:text-gray-200"
      >
        Savolda xato bormi?
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto neu-surface text-gray-900 dark:bg-gray-950 dark:text-white/90">
      {/* Focused session: no sidebar/header — this layer covers the app
          chrome, so its own top bar is sticky to the top of this scroller. */}
      <header className="sticky top-0 z-20 shrink-0 neu-surface px-4 py-3 dark:border-b dark:border-gray-800 dark:bg-gray-900 sm:px-6 lg:px-10 lg:py-4">
        <div className="flex items-center gap-3 sm:gap-4 lg:gap-6">
          {onExit && (
            <button type="button" onClick={onExit} aria-label="Chiqish" title="Chiqish — javoblaringiz saqlanadi" className={`${iconBtn} sm:h-11 sm:w-11`}>
              <X className="h-5 w-5" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[15px] font-semibold text-gray-900 dark:text-white sm:text-base">{sessionTitle}</span>
            <span className="hidden items-center gap-1.5 truncate text-sm text-gray-500 dark:text-gray-400 sm:flex">
              {questions.length} ta savol, vaqt cheklanmagan
              <span aria-hidden>·</span>
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">{formatTime(elapsedSeconds)}</span>
            </span>
          </div>

          <div className={`hidden max-w-[420px] flex-wrap items-center justify-end lg:flex ${dotGap}`}>
            {questions.map((q, idx) => {
              const state = dotState(q.id, idx);
              const ring = idx === currentIndex && state !== 'current' ? 'ring-2 ring-brand-500 ring-offset-2 ring-offset-[color:var(--neu-bg)] dark:ring-offset-gray-900' : '';
              const dot = <span className={`block shrink-0 rounded-full ${dotSize} ${DOT_FILL[state]} ${ring}`} />;
              return isCourseChallenge ? (
                <button key={q.id} type="button" onClick={() => goToQuestion(idx)} title={`${idx + 1}-savol`} aria-label={`${idx + 1}-savol`} aria-current={idx === currentIndex ? 'step' : undefined} className="rounded-full p-0.5">
                  {dot}
                </button>
              ) : (
                <span key={q.id} title={`${idx + 1}-savol`} aria-label={`${idx + 1}-savol`}>{dot}</span>
              );
            })}
          </div>

          <span className="shrink-0 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
            {isCourseChallenge ? `${answeredCount}/${questions.length}` : `${correctSoFar} to'g'ri`}
          </span>
          <button type="button" onClick={() => setShowFinishConfirm(true)} className="hidden shrink-0 text-sm font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-400 sm:inline">
            Natija
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => setShowReportModal(true)} className={`${iconBtn} hover:!text-error-600`} title="Savol haqida xabar berish" aria-label="Savol haqida xabar berish">
              <Flag className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => toggleBookmark(currentQuestion.id)}
              className={`${iconBtn} ${isBookmarked(currentQuestion.id) ? 'text-warning-700 dark:!bg-warning-500/15' : ''}`}
              title="Savolni saqlash"
              aria-label="Savolni saqlash"
              aria-pressed={isBookmarked(currentQuestion.id)}
            >
              <Bookmark className={`h-4 w-4 ${isBookmarked(currentQuestion.id) ? 'fill-warning-500 text-warning-600' : ''}`} />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-1 sm:gap-1.5 lg:hidden">
          {questions.map((q, idx) => {
            const state = dotState(q.id, idx);
            const bar = <span className={`block h-1.5 w-full rounded-full ${SEGMENT_FILL[state]}`} />;
            return isCourseChallenge ? (
              <button key={q.id} type="button" onClick={() => goToQuestion(idx)} aria-label={`${idx + 1}-savol`} aria-current={idx === currentIndex ? 'step' : undefined} className="-my-2 flex-1 py-2">
                {bar}
              </button>
            ) : (
              <span key={q.id} aria-label={`${idx + 1}-savol`} className="flex-1">{bar}</span>
            );
          })}
        </div>
      </header>

      <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:pb-10 lg:pt-8">
        <div className="mx-auto grid w-full max-w-[1080px] grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-x-8">
          <div className="lg:col-span-5">{questionStem}</div>
          <div className="flex flex-col gap-3 lg:col-span-7 lg:pt-10">
            {answerArea}
            {hintPanel}
            {feedbackBox}
          </div>
        </div>
      </main>

      <footer className="sticky bottom-0 z-20 shrink-0 rounded-t-[24px] neu-raised-sm px-4 py-3 dark:rounded-none dark:border-t dark:border-gray-800 dark:bg-gray-900 sm:px-6 lg:px-10 lg:py-4">
        {isCourseChallenge ? (
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={handlePrev} disabled={currentIndex === 0} className={secondaryBtn}>
              <ChevronLeft className="h-4 w-4" /> Oldingisi
            </button>
            {isLastQuestion ? (
              <button type="button" onClick={() => setShowFinishConfirm(true)} className={primaryBtn}>Yakunlash</button>
            ) : (
              <button type="button" onClick={handleNext} className={primaryBtn}>Keyingi savol</button>
            )}
          </div>
        ) : (
          /* Nothing is graded until Tekshirish; once answered the same
             button becomes "Keyingi savol"/"Yakunlash". There is
             deliberately no way to the next question without checking this
             one (or answering "Bilmayman" where the app supports it). */
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {currentIndex > 0 && (
                <button type="button" onClick={handlePrev} className={`${secondaryBtn} !px-3 sm:!px-4`} aria-label="Oldingisi">
                  <ChevronLeft className="h-4 w-4" /><span className="hidden sm:inline">Oldingisi</span>
                </button>
              )}
              {hintAvailable && (
                <button
                  type="button"
                  onClick={handleHint}
                  aria-expanded={hintOpen}
                  aria-label="Maslahat"
                  className={`${secondaryBtn} !px-3 sm:!px-4 aria-expanded:neu-inset-sm ${hintOpen ? '!text-warning-800 dark:!border-warning-500 dark:!bg-warning-500/15 dark:!text-warning-300' : ''}`}
                >
                  <Lightbulb className="h-4 w-4" /><span className="hidden sm:inline">Maslahat</span>
                </button>
              )}
            </div>
            <div className="flex flex-1 items-center justify-end gap-2 sm:gap-3">
              {skipAvailable && (
                <button type="button" onClick={handleSkip} disabled={isSaving || isFinishing} className={secondaryBtn}>
                  Bilmayman
                </button>
              )}
              {isAnswered && !isChecking ? (
                <button type="button" onClick={handleNext} className={primaryBtn}>
                  {isLastQuestion ? 'Yakunlash' : 'Keyingi savol'}
                </button>
              ) : (
                <button type="button" onClick={handleCheckAnswer} disabled={checkDisabled || isAnswered} className={primaryBtn}>
                  {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Tekshirish
                </button>
              )}
            </div>
          </div>
        )}
      </footer>

      {(isSaving || ccSavesInFlight > 0 || saveError) && (
        <div role="status" className="fixed bottom-24 left-1/2 z-30 max-w-sm -translate-x-1/2 rounded-2xl neu-raised-sm px-4 py-3 text-sm text-gray-900 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-white/90">
          {isSaving || ccSavesInFlight > 0 ? 'Javob saqlanmoqda…' : saveError}
        </div>
      )}

      {/* Modals portal to <body>, above this z-[60] layer. */}
      {showFinishConfirm && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-[28px] neu-modal p-6 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
            <h4 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Mashqni yakunlaysizmi?</h4>
            {finishError && <p role="alert" className="text-sm text-error-600">{finishError}</p>}
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Siz {questions.length} tadan {answeredCount} ta savolga javob berdingiz. Natijalar hisobotini ko'rishga ishonchingiz komilmi?
            </p>
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                disabled={isFinishing} onClick={() => setShowFinishConfirm(false)}
                className={secondaryBtn}
              >
                Yechishni davom ettirish
              </button>
              <button
                type="button"
                disabled={isFinishing || isSaving || ccSavesInFlight > 0 || Boolean(saveError)}
                onClick={async () => {
                  setIsFinishing(true); setFinishError(null);
                  try { await finishActivePracticeSession(); setShowFinishConfirm(false); }
                  catch { setFinishError('Natija saqlanmadi. Qayta urinib ko‘ring — javoblaringiz saqlanib turibdi.'); }
                  finally { setIsFinishing(false); }
                }}
                className={primaryBtn}
              >
                {isFinishing ? "Saqlanmoqda…" : "Ha, yakunlash"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showReportModal && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-[28px] neu-modal p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
            {reportSubmitted ? (
              <div className="space-y-3 py-2 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-success-600" />
                <h4 className="text-base font-semibold text-gray-900 dark:text-white/90">Xabaringiz yuborildi</h4>
                <p className="text-sm text-gray-500 dark:text-gray-400">Rahmat! Jamoamiz tez orada ko'rib chiqadi.</p>
                <button type="button" onClick={() => setShowReportModal(false)} className={primaryBtn}>
                  Yopish
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between pb-1 dark:border-b dark:border-gray-800 dark:pb-3">
                  <h4 className="flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white/90">
                    <Flag className="h-4 w-4 text-error-600" /> Savol haqida xabar berish
                  </h4>
                  <button type="button" onClick={() => setShowReportModal(false)} className="text-sm font-semibold text-brand-500 dark:text-brand-400">
                    Yopish
                  </button>
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Savolda xato bormi? Nima noto'g'ri ekanini yozing — superadmin darhol xabar oladi.
                </p>
                <textarea
                  value={reportComment}
                  onChange={(e) => setReportComment(e.target.value)}
                  placeholder="Masalan: javob varianti noto'g'ri, formula chiqmayapti..."
                  rows={4}
                  className={`${inputClass} p-3 text-sm`}
                />
                {reportError && <p className="text-sm font-semibold text-error-700">{reportError}</p>}
                <button
                  type="button"
                  onClick={handleSubmitReport}
                  disabled={!reportComment.trim() || isSubmittingReport}
                  className={`${primaryBtn} w-full sm:w-full`}
                >
                  {isSubmittingReport ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Yuborish'}
                </button>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
