import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowRight, Award, BookOpen, Check, Clock, Minus, PenTool, X } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { MasteryLevel, UserAnswer } from '../../types';
import { MASTERY_STYLES } from '../../pages/Lessons/mastery';
import { MathText } from '../MathText';
import { PracticeSessionReview } from './PracticeSessionReview';
import { CourseChallengeResult, type CourseChallengeAnswerOutcome } from '../CourseChallenge';
import { useCourseChallengeUnits } from '../../hooks/useRegiston';

/** One topic's mastery level before and after this session. */
export interface PracticeMasteryChange {
  topicId: string;
  topicName: string;
  from: MasteryLevel;
  to: MasteryLevel;
}

export interface PracticeFinishViewProps {
  /** Hidden when absent or empty. One entry renders the large card; several render a list (Course Challenge). */
  masteryChanges?: PracticeMasteryChange[];
}

// The mastery "mosaic" tints from the style guide: outlined = not yet
// graded, Anor tint = weak, Firuza tints from learning up to mastered.
const MOSAIC_TILE: Record<MasteryLevel, string> = {
  untouched: 'neu-inset-sm dark:border-[3px] dark:border-gray-600',
  started: 'border-[3px] border-[#0C9C94]',
  weak: 'bg-[#F4C6D2]',
  learning: 'bg-[#BFE6E3]',
  strong: 'bg-[#5CC3BC]',
  mastered: 'bg-[#0C9C94]',
};
const LEVEL_RANK: Record<MasteryLevel, number> = { untouched: 0, started: 1, weak: 1, learning: 2, strong: 3, mastered: 4 };
const NEXT_LEVEL: Partial<Record<MasteryLevel, MasteryLevel>> = { untouched: 'learning', started: 'learning', weak: 'learning', learning: 'strong', strong: 'mastered' };

const direction = (change: PracticeMasteryChange) => Math.sign(LEVEL_RANK[change.to] - LEVEL_RANK[change.from]);

const MasteryTile: React.FC<{ level: MasteryLevel; size: string }> = ({ level, size }) => (
  <span
    title={MASTERY_STYLES[level].label}
    aria-label={MASTERY_STYLES[level].label}
    className={`box-border inline-block shrink-0 ${size} ${MOSAIC_TILE[level]}`}
  />
);

export const PracticeFinishView: React.FC<PracticeFinishViewProps> = ({ masteryChanges }) => {
  const {
    activePracticeSession,
    practiceHistory,
    cancelActivePracticeSession,
    startPracticeSession,
    setActiveTab,
    wrongQuestionIds,
    getSubjectInfo
  } = useApp();

  const [showReview, setShowReview] = useState(false);
  const [reviewFocusId, setReviewFocusId] = useState<string | undefined>(undefined);

  useEffect(() => {
    // Fire confetti celebration if accuracy >= 80, respecting prefers-reduced-motion
    if (typeof window !== 'undefined') {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Will be calculated below, ensure totalCount > 0 first
      const sess = activePracticeSession;
      if (sess && sess.questions.length > 0 && !prefersReducedMotion) {
        const answers = Object.values(sess.answers);
        const correct = answers.filter((a) => a.isCorrect).length;
        const acc = Math.round((correct / sess.questions.length) * 100);
        if (acc >= 80) {
          confetti({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.6 }
          });
        }
      }
    }
  }, [activePracticeSession]);

  // Hooks can't sit below the early return, so the course-challenge test is
  // repeated here in its cheap form; the full one is isCourseChallenge below.
  const courseChallengeUnits = useCourseChallengeUnits(
    activePracticeSession?.id,
    Boolean(activePracticeSession && activePracticeSession.topicId === 'all' && activePracticeSession.difficulty === 'mixed')
  );

  if (!activePracticeSession) return null;

  const answersList: UserAnswer[] = Object.values(activePracticeSession.answers);
  const totalCount = activePracticeSession.questions.filter((q) => q.authoringContext?.module !== 'writing').length;
  const writingCount = activePracticeSession.questions.filter((q) => q.authoringContext?.module === 'writing' && activePracticeSession.answers[q.id]?.answerText).length;

  // finishActivePracticeSession posts the session to the server and swaps
  // this in once the real, authoritative result lands (see AppContext) —
  // prefer it over the local numbers below, which are only ever an
  // optimistic placeholder for the instant before that response arrives.
  const serverResult = practiceHistory.find((r) => r.sessionId === activePracticeSession.id);

  const correctCount = serverResult?.correctAnswers ?? answersList.filter((a) => a.isCorrect).length;
  // Answered-but-wrong only, never omitted (see migration 0029) — the
  // fallback mirrors that by counting real wrong answers, not "not correct".
  const wrongCount = serverResult?.wrongAnswers ?? answersList.filter((a) => !a.isCorrect && a.gradingStatus !== 'ungraded').length;
  const omittedCount = Math.max(0, totalCount - correctCount - wrongCount);
  const accuracy = serverResult?.accuracy ?? (totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0);
  // Matches src/server/lib/xp.ts's calculateXp exactly (0 for 0 correct —
  // no flat "participation" bonus, unlike the old formula this replaced,
  // which awarded +20 XP even on an all-wrong run).
  const xpEarned = serverResult?.xpEarned ?? (correctCount > 0 ? Math.round(correctCount * (correctCount === totalCount ? 2.5 : 2)) : 0);

  const subjectObj = getSubjectInfo(activePracticeSession.subjectId);
  const recommendedTopicId = serverResult?.recommendedTopicId;
  const timeSpent = serverResult?.timeSpentSeconds ?? activePracticeSession.timeSpentSeconds;
  const timeLabel = `${Math.floor(timeSpent / 60)} daq ${timeSpent % 60} son`;

  const isCourseChallenge =
    activePracticeSession.topicId === 'all' &&
    activePracticeSession.difficulty === 'mixed' &&
    activePracticeSession.mode === 'practice' &&
    // Same condition PracticeSessionView uses: English / open-answer runs keep
    // the normal check-as-you-go flow and the normal result screen.
    activePracticeSession.subjectId !== 'english' &&
    !activePracticeSession.questions.some((q) => q.isOpenQuestion);
  const sessionTitle = activePracticeSession.topicId !== 'all'
    ? subjectObj.topics.find((t) => t.id === activePracticeSession.topicId)?.name ?? serverResult?.topicName ?? subjectObj.name
    : isCourseChallenge
      ? `Kurs sinovi · ${subjectObj.name}`
      : subjectObj.name;

  const handleRetry = () => {
    startPracticeSession(
      activePracticeSession.subjectId,
      activePracticeSession.topicId,
      activePracticeSession.difficulty,
      activePracticeSession.totalQuestions,
      'practice'
    );
  };

  const handleReviewMistakes = () => {
    if (wrongQuestionIds.length > 0) {
      startPracticeSession(
        activePracticeSession.subjectId,
        'all',
        'mixed',
        Math.min(10, wrongQuestionIds.length),
        'wrong_questions'
      );
    } else {
      setActiveTab('practice');
    }
  };

  const handleContinuePractice = () => {
    cancelActivePracticeSession();
    setActiveTab('practice');
  };

  const handleRecommendedTopic = () => {
    if (recommendedTopicId) {
      startPracticeSession(activePracticeSession.subjectId, recommendedTopicId, 'mixed', 10, 'practice');
      return;
    }
    handleReviewMistakes();
  };

  const openReview = (questionId?: string) => {
    setReviewFocusId(questionId);
    setShowReview(true);
  };

  type Outcome = 'right' | 'wrong' | 'omitted' | 'writing';
  const outcomes = activePracticeSession.questions.map((q) => {
    const answer = activePracticeSession.answers[q.id];
    const outcome: Outcome = q.authoringContext?.module === 'writing'
      ? 'writing'
      : !answer ? 'omitted' : answer.isCorrect ? 'right' : answer.gradingStatus === 'ungraded' ? 'writing' : 'wrong';
    return { question: q, outcome };
  });
  const missed = outcomes
    .map((entry, idx) => ({ ...entry, number: idx + 1 }))
    .filter((entry) => entry.outcome === 'wrong' || entry.outcome === 'omitted');

  const OUTCOME_TILE: Record<Outcome, string> = {
    right: 'bg-success-500 text-white',
    wrong: 'bg-error-500 text-white',
    omitted: 'neu-inset-sm text-gray-500 dark:bg-gray-700 dark:text-gray-300',
    writing: 'bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300',
  };
  const OUTCOME_LABEL: Record<Outcome, string> = {
    right: "To'g'ri",
    wrong: "Noto'g'ri",
    omitted: "O'tkazib yuborilgan",
    writing: 'Yozma javob',
  };
  const OutcomeIcon: Record<Outcome, React.ElementType> = { right: Check, wrong: X, omitted: Minus, writing: PenTool };
  const tileSize = outcomes.length > 20 ? 'h-7 w-7 rounded-md sm:h-8 sm:w-8' : 'h-8 w-8 rounded-lg sm:h-10 sm:w-10 sm:rounded-[9px]';

  const changes = masteryChanges ?? [];

  const secondaryBtn = 'inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl neu-raised-sm px-6 text-base font-semibold text-gray-900 transition hover:text-brand-700 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-gray-800 dark:hover:text-white';
  const primaryBtn = 'inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-brand-500 px-6 text-base font-semibold text-white neu-primary-shadow transition hover:bg-brand-600';

  const header = (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 neu-surface px-4 dark:border-b dark:border-gray-800 dark:bg-gray-900 sm:h-[72px] sm:px-6 lg:px-10">
      <span className="truncate text-base font-semibold text-gray-900 dark:text-white">{sessionTitle}</span>
      <button
        type="button"
        onClick={handleContinuePractice}
        aria-label="Yopish"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl neu-raised-sm text-gray-900 transition hover:text-brand-700 active:neu-inset-sm dark:bg-gray-800 dark:text-white/90 dark:hover:bg-gray-700"
      >
        <X className="h-5 w-5" />
      </button>
    </header>
  );

  if (isCourseChallenge && !showReview) {
    const answerStrip: CourseChallengeAnswerOutcome[] = activePracticeSession.questions.map((q) => {
      const answer = activePracticeSession.answers[q.id];
      return !answer ? 'unanswered' : answer.isCorrect ? 'correct' : 'wrong';
    });
    return (
      <div className="fixed inset-0 z-[60] overflow-y-auto neu-surface dark:bg-gray-950">
        <CourseChallengeResult
          subjectName={subjectObj.name}
          correct={correctCount}
          total={totalCount}
          answers={answerStrip}
          units={courseChallengeUnits}
          onClose={() => {
            cancelActivePracticeSession();
            setActiveTab('course_challenge');
          }}
          onHome={() => {
            cancelActivePracticeSession();
            setActiveTab('dashboard');
          }}
          onReview={() => openReview()}
        />
      </div>
    );
  }

  if (showReview) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto neu-surface dark:bg-gray-950">
        {header}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <PracticeSessionReview session={activePracticeSession} onBack={() => setShowReview(false)} focusQuestionId={reviewFocusId} />
        </main>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto neu-surface text-gray-900 dark:bg-gray-950 dark:text-white/90">
      {header}

      <main className="flex flex-1 justify-center px-4 pb-8 pt-8 sm:px-6 lg:px-10 lg:pt-12">
        <div className="flex w-full max-w-[760px] flex-col items-center gap-6 sm:gap-7">
          {/* Score */}
          <div className="flex flex-col items-center gap-1 sm:flex-row sm:items-baseline sm:gap-3.5">
            <span className="font-display text-[56px] font-bold leading-none tracking-[-0.03em] text-brand-900 dark:text-white sm:text-[76px]">
              {totalCount ? `${correctCount} / ${totalCount}` : '—'}
            </span>
            <span className="text-base text-gray-500 dark:text-gray-400 sm:text-xl">to'g'ri javob</span>
          </div>

          {/* Question-by-question mosaic */}
          <div role="list" aria-label="Savollar natijasi" className="flex max-w-[560px] flex-wrap justify-center gap-1.5 sm:gap-2">
            {outcomes.map(({ question, outcome }, idx) => {
              const Icon = OutcomeIcon[outcome];
              return (
                <span
                  key={question.id}
                  role="listitem"
                  title={`${idx + 1}-savol: ${OUTCOME_LABEL[outcome]}`}
                  aria-label={`${idx + 1}-savol: ${OUTCOME_LABEL[outcome]}`}
                  className={`flex items-center justify-center ${tileSize} ${OUTCOME_TILE[outcome]}`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} aria-hidden />
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-gray-500 dark:text-gray-400">
            <span><span className="font-semibold text-gray-900 dark:text-white">{totalCount ? `${accuracy}%` : '—'}</span> aniqlik</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" /> {timeLabel}</span>
            <span className="inline-flex items-center gap-1.5"><Award className="h-4 w-4 text-warning-500" /> <span className="font-semibold text-gray-900 dark:text-white">+{xpEarned}</span> XP</span>
            {omittedCount > 0 && <span>{omittedCount} ta o'tkazib yuborilgan</span>}
          </div>

          {writingCount > 0 && (
            <p className="w-full rounded-[20px] bg-brand-50 p-4 text-sm leading-relaxed text-brand-900 dark:bg-brand-500/10 dark:text-brand-200">
              {writingCount} ta yozma javob saqlandi. Yozma ishlar test aniqligi va XP hisobiga qo‘shilmaydi. Ularni “Barcha savollar” orqali ko‘rishingiz mumkin.
            </p>
          )}

          {/* Mastery change */}
          {changes.length === 1 && (() => {
            const change = changes[0];
            const dir = direction(change);
            const toLabel = MASTERY_STYLES[change.to].label;
            const next = NEXT_LEVEL[change.to];
            return (
              <section className="flex w-full items-center gap-4 rounded-[28px] neu-raised px-5 py-5 dark:border dark:border-gray-800 dark:bg-gray-900 sm:gap-[22px] sm:px-7 sm:py-[26px]">
                <MasteryTile level={change.from} size="h-10 w-10 rounded-[10px] sm:h-14 sm:w-14 sm:rounded-xl" />
                <ArrowRight className="h-5 w-5 shrink-0 text-gray-500" aria-hidden />
                <MasteryTile level={change.to} size="h-10 w-10 rounded-[10px] sm:h-14 sm:w-14 sm:rounded-xl" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-display text-base font-semibold tracking-tight text-brand-900 dark:text-white sm:text-xl">
                    {dir > 0 ? `${toLabel} darajasiga ko'tarildingiz` : dir < 0 ? `${toLabel} darajasiga tushdingiz` : `Daraja o'zgarmadi: ${toLabel}`}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-gray-400 sm:text-[15px]">
                    {change.topicName}.{next ? ` Keyingi daraja: ${MASTERY_STYLES[next].label}.` : ''}
                  </span>
                </div>
              </section>
            );
          })()}

          {changes.length > 1 && (
            <section className="flex w-full flex-col rounded-[28px] neu-raised px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900 sm:px-7 sm:py-5">
              <span className="pb-1.5 text-[15px] font-semibold text-gray-500 dark:text-gray-400">Ko'nikma darajalari</span>
              {changes.map((change) => {
                const dir = direction(change);
                return (
                  <div key={change.topicId} className="flex items-center gap-3 py-3 dark:border-t dark:border-gray-800">
                    <MasteryTile level={change.from} size="h-6 w-6 rounded-md" />
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden />
                    <MasteryTile level={change.to} size="h-6 w-6 rounded-md" />
                    <span className="min-w-0 flex-1 truncate text-[15px]">{change.topicName}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${dir > 0 ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300' : dir < 0 ? 'bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300' : 'neu-inset-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
                      {dir > 0 ? "ko'tarildi" : dir < 0 ? 'pasaydi' : "o'zgarmadi"}
                    </span>
                  </div>
                );
              })}
            </section>
          )}

          {/* Mistakes, question by question */}
          <section className="flex w-full flex-col rounded-[28px] neu-raised px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900 sm:px-7 sm:py-5">
            <span className="pb-1.5 text-[15px] font-semibold text-gray-500 dark:text-gray-400">
              {missed.length > 0 ? 'Xato qilganlaringiz' : totalCount > 0 ? "Hamma javoblar to'g'ri" : 'Savollar'}
            </span>
            {missed.map(({ question, outcome, number }) => (
              <div key={question.id} className="flex items-center gap-3.5 py-3 dark:border-t dark:border-gray-800">
                <span
                  title={OUTCOME_LABEL[outcome]}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[13px] font-bold ${OUTCOME_TILE[outcome]}`}
                >
                  {number}
                </span>
                <span className="line-clamp-1 min-w-0 flex-1 text-[15px] sm:text-base">
                  <MathText text={question.questionText} />
                </span>
                <button
                  type="button"
                  onClick={() => openReview(question.id)}
                  className="shrink-0 text-sm font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-400"
                >
                  Yechimni ko'rish
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => openReview()}
              className="self-start pt-2 text-sm font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-400"
            >
              Barcha savollarni ko'rish
            </button>
          </section>

          {/* Recommended next step */}
          <section className="flex w-full flex-col gap-4 rounded-[28px] neu-raised px-5 py-5 dark:border dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:px-7">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl neu-inset-sm text-brand-500 dark:bg-brand-500/15 dark:text-brand-300">
              <BookOpen className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Tavsiya etilgan qadam</span>
              <h4 className="text-base font-semibold text-gray-900 dark:text-white">{recommendedTopicId ? subjectObj.topics.find((topic) => topic.id === recommendedTopicId)?.name ?? 'Tavsiya qilingan mavzu' : 'Xatolarni qayta ko‘ring'}</h4>
              <p className="text-sm text-gray-500 dark:text-gray-400">Keyingi 10 ta savolni aynan shu ehtiyojga mos tanlaymiz.</p>
            </div>
            <button
              type="button"
              onClick={handleRecommendedTopic}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-2xl neu-raised-sm px-5 text-sm font-semibold text-gray-900 transition hover:text-brand-700 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-gray-800 dark:hover:text-white"
            >
              Boshlash
            </button>
          </section>
        </div>
      </main>

      <footer className="sticky bottom-0 z-20 shrink-0 rounded-t-[24px] neu-raised-sm px-4 py-4 dark:rounded-none dark:border-t dark:border-gray-800 dark:bg-gray-900 sm:px-6 lg:px-10 lg:py-[21px]">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={handleReviewMistakes} className={secondaryBtn}>
            Xatolarni ko'rish
          </button>
          <button type="button" onClick={handleRetry} className={secondaryBtn}>
            Yana {activePracticeSession.totalQuestions} ta savol
          </button>
          <button type="button" onClick={handleContinuePractice} className={primaryBtn}>
            Savollar bankiga qaytish
          </button>
        </div>
      </footer>
    </div>
  );
};
