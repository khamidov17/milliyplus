import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, Clock, MinusCircle, BookOpenCheck, ShieldCheck, Eye, RotateCcw, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/useApp';
import { MockExamResult, PracticeResultSummary, PracticeSessionState } from '../types';
import { MockExamResultView } from './MockExams/MockExamResultView';
import { PracticeSessionReview } from './Practice/PracticeSessionReview';
import { api } from '../lib/api';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

// Intl's uz-UZ short month renders as "M09", so the month name is spelled out
// here rather than delegated (same reason as StudentGroupDetail's UZ_MONTHS).
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

function formatDate(iso: string): string {
  const d = new Date(iso);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]} ${d.getFullYear()}, ${time}`;
}

type HistoryTab = 'practice' | 'mock';

/** Account-wide figures the history list can't derive itself. Each one renders only when present. */
export interface HistoryStats {
  totalQuestionsSolved?: number | null;
  masteredSkills?: number | null;
  rank?: number | null;
}

export interface HistoryProps {
  fixedSubjectId?: import('../types').SubjectId;
  onNavigate?: (view: 'practice' | 'mocks') => void;
  stats?: HistoryStats;
}

export const History: React.FC<HistoryProps> = ({ fixedSubjectId, onNavigate, stats }) => {
  const {
    practiceHistory,
    mockResults,
    getSubjectInfo,
    getTopicName,
    startPracticeSession,
    setActiveTab,
    allMockExams,
    setPendingMockDef
  } = useApp();
  const [tab, setTab] = useState<HistoryTab>('practice');
  const [selectedMock, setSelectedMock] = useState<MockExamResult | null>(null);
  const [reviewSession, setReviewSession] = useState<PracticeSessionState | null>(null);
  const [reviewLoadingId, setReviewLoadingId] = useState<string | null>(null);
  const [practiceResults, setPracticeResults] = useState<PracticeResultSummary[]>(practiceHistory);
  const [savedMockResults, setSavedMockResults] = useState<MockExamResult[]>(mockResults);
  const [historyLoading, setHistoryLoading] = useState(true);
  // AppContext already holds the latest 100 of each at login; show those at
  // once and let the fresh fetch replace them, instead of a blank spinner.
  const hasCachedHistory = practiceHistory.length > 0 || mockResults.length > 0;
  const showHistoryLoading = historyLoading && !hasCachedHistory;
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);
    Promise.all([
      api.get<{ items: PracticeResultSummary[]; total: number }>('/api/practice-history?limit=100'),
      api.get<{ items: MockExamResult[]; total: number }>('/api/mock-results?limit=100'),
    ])
      .then(([practiceResponse, mockResponse]) => {
        if (cancelled) return;
        setPracticeResults(practiceResponse.items.filter((r) => !fixedSubjectId || r.subjectId === fixedSubjectId));
        setSavedMockResults(mockResponse.items.filter((r) => !fixedSubjectId || r.subjectId === fixedSubjectId));
      })
      .catch((err) => {
        console.error('Failed to load student history', err);
        if (!cancelled) setHistoryError("Tarixni yuklab bo'lmadi. Ulanishni tekshirib, qayta urinib ko'ring.");
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey, fixedSubjectId]);

  // Course Challenge (topicId 'all' + difficulty 'mixed' + mode 'practice' —
  // same combination used everywhere else to identify it) is deliberately
  // excluded — the request was for "previous tests, mock tests... not
  // course challenge". Older rows from before this field existed (topicId
  // undefined) fall back to being shown rather than silently hidden.
  const practiceItems = useMemo(
    () =>
      practiceResults.filter(
        (r) => !(r.topicId === 'all' && r.difficulty === 'mixed' && r.mode === 'practice')
      ),
    [practiceResults]
  );

  if (selectedMock) {
    return <MockExamResultView result={selectedMock} onBackToMocks={() => setSelectedMock(null)} />;
  }

  // Fetches the session directly (GET /api/practice-sessions/:id — reveals
  // everything once completed, see loadFullSession server-side) and renders
  // the review right here, in place. Deliberately NOT resumePracticeSessionById:
  // that sets activePracticeSession + navigates to the practice tab, which is
  // exactly the "review sends me to Question Bank" bug this replaces.
  const handleReviewPractice = async (sessionId: string) => {
    setActionError(null);
    setReviewLoadingId(sessionId);
    try {
      const res = await api.get<{ session: PracticeSessionState }>(`/api/practice-sessions/${sessionId}`);
      setReviewSession(res.session);
    } catch (err) {
      console.error('Failed to load session for review', err);
      setActionError("Test tahlilini yuklab bo'lmadi. Qayta urinib ko'ring.");
    } finally {
      setReviewLoadingId(null);
    }
  };

  if (reviewSession) {
    return (
      <PracticeSessionReview
        session={reviewSession}
        onBack={() => setReviewSession(null)}
        backLabel="Tarixga qaytish"
      />
    );
  }

  const handleRetryPractice = (r: (typeof practiceItems)[number]) => {
    setActionError(null);
    if (!r.topicId || !r.difficulty || !r.mode) {
      setActionError("Bu eski natijani qayta boshlash uchun kerakli ma'lumotlar yetarli emas.");
      return;
    }
    onNavigate?.('practice');
    startPracticeSession(r.subjectId, r.topicId, r.difficulty, Math.max(1, r.totalQuestions + (r.ungradedCount ?? 0)), r.mode);
  };

  const handleRetryMock = (r: MockExamResult) => {
    setActionError(null);
    const mockDef = allMockExams.find((m) => m.id === r.mockId);
    if (!mockDef) {
      setActionError("Bu mock test endi mavjud emas yoki siz uchun ochilmagan.");
      return;
    }
    setPendingMockDef({ mockDef });
    setActiveTab('mock_exams');
    onNavigate?.('mocks');
  };

  const gradedPractice = practiceItems.filter((r) => r.totalQuestions > 0);
  const averageAccuracy = gradedPractice.length
    ? Math.round(gradedPractice.reduce((sum, r) => sum + r.accuracy, 0) / gradedPractice.length)
    : null;

  const summaryTiles: { value: string; label: string }[] = [
    { value: String(practiceItems.length), label: 'savollar banki testi' },
    { value: String(savedMockResults.length), label: 'mock test' },
  ];
  if (averageAccuracy !== null) summaryTiles.push({ value: `${averageAccuracy}%`, label: "o'rtacha aniqlik" });
  if (stats?.totalQuestionsSolved != null) summaryTiles.push({ value: stats.totalQuestionsSolved.toLocaleString('uz-UZ'), label: 'yechilgan savol' });
  if (stats?.masteredSkills != null) summaryTiles.push({ value: String(stats.masteredSkills), label: "mukammal ko'nikma" });
  if (stats?.rank != null) summaryTiles.push({ value: String(stats.rank), label: "reytingdagi o'rin" });

  const tabButton = (id: HistoryTab, label: string, count: number) => (
    <button
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`h-10 rounded-full px-4 text-sm transition-shadow ${
        tab === id
          ? 'neu-inset-sm font-semibold text-brand-500 dark:bg-brand-500 dark:text-white'
          : 'neu-raised-sm text-gray-900 hover:text-brand-500 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
      }`}
    >
      {label}{showHistoryLoading || historyError ? '' : ` (${count})`}
    </button>
  );

  const secondaryRowButton =
    'flex h-10 items-center justify-center gap-1.5 rounded-xl neu-raised-sm px-4 text-sm font-semibold text-gray-900 transition-shadow hover:text-brand-500 active:neu-inset-sm disabled:opacity-50 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';
  const primaryRowButton =
    'flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600';

  const counts = (correct: number, wrong: number, skipped: number, seconds: number) => (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
      <span className="flex items-center gap-1 font-semibold text-success-700 dark:text-success-400" title="To'g'ri">
        <CheckCircle2 className="h-4 w-4" /> {correct}
      </span>
      <span className="flex items-center gap-1 font-semibold text-error-700 dark:text-error-400" title="Noto'g'ri">
        <XCircle className="h-4 w-4" /> {wrong}
      </span>
      <span className="flex items-center gap-1 font-semibold" title="Javobsiz">
        <MinusCircle className="h-4 w-4" /> {skipped}
      </span>
      <span className="flex items-center gap-1" title="Sarflangan vaqt">
        <Clock className="h-4 w-4" /> {formatDuration(seconds)}
      </span>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6 animate-fade-in pb-16">
      <div className="space-y-1">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-brand-900 sm:text-[32px] dark:text-white/90">Tarix</h1>
        <p className="text-[15px] text-gray-500 dark:text-gray-400">Barcha yechilgan testlaringiz</p>
      </div>

      {!showHistoryLoading && !historyError && (
        <section className="neu-raised rounded-[28px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
          <p className="text-[15px] text-gray-500 dark:text-gray-400">Umumiy statistika</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {summaryTiles.map((tile) => (
              <div key={tile.label} className="neu-inset rounded-[18px] p-4 dark:bg-gray-800/60">
                <p className="font-display text-[26px] font-bold leading-none tracking-[-0.02em] text-brand-900 dark:text-white">{tile.value}</p>
                <p className="mt-1.5 text-[13px] text-gray-500 dark:text-gray-400">{tile.label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {tabButton('practice', 'Savollar banki', practiceItems.length)}
        {tabButton('mock', 'Mock testlar', savedMockResults.length)}
      </div>

      {actionError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-error-200 bg-error-50 p-3 text-sm font-semibold text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {actionError}
        </div>
      )}

      {showHistoryLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-7 w-7 animate-spin text-brand-500" /></div>
      ) : historyError ? (
        <div role="alert" className="rounded-[20px] border border-error-200 bg-error-50 p-8 text-center text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
          <AlertTriangle className="mx-auto mb-2 h-7 w-7" />
          <p className="text-sm font-semibold">{historyError}</p>
          <button onClick={() => setReloadKey((value) => value + 1)} className="mx-auto mt-4 flex h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white neu-primary-shadow hover:bg-brand-600">
            <RefreshCw className="h-4 w-4" /> Qayta urinish
          </button>
        </div>
      ) : (
        <>
      {tab === 'practice' ? (
        practiceItems.length === 0 ? (
          <div className="neu-inset rounded-[28px] py-16 text-center text-[15px] text-gray-500 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
            <BookOpenCheck className="mx-auto mb-3 h-10 w-10 text-gray-500 dark:text-gray-500" />
            Hali hech qanday savollar banki testi yechilmagan.
          </div>
        ) : (
          <ul className="space-y-4">
            {practiceItems.map((r) => (
              <li key={r.sessionId} className="neu-raised-sm flex flex-col gap-4 rounded-[20px] px-5 py-5 sm:px-6 lg:flex-row lg:items-center lg:gap-6 dark:border dark:border-gray-800 dark:bg-gray-900">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <span className="font-display w-[72px] shrink-0 text-[22px] font-bold leading-none tracking-[-0.02em] text-brand-900 dark:text-white">
                    {r.totalQuestions ? `${Math.round(r.accuracy)}%` : '—'}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-base font-semibold text-gray-900 dark:text-white/90">
                      {getSubjectInfo(r.subjectId).name} • {r.topicId ? getTopicName(r.topicId) : r.topicName}
                    </p>
                    <p className="text-[13px] text-gray-500 dark:text-gray-400">
                      {formatDate(r.completedAt)}{r.totalQuestions ? '' : ' · Yozma ish saqlandi'}
                    </p>
                  </div>
                </div>
                {counts(r.correctAnswers, r.wrongAnswers, Math.max(0, r.totalQuestions - r.correctAnswers - r.wrongAnswers), r.timeSpentSeconds)}
                <div className="flex shrink-0 gap-2">
                  <button
                    onClick={() => handleReviewPractice(r.sessionId)}
                    disabled={reviewLoadingId === r.sessionId}
                    className={`${secondaryRowButton} flex-1 lg:flex-none`}
                  >
                    <Eye className="h-4 w-4" /> {reviewLoadingId === r.sessionId ? 'Yuklanmoqda…' : "Ko'rib chiqish"}
                  </button>
                  <button onClick={() => handleRetryPractice(r)} className={`${primaryRowButton} flex-1 lg:flex-none`}>
                    <RotateCcw className="h-4 w-4" /> Qayta yechish
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : savedMockResults.length === 0 ? (
        <div className="neu-inset rounded-[28px] py-16 text-center text-[15px] text-gray-500 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
          <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-gray-500 dark:text-gray-500" />
          Hali hech qanday mock test yechilmagan.
        </div>
      ) : (
        <ul className="space-y-4">
          {savedMockResults.map((r) => (
            <li key={r.id} className="neu-raised-sm flex flex-col gap-4 rounded-[20px] px-5 py-5 sm:px-6 lg:flex-row lg:items-center lg:gap-6 dark:border dark:border-gray-800 dark:bg-gray-900">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <span className="font-display w-[72px] shrink-0 text-[26px] font-bold leading-none tracking-[-0.02em] text-brand-500 dark:text-brand-400">
                  {r.grade}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-base font-semibold text-gray-900 dark:text-white/90">{r.mockTitle}</p>
                  <p className="text-[13px] text-gray-500 dark:text-gray-400">
                    {formatDate(r.completedAt)} · <span className="font-semibold text-gray-900 dark:text-white/90">{r.score}/{r.maxScore} ball</span>
                  </p>
                </div>
              </div>
              {counts(r.correctAnswers, r.wrongAnswers, r.unanswered, r.timeSpentSeconds)}
              <div className="flex shrink-0 gap-2">
                <button onClick={() => setSelectedMock(r)} className={`${secondaryRowButton} flex-1 lg:flex-none`}>
                  <Eye className="h-4 w-4" /> Ko'rib chiqish
                </button>
                <button onClick={() => handleRetryMock(r)} className={`${primaryRowButton} flex-1 lg:flex-none`}>
                  <RotateCcw className="h-4 w-4" /> Qayta yechish
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
        </>
      )}
    </div>
  );
};
