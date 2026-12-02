import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  X,
  Minus,
  ChevronDown,
  Trophy,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import { MockExamResult, Question } from '../../types';

const GRADE_SCALE: MockExamResult['grade'][] = ['F', 'C', 'B', 'B+', 'A', 'A+'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

type ReviewFilter = 'all' | 'wrong' | 'empty';
import { useApp } from '../../context/useApp';
import { api } from '../../lib/api';
import { realExplanation } from '../../lib/questionExplanation';
import { MathText } from '../MathText';
import { QuestionStem } from '../QuestionStem';
import { Avatar } from '../Avatar';
import { hasMockAnswer, openAnswerText, selectedOptionId, subPartAnswer } from './mockAnswers';

interface MockExamResultViewProps {
  result: MockExamResult;
  onBackToMocks: () => void;
}


/** One row of GET /api/mock/:mockId/leaderboard — mirrors the payload in routes/student.ts. */
interface MockLeaderboardEntry {
  id: string;
  name: string;
  avatar: string | null;
  avatarEmoji: string | null;
  subject: string;
  score: number;
  percentage: number;
  grade: string;
  completedAt: string;
  rank: number;
  isCurrentUser: boolean;
}

export const MockExamResultView: React.FC<MockExamResultViewProps> = ({
  result,
  onBackToMocks
}) => {
  const { getTopicName, setPracticePreset, setActiveTab: setAppTab } = useApp();
  // Opened by default: the result screen leads with the per-question review.
  const [showFullReview, setShowFullReview] = useState(true);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  // undefined = the first question in the current filter is open.
  const [expandedId, setExpandedId] = useState<string | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<'results' | 'leaderboard'>('results');
  const [leaderboard, setLeaderboard] = useState<MockLeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [leaderboardUpdatedAt, setLeaderboardUpdatedAt] = useState<Date | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [questionsRetryKey, setQuestionsRetryKey] = useState(0);
  const timeLabel = `${Math.floor(result.timeSpentSeconds / 60)} daq ${result.timeSpentSeconds % 60} son`;
  // Marks are summed server-side from questions.points; a paper whose
  // questions carry no points at all reports none, so the tile is conditional.
  const hasPoints = typeof result.pointsEarned === 'number' && typeof result.pointsMax === 'number' && result.pointsMax > 0;
  const formatPoints = (points: number) => (Math.round(points * 100) / 100).toString().replace('.', ',');
  const recommendedTopicId = useMemo(() => Object.entries(result.topicBreakdown)
    .filter(([, stats]) => stats.total > 0)
    .sort(([, a], [, b]) => (a.correct / a.total) - (b.correct / b.total))[0]?.[0] ?? null, [result.topicBreakdown]);

  const fetchLeaderboard = useCallback(async () => {
    try {
      setLeaderboardLoading(true);
      const res = await api.get<{ items: MockLeaderboardEntry[]; myRank: number | null }>(
        `/api/mock/${result.mockId}/leaderboard?limit=20`
      );
      setLeaderboard(res.items);
      setMyRank(res.myRank);
      setLeaderboardUpdatedAt(new Date());
    } catch (err) {
      console.error('Failed to fetch mock leaderboard:', err);
    } finally {
      setLeaderboardLoading(false);
    }
  }, [result.mockId]);

  // Give the result screen an immediate, visible rank, then refresh it at a
  // deliberately modest cadence while the tab is open. This keeps a live
  // cohort experience without turning every completed test into a hot poll.
  useEffect(() => {
    void fetchLeaderboard();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchLeaderboard();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [fetchLeaderboard]);

  useEffect(() => {
    if (!showFullReview || questions.length > 0 || questionsLoading) return;
    let cancelled = false;
    setQuestionsLoading(true);
    setQuestionsError(null);
    const chunks: string[][] = [];
    const ids = [...new Set(result.questionIds)];
    for (let index = 0; index < ids.length; index += 300) chunks.push(ids.slice(index, index + 300));
    Promise.all(chunks.map((chunk) => api.post<{ items: Question[] }>('/api/questions/by-ids', { ids: chunk })))
      .then((responses) => {
        if (cancelled) return;
        const byId = new Map(responses.flatMap((response) => response.items).map((question) => [question.id, question]));
        setQuestions(result.questionIds.map((id) => byId.get(id)).filter((question): question is Question => Boolean(question)));
      })
      .catch((err) => {
        console.error('Failed to load mock review questions', err);
        if (!cancelled) setQuestionsError("Savollar tahlilini yuklab bo'lmadi.");
      })
      .finally(() => {
        if (!cancelled) setQuestionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // questionsLoading is a re-entry guard, not a trigger; including it would
    // cancel the request immediately when the effect sets it to true.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFullReview, questions.length, result.questionIds, questionsRetryKey]);

  const completedDate = new Date(result.completedAt);
  const completedLabel = Number.isNaN(completedDate.getTime())
    ? null
    : `${completedDate.getDate()}-${MONTHS[completedDate.getMonth()]}`;
  const gradeIndex = GRADE_SCALE.indexOf(result.grade);
  const topicEntries = Object.entries(result.topicBreakdown).filter(([, stats]) => stats.total > 0);

  const reviewRows = questions.map((q, idx) => {
    const answerValue = result.userAnswers[q.id];
    const isOpen = Boolean(q.isOpenQuestion);
    const userChoice = selectedOptionId(answerValue);
    const isAnswered = hasMockAnswer(answerValue);
    const isCorrect = !isOpen && userChoice !== null && userChoice === q.correctOptionId;
    const isWrong = !isOpen && isAnswered && !isCorrect;
    return { q, idx, answerValue, isOpen, userChoice, isAnswered, isCorrect, isWrong };
  });
  const visibleRows = reviewRows.filter((row) =>
    reviewFilter === 'all' || (reviewFilter === 'wrong' && row.isWrong) || (reviewFilter === 'empty' && !row.isAnswered));
  const openRowId = expandedId === undefined ? visibleRows[0]?.q.id ?? null : expandedId;

  const pill = (active: boolean) =>
    `h-9 whitespace-nowrap rounded-full px-3.5 text-sm transition-colors ${
      active
        ? 'neu-inset-sm font-semibold text-brand-600 dark:bg-brand-500 dark:text-white'
        : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
    }`;

  const backToMocks = (
    <button onClick={onBackToMocks} className="flex items-center gap-1.5 text-[15px] font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-300">
      <ArrowLeft className="h-4 w-4" /> Mock imtihonlarga qaytish
    </button>
  );

  return (
    <div className="mx-auto max-w-[1296px] space-y-6 animate-fade-in pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {backToMocks}
        <div className="flex items-center gap-2">
          <button onClick={() => setActiveTab('results')} className={pill(activeTab === 'results')}>Natijalar</button>
          <button onClick={() => setActiveTab('leaderboard')} className={`${pill(activeTab === 'leaderboard')} flex items-center gap-1.5`}>
            <Trophy className="h-4 w-4" /> Reyting{myRank ? ` #${myRank}` : ''}
          </button>
        </div>
      </div>

      {activeTab === 'results' && (
      <>
      {/* Grade hero */}
      <div className="flex flex-col gap-6 rounded-[28px] bg-brand-900 p-6 text-white sm:p-10 lg:flex-row lg:items-center lg:gap-12 dark:bg-brand-950">
        <div className="flex shrink-0 items-end gap-4 lg:w-[200px] lg:flex-col lg:items-start lg:gap-1">
          <span className="font-display text-[88px] font-bold leading-[0.9] tracking-tighter text-success-400 sm:text-[112px]">{result.grade}</span>
          <span className="pb-2 text-[15px] text-white/80 lg:pb-0">taxminiy daraja</span>
        </div>

        <div className="min-w-0 flex-1 space-y-5">
          <div>
            <h2 className="text-xl font-semibold leading-snug tracking-tight text-white sm:text-[28px]">{result.mockTitle}</h2>
            <p className="mt-1.5 text-sm text-white/65">
              {completedLabel ? `${completedLabel}, ` : ''}{timeLabel} ichida yakunlandi
            </p>
          </div>

          {gradeIndex >= 0 && (
            <div className="grid max-w-[660px] grid-cols-6 gap-1.5" aria-label={`Daraja shkalasi: ${result.grade}`}>
              {GRADE_SCALE.map((g, i) => (
                <div key={g} className="space-y-1.5">
                  <div className={`h-3 rounded ${
                    i === gradeIndex ? 'bg-success-400' : i < gradeIndex ? 'bg-brand-500/60' : 'border border-dashed border-white/25'
                  }`} />
                  <span className={`text-xs ${i === gradeIndex ? 'font-bold text-white' : 'text-white/60'}`}>{g}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
            <span>
              <span className="font-display text-2xl font-semibold">{hasPoints ? formatPoints(result.pointsEarned!) : result.score}</span>
              <span className="text-[15px] text-white/70"> / {hasPoints ? formatPoints(result.pointsMax!) : result.maxScore} ball</span>
            </span>
            <span><span className="font-display text-2xl font-semibold">{result.correctAnswers}</span> <span className="text-[15px] text-white/70">to'g'ri</span></span>
            <span><span className="font-display text-2xl font-semibold">{result.wrongAnswers}</span> <span className="text-[15px] text-white/70">xato</span></span>
            <span><span className="font-display text-2xl font-semibold">{result.unanswered}</span> <span className="text-[15px] text-white/70">javobsiz</span></span>
            <span><span className="font-display text-2xl font-semibold">{result.percentage}%</span></span>
          </div>

          <p className="max-w-xl text-xs leading-5 text-white/55">
            Bu mashq sinovining natijasi. U rasmiy Milliy sertifikat bahosi emas va rasmiy imtihon natijasi sifatida ishlatilmaydi.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:w-[250px] lg:flex-col">
          {recommendedTopicId && result.subjectId !== 'all' && (
            <button
              onClick={() => { setPracticePreset({ subjectId: result.subjectId as Exclude<typeof result.subjectId, 'all'>, topicId: recommendedTopicId }); setAppTab('practice'); }}
              className="h-[52px] rounded-xl bg-success-500 px-6 text-[15px] font-semibold text-brand-900 hover:bg-success-400"
            >
              Mashq qilish
            </button>
          )}
          <button
            onClick={() => setActiveTab('leaderboard')}
            className="flex h-[52px] items-center justify-center gap-2 rounded-xl border-[1.5px] border-white/30 px-6 text-[15px] font-semibold text-white hover:bg-white/10"
          >
            <Trophy className="h-4 w-4" />
            {myRank ? `Reytingda #${myRank}` : leaderboardUpdatedAt ? 'Reyting' : 'Reyting yuklanmoqda'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,413px)_minmax(0,1fr)]">
        {/* Topic breakdown mosaic */}
        <div className="neu-raised h-fit min-w-0 space-y-5 rounded-[28px] p-6 sm:p-7 dark:bg-gray-900">
          <h3 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Mavzular bo'yicha</h3>
          {topicEntries.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">Mavzular bo'yicha ma'lumot yo'q.</p>
          ) : (
            <div className="space-y-4">
              {topicEntries.map(([topicId, stats]) => {
                const weak = stats.correct / stats.total < 0.5;
                return (
                  <div key={topicId} className="space-y-2">
                    <div className="flex items-center justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate text-gray-900 dark:text-white/90">{getTopicName(topicId)}</span>
                      <span className={`shrink-0 font-semibold ${weak ? 'text-error-600 dark:text-error-400' : 'text-gray-900 dark:text-white/90'}`}>
                        {stats.correct} / {stats.total}
                      </span>
                    </div>
                    <div className="flex gap-1" aria-hidden="true">
                      {Array.from({ length: stats.total }, (_, i) => (
                        <span key={i} className={`h-3 min-w-0 flex-1 rounded-[3px] ${i < stats.correct ? 'bg-success-500' : 'bg-[#F4C6D2] dark:bg-error-500/30'}`} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {recommendedTopicId && result.subjectId !== 'all' && (
            <div className="neu-inset-sm rounded-2xl p-4 text-[15px] leading-6 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
              Keyingi qadam: {getTopicName(recommendedTopicId)} mavzusidan 10 ta savol. Bu testdagi eng ko‘p ishlash kerak bo‘lgan mavzu.
            </div>
          )}
        </div>

        {/* Per-question review */}
        <div className="neu-raised min-w-0 space-y-5 rounded-[28px] p-5 sm:p-7 dark:bg-gray-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button onClick={() => setShowFullReview(!showFullReview)} className="flex items-center gap-2" aria-expanded={showFullReview}>
              <h3 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Javoblar</h3>
              <ChevronDown className={`h-5 w-5 text-gray-500 transition-transform ${showFullReview ? 'rotate-180' : ''}`} />
            </button>
            {showFullReview && (
              <div className="flex max-w-full gap-2 overflow-x-auto no-scrollbar">
                <button onClick={() => { setReviewFilter('all'); setExpandedId(undefined); }} className={pill(reviewFilter === 'all')}>Hammasi ({result.questionIds.length})</button>
                <button onClick={() => { setReviewFilter('wrong'); setExpandedId(undefined); }} className={pill(reviewFilter === 'wrong')}>Xatolar ({result.wrongAnswers})</button>
                <button onClick={() => { setReviewFilter('empty'); setExpandedId(undefined); }} className={pill(reviewFilter === 'empty')}>Javobsiz ({result.unanswered})</button>
              </div>
            )}
          </div>

          {showFullReview && (
            <div className="space-y-3">
              {questionsLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-brand-500" /></div>}
              {questionsError && (
                <div className="flex items-center gap-2 rounded-2xl border border-error-200 bg-error-50 p-4 text-sm text-error-800 dark:border-error-500/30 dark:bg-error-500/15 dark:text-error-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {questionsError}
                  <button onClick={() => setQuestionsRetryKey((value) => value + 1)} className="ml-auto font-semibold underline">Qayta urinish</button>
                </div>
              )}
              {!questionsLoading && !questionsError && questions.length > 0 && visibleRows.length === 0 && (
                <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">Bu bo'limda savol yo'q.</p>
              )}
              {visibleRows.map(({ q, idx, answerValue, isOpen, userChoice, isAnswered, isCorrect, isWrong }) => {
                const isExpanded = openRowId === q.id;
                const reviewSubParts = q.openAnswerType === 'subparts' ? q.subParts ?? [] : [];
                const statusIcon = isOpen
                  ? null
                  : isCorrect
                    ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success-500 text-white" aria-label="To'g'ri"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
                    : isWrong
                      ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-error-500 text-white" aria-label="Noto'g'ri"><X className="h-3.5 w-3.5" strokeWidth={3} /></span>
                      : <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gray-200 text-gray-500 dark:bg-gray-700 dark:text-gray-300" aria-label="Javobsiz"><Minus className="h-3.5 w-3.5" strokeWidth={3} /></span>;

                if (!isExpanded) {
                  return (
                    <button
                      key={q.id}
                      onClick={() => setExpandedId(q.id)}
                      className="neu-raised-sm flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 sm:px-5 dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700"
                    >
                      <span className="w-[92px] shrink-0 text-[15px] font-semibold text-gray-900 dark:text-white/90">{idx + 1}-topshiriq</span>
                      <span className="hidden min-w-0 flex-1 truncate text-[15px] text-gray-500 sm:block dark:text-gray-400"><MathText text={q.questionText.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\s+/g, ' ')} className="inline" /></span>
                      <span className="ml-auto flex shrink-0 items-center gap-3 text-[15px] font-semibold">
                        {isOpen ? (
                          <span className="text-sm font-medium text-gray-500 dark:text-gray-400">{isAnswered ? 'Ochiq javob' : 'Javobsiz'}</span>
                        ) : (
                          <>
                            {isWrong && <span className="text-error-600 dark:text-error-400">{userChoice}</span>}
                            {!isCorrect && q.correctOptionId && <span className="text-success-700 dark:text-success-400">{q.correctOptionId}</span>}
                            {statusIcon}
                          </>
                        )}
                      </span>
                    </button>
                  );
                }

                return (
                  <div key={q.id} className="neu-inset space-y-4 rounded-[22px] p-5 sm:p-6 dark:bg-gray-800/60">
                    <button onClick={() => setExpandedId(null)} className="flex w-full items-center justify-between gap-3 text-left text-sm">
                      <span className="min-w-0 truncate text-gray-500 dark:text-gray-400">
                        <span className="font-semibold text-gray-900 dark:text-white/90">{idx + 1}-topshiriq</span>, {getTopicName(q.topicId)}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {isOpen && <span className="text-gray-500 dark:text-gray-400">{isAnswered ? 'Ochiq javob' : 'Javobsiz'}</span>}
                        {statusIcon}
                        <ChevronDown className="h-4 w-4 rotate-180 text-gray-500" />
                      </span>
                    </button>

                    <QuestionStem text={q.questionText} className="text-lg font-semibold leading-snug text-gray-900 sm:text-xl dark:text-white/90" />

                    {isOpen ? (
                      <div className="space-y-2">
                        {(reviewSubParts.length > 0
                          ? reviewSubParts.map((part) => ({
                              key: part.id,
                              label: `${part.label})`,
                              prompt: part.questionText,
                              submitted: subPartAnswer(answerValue, part.id),
                              expected: part.correctAnswers,
                            }))
                          : [{ key: q.id, label: null, prompt: '', submitted: openAnswerText(answerValue), expected: q.authoringContext?.acceptedAnswers ?? [] }]
                        ).map((row) => (
                          <div key={row.key} className="space-y-2 rounded-2xl bg-white/50 p-4 dark:border dark:border-gray-700 dark:bg-gray-900">
                            {row.label && <span className="font-display text-sm font-semibold text-brand-900 dark:text-white">{row.label}</span>}
                            {row.prompt && <QuestionStem text={row.prompt} className="text-sm text-gray-900 dark:text-white/90" />}
                            <div className="flex flex-wrap gap-2 text-[15px]">
                              <span className="rounded-lg bg-gray-100 px-3 py-1.5 text-gray-700 dark:bg-gray-800 dark:text-gray-200">
                                Sizniki: <span className="font-semibold">{row.submitted || '—'}</span>
                              </span>
                              {row.expected.length > 0 && (
                                <span className="flex items-center gap-1.5 rounded-lg bg-success-50 px-3 py-1.5 text-success-700 dark:bg-success-500/15 dark:text-success-400">
                                  <Check className="h-4 w-4" /> To‘g‘risi: <span className="font-semibold">{row.expected.join(' / ')}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-2 text-[15px]">
                          {isWrong && (
                            <span className="flex items-center gap-1.5 rounded-lg bg-error-50 px-3 py-1.5 text-error-700 dark:bg-error-500/15 dark:text-error-300">
                              <X className="h-4 w-4" /> Sizniki: <span className="font-semibold">{userChoice}</span>
                            </span>
                          )}
                          {!isAnswered && (
                            <span className="rounded-lg bg-gray-100 px-3 py-1.5 text-gray-600 dark:bg-gray-800 dark:text-gray-300">Javob berilmagan</span>
                          )}
                          {q.correctOptionId && (
                            <span className="flex items-center gap-1.5 rounded-lg bg-success-50 px-3 py-1.5 text-success-700 dark:bg-success-500/15 dark:text-success-400">
                              <Check className="h-4 w-4" /> To'g'risi: <span className="font-semibold">{q.correctOptionId}</span>
                            </span>
                          )}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt) => {
                            const isUserOpt = userChoice === opt.id;
                            const isCorrectOpt = opt.id === q.correctOptionId;
                            const tone = isCorrectOpt
                              ? 'border-success-500 bg-success-50 dark:bg-success-500/15'
                              : isUserOpt && !isCorrect
                                ? 'border-error-500 bg-error-50 dark:bg-error-500/15'
                                : 'border-transparent bg-white/50 dark:border-gray-700 dark:bg-gray-900';
                            const chip = isCorrectOpt
                              ? 'bg-success-500 text-white'
                              : isUserOpt && !isCorrect
                                ? 'bg-error-500 text-white'
                                : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
                            return (
                              <div key={opt.id} className={`flex min-h-14 items-center gap-3 rounded-xl border-[1.5px] px-3 py-2 text-[15px] text-gray-900 dark:text-white/90 ${tone}`}>
                                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold ${chip}`}>
                                  {isCorrectOpt ? <Check className="h-4 w-4" strokeWidth={3} /> : isUserOpt && !isCorrect ? <X className="h-4 w-4" strokeWidth={3} /> : opt.id}
                                </span>
                                <span className="min-w-0"><MathText text={opt.text} /></span>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}

                    {(() => {
                      const solution = realExplanation(q.explanation);
                      if (!solution) {
                        return isCorrect ? null : (
                          <p className="text-sm text-gray-500 dark:text-gray-400">
                            Bu savolning yechim izohi hali yozilmagan. To‘g‘ri javob yuqorida yashil rangda belgilangan.
                          </p>
                        );
                      }
                      return (
                        <div className="space-y-1 text-[15px] leading-relaxed text-gray-900 dark:text-white/90">
                          <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Bosqichma-bosqich yechim</p>
                          <p className="whitespace-pre-line">{solution}</p>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      </>
      )}

      {activeTab === 'leaderboard' && (
      <div className="neu-raised rounded-[28px] p-5 sm:p-7 dark:bg-gray-900">
        <h3 className="mb-5 flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">
          <Trophy className="h-5 w-5 text-warning-500" /> Ushbu test bo'yicha reyting
        </h3>

        {leaderboardLoading && leaderboard.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8">
            <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
            <p className="text-sm text-gray-500 dark:text-gray-400">Reytingni yuklash...</p>
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">Hali hech kim bu testni tugatmagan</p>
        ) : (
          <div className="space-y-2.5">
            {leaderboard.map((user, idx) => (
              <div
                key={user.id}
                className={`flex items-center justify-between rounded-2xl px-4 py-3 ${
                  user.isCurrentUser
                    ? 'neu-inset-sm outline outline-2 outline-offset-[-2px] outline-brand-500 dark:bg-brand-500/15'
                    : 'neu-raised-sm dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-semibold ${
                    idx <= 2 ? 'bg-warning-50 text-warning-800 dark:bg-warning-500/15 dark:text-warning-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                  }`}>
                    #{user.rank}
                  </span>
                  <Avatar
                    src={user.avatar}
                    emoji={user.avatarEmoji}
                    name={user.name}
                    className="h-10 w-10 shrink-0 rounded-xl border border-gray-200 object-cover text-xs dark:border-gray-800"
                  />
                  <div className="flex min-w-0 items-center gap-2">
                    <h4 className="truncate text-[15px] font-semibold text-gray-900 dark:text-white/90">{user.name}</h4>
                    {user.isCurrentUser && (
                      <span className="shrink-0 rounded-md bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white">Siz</span>
                    )}
                  </div>
                </div>
                <div className="ml-2 shrink-0 text-right">
                  <span className="block font-display text-sm font-semibold text-brand-900 dark:text-white">{user.percentage}%</span>
                  <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{user.grade}</span>
                </div>
              </div>
            ))}

            {myRank && !leaderboard.some(u => u.isCurrentUser) && (
              <div className="border-t border-dashed border-gray-300 pt-4 dark:border-gray-800">
                <div className="neu-inset-sm flex items-center justify-between rounded-2xl px-4 py-3 outline outline-2 outline-offset-[-2px] outline-brand-500 dark:bg-brand-500/15">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 font-display text-xs font-semibold text-white">
                      #{myRank}
                    </span>
                    <div>
                      <h4 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">Siz</h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400">Hozirgi reytingda</p>
                    </div>
                  </div>
                  <span className="font-display text-sm font-semibold text-brand-900 dark:text-white">{result.percentage}%</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      <div className="flex justify-center pt-2">
        <button
          onClick={onBackToMocks}
          className="neu-raised-sm h-[52px] rounded-xl px-6 font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
        >
          Mock testlar ro'yxatiga qaytish
        </button>
      </div>
    </div>
  );
};
