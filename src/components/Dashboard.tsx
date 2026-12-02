import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useApp } from '../context/useApp';
import { api } from '../lib/api';
import { StudentSubjectManagerModal } from './StudentSubjectManagerModal';
import type { SubjectId } from '../types';
import {
  AccuracyTrendCard,
  CardLabel,
  EmptyNote,
  ExamCountdownCard,
  HomeCard,
  MockProgressCard,
  OverallStatsCard,
  StreakCard,
  SubjectLevelsCard,
  TimeOnSiteCard,
  TodayPlanCard,
  WeakTopicsCard,
  WeeklyBarsCard,
  type AccuracyTrendData,
  type ExamCountdownData,
  type HomeDashboardData,
  type StreakData,
  type SubjectLevelsData,
  type TodayPlanAction,
  type TodayPlanItem,
  type WeakTopicsData,
} from './dashboard/HomeCards';
import { formatCount, formatDuration, overallStatsItems } from './dashboard/homeFormat';

export type { HomeDashboardData } from './dashboard/HomeCards';

interface TopicStat {
  topicId: string;
  attempted: number;
  correct: number;
  accuracy: number;
  timeSpentSeconds: number;
}

const WEEKDAY_LABELS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const WEEKDAY_FULL = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const MONTH_LABELS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];
const PREVIEW_WEEKLY_ACTIVITY = [42, 66, 35, 88, 58, 76, 48];

/** Literal class names so Tailwind sees every span it may need. */
const XL_SPAN: Record<number, string> = {
  2: 'xl:col-span-2',
  3: 'xl:col-span-3',
  4: 'xl:col-span-4',
  5: 'xl:col-span-5',
  6: 'xl:col-span-6',
  7: 'xl:col-span-7',
  8: 'xl:col-span-8',
  9: 'xl:col-span-9',
  10: 'xl:col-span-10',
  12: 'xl:col-span-12',
};

/**
 * The design lays each row out as 5/3/4 of 12 columns. When a card in a row
 * has no data it is left out, and the cards that remain share the row in the
 * same proportions instead of leaving a hole.
 */
function rowSpans(weights: (number | null)[]): (string | null)[] {
  const present = weights.filter((weight): weight is number => weight !== null);
  const total = present.reduce((sum, weight) => sum + weight, 0);
  let used = 0;
  let seen = 0;
  return weights.map((weight) => {
    if (weight === null) return null;
    seen += 1;
    const span = seen === present.length ? 12 - used : Math.max(2, Math.round((weight * 12) / total));
    used += span;
    return XL_SPAN[span] ?? 'xl:col-span-12';
  });
}

function dateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDayLabel(value: string): string {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dateKey(date) === dateKey(today)) return 'Bugun';
  if (dateKey(date) === dateKey(yesterday)) return 'Kecha';
  return `${date.getDate()}-${MONTH_LABELS[date.getMonth()]}`;
}

function accuracyTone(accuracy: number): string {
  if (accuracy >= 80) return 'text-success-600 dark:text-success-500';
  if (accuracy >= 60) return 'text-warning-600 dark:text-warning-400';
  return 'text-error-600 dark:text-error-500';
}

const primaryButton =
  'neu-primary-shadow inline-flex h-[54px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-7 text-base font-semibold text-white transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

export interface DashboardProps {
  /** Server-computed home data. Any card whose field is missing falls back to what the client already holds, or is left out. */
  home?: HomeDashboardData;
}

export const Dashboard: React.FC<DashboardProps> = ({ home }) => {
  const {
    userProfile,
    updateUserProfile,
    activePracticeSession,
    resumePracticeSession,
    practiceHistory,
    mockResults,
    wrongQuestionIds,
    setPracticePreset,
    setActiveTab,
    startPracticeSession,
    unfinishedSessions,
    resumePracticeSessionById,
    getSubjectInfo,
    subjects,
    myGroups,
    homework,
    isDashboardPreview,
  } = useApp();
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);

  const [readiness, setReadiness] = useState<{ subjectId: SubjectId; readinessScore: number; evidenceQuestions: number; confidence: string }[] | null>(null);
  const [readinessError, setReadinessError] = useState(false);
  const [readinessRetry, setReadinessRetry] = useState(0);
  // Only the fallback subject card reads this, so it is skipped once the
  // server's home data carries the grades. It used to depend on the history
  // arrays themselves, which get a new identity on every background load and
  // refetched /api/readiness three times per visit. Readiness only moves when
  // a result is saved, and the view remounts (and refetches) on the way back.
  const hasServerSubjectLevels = Boolean(home?.subjectLevels);
  useEffect(() => {
    let active = true;
    if (isDashboardPreview) { setReadiness([]); return; }
    if (hasServerSubjectLevels) return;
    setReadinessError(false);
    api.get<{ snapshots: NonNullable<typeof readiness> }>('/api/readiness').then((r) => { if (active) setReadiness(r.snapshots); })
      .catch(() => { if (active) { setReadiness(null); setReadinessError(true); } });
    return () => { active = false; };
  }, [isDashboardPreview, hasServerSubjectLevels, readinessRetry]);

  const [topicStats, setTopicStats] = useState<TopicStat[] | null>(null);
  const [topicStatsError, setTopicStatsError] = useState<string | null>(null);
  const [topicStatsAttempt, setTopicStatsAttempt] = useState(0);

  const loadTopicStats = useCallback(() => {
    if (isDashboardPreview) {
      setTopicStats([]);
      setTopicStatsError(null);
      return () => undefined;
    }

    let cancelled = false;
    setTopicStats(null);
    setTopicStatsError(null);
    api
      .get<{ items: TopicStat[] }>('/api/topics/stats')
      .then((response) => {
        if (!cancelled) setTopicStats(response.items);
      })
      .catch((error) => {
        console.error('Failed to load student topic stats', error);
        if (!cancelled) {
          setTopicStats([]);
          setTopicStatsError("Natijalarni yuklab bo'lmadi.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isDashboardPreview]);

  useEffect(() => loadTopicStats(), [loadTopicStats, topicStatsAttempt]);

  const topicIndex = useMemo(() => {
    const index = new Map<string, { name: string; subjectId: SubjectId; subjectName: string }>();
    subjects.forEach((subject) => {
      subject.topics.forEach((topic) => {
        index.set(topic.id, { name: topic.name, subjectId: subject.id, subjectName: subject.uzName });
      });
    });
    return index;
  }, [subjects]);

  const weakTopics = useMemo(() => {
    if (!topicStats) return [];
    const enrolled = new Set(userProfile.enrolledSubjects);
    return topicStats
      .filter((item) => {
        const topic = topicIndex.get(item.topicId);
        return item.attempted >= 3 && Boolean(topic && enrolled.has(topic.subjectId));
      })
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 4);
  }, [topicIndex, topicStats, userProfile.enrolledSubjects]);

  const week = useMemo(() => {
    const dates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      return date;
    });
    const totals = new Map(dates.map((date) => [dateKey(date), 0]));

    practiceHistory.forEach((result) => {
      const key = dateKey(result.completedAt);
      if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + result.totalQuestions);
    });
    mockResults.forEach((result) => {
      const key = dateKey(result.completedAt);
      if (totals.has(key)) {
        totals.set(key, (totals.get(key) ?? 0) + result.correctAnswers + result.wrongAnswers + result.unanswered);
      }
    });

    return {
      dates,
      labels: dates.map((date) => WEEKDAY_LABELS[date.getDay()]),
      values: isDashboardPreview ? PREVIEW_WEEKLY_ACTIVITY : dates.map((date) => totals.get(dateKey(date)) ?? 0),
    };
  }, [isDashboardPreview, mockResults, practiceHistory]);

  // Answer-weighted accuracy per day over the last 30 days, from the results
  // the client already holds.
  const localAccuracyTrend = useMemo<AccuracyTrendData | null>(() => {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - 29);
    const days = new Map<string, { correct: number; total: number; date: Date }>();
    const add = (completedAt: string, correct: number, total: number) => {
      const date = new Date(completedAt);
      if (total <= 0 || date < since) return;
      const key = isoDay(date);
      const entry = days.get(key) ?? { correct: 0, total: 0, date };
      entry.correct += correct;
      entry.total += total;
      days.set(key, entry);
    };
    practiceHistory.forEach((result) => add(result.completedAt, result.correctAnswers, result.totalQuestions - (result.ungradedCount ?? 0)));
    mockResults.forEach((result) =>
      add(result.completedAt, result.correctAnswers, result.correctAnswers + result.wrongAnswers + result.unanswered),
    );
    const points = [...days.entries()]
      .sort((a, b) => a[1].date.getTime() - b[1].date.getTime())
      .map(([date, entry]) => ({ date, accuracy: Math.round((entry.correct / entry.total) * 100) }));
    if (points.length < 2) return null;
    const correct = [...days.values()].reduce((sum, entry) => sum + entry.correct, 0);
    const total = [...days.values()].reduce((sum, entry) => sum + entry.total, 0);
    return { current: Math.round((correct / total) * 100), points };
  }, [mockResults, practiceHistory]);

  // Until the curriculum lookup has loaded, a just-finished result only has
  // the raw key ("UCHBURCHAKNING_YUZI"); show it as words rather than a code.
  const readableTopicKey = (name: string) =>
    /^[A-Z0-9_]+$/.test(name) ? name.charAt(0) + name.slice(1).toLowerCase().replace(/_/g, ' ') : name;

  const recentResults = useMemo(() => {
    const practice = practiceHistory.map((result) => ({
      key: `practice-${result.sessionId}`,
      // practice_sessions stores topicName as the raw curriculum key; the
      // subject catalogue holds the human name for the same id.
      title: (result.topicId ? topicIndex.get(result.topicId)?.name : undefined) ?? readableTopicKey(result.topicName),
      subtitle: getSubjectInfo(result.subjectId).uzName,
      accuracy: result.accuracy,
      questions: result.totalQuestions,
      completedAt: result.completedAt,
    }));
    const mocks = mockResults.map((result) => ({
      key: `mock-${result.id}`,
      title: result.mockTitle,
      subtitle: result.subjectId === 'all' ? 'Aralash sinov' : `${getSubjectInfo(result.subjectId).uzName} sinovi`,
      accuracy: result.percentage,
      questions: result.correctAnswers + result.wrongAnswers + result.unanswered,
      completedAt: result.completedAt,
    }));
    return [...practice, ...mocks]
      .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
      .slice(0, 4);
  }, [getSubjectInfo, mockResults, practiceHistory, topicIndex]);

  const displayStats = useMemo(() => {
    if (isDashboardPreview) {
      return { time: 33_206, solved: 676, accuracy: 69.9, mocks: 7 };
    }
    return {
      time: userProfile.totalTimeSpentSeconds,
      solved: userProfile.totalQuestionsSolved,
      accuracy: userProfile.overallAccuracy,
      mocks: userProfile.totalMocksCompleted,
    };
  }, [isDashboardPreview, userProfile]);

  const remainingGoal = Math.max(0, userProfile.dailyGoal - userProfile.todayQuestionsSolved);
  const lastMock = mockResults[0];
  const enrolledSubjects = subjects.filter((subject) => userProfile.enrolledSubjects.includes(subject.id as SubjectId));
  const nextHomework = homework
    .filter((item) => !item.completedByMe)
    .sort((a, b) => {
      if (!a.visibleUntil) return 1;
      if (!b.visibleUntil) return -1;
      return new Date(a.visibleUntil).getTime() - new Date(b.visibleUntil).getTime();
    })[0] ?? null;
  const examDaysRemaining = userProfile.targetExamDate
    ? Math.ceil((new Date(`${userProfile.targetExamDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000)
    : null;
  const readinessBySubject = enrolledSubjects.map((subject) => {
    const snapshot = readiness?.find((item) => item.subjectId === subject.id);
    return { subject, attempted: snapshot?.evidenceQuestions ?? 0,
      score: snapshot && snapshot.confidence !== 'insufficient' ? snapshot.readinessScore : null };
  });

  const saveDailyGoal = async (goal: number) => {
    await updateUserProfile({ dailyGoal: goal });
  };

  const startGeneralPractice = () => {
    const subjectId = userProfile.enrolledSubjects.includes(userProfile.targetSubject)
      ? userProfile.targetSubject
      : userProfile.enrolledSubjects[0] ?? 'mathematics';
    setPracticePreset({ subjectId });
    setActiveTab('practice');
  };

  const primarySubjectId: SubjectId | null = userProfile.enrolledSubjects.includes(userProfile.targetSubject)
    ? userProfile.targetSubject
    : userProfile.enrolledSubjects[0] ?? null;

  const startWrongQuestionPractice = () => {
    const subjectId = primarySubjectId ?? 'mathematics';
    startPracticeSession(subjectId, 'all', 'mixed', Math.min(10, wrongQuestionIds.length), 'wrong_questions');
  };

  const runPlanAction = (action: TodayPlanAction) => {
    switch (action.kind) {
      case 'topic':
        startPracticeSession(action.subjectId, action.topicId, 'mixed', action.count, 'practice');
        return;
      case 'wrong_questions':
        startWrongQuestionPractice();
        return;
      case 'resume':
        void resumePracticeSessionById(action.sessionId);
        return;
      case 'resume_active':
        resumePracticeSession();
        return;
      case 'practice':
        startGeneralPractice();
        return;
      case 'mock':
        setActiveTab('mock_exams');
        return;
      case 'homework':
        setActiveTab('student_homework');
        return;
    }
  };

  const resumable = unfinishedSessions[0] ?? null;
  const resumeList = unfinishedSessions.filter((session) => session.id !== activePracticeSession?.id).slice(0, 3);
  const weakestTopic = weakTopics[0] ?? null;
  const weakestTopicInfo = weakestTopic ? topicIndex.get(weakestTopic.topicId) : undefined;
  const hasAnyActivity =
    userProfile.totalQuestionsSolved > 0 ||
    practiceHistory.length > 0 ||
    mockResults.length > 0 ||
    unfinishedSessions.length > 0 ||
    Boolean(activePracticeSession);

  // One ranked recommendation, never a menu: an unfinished run always beats a
  // new one, a measured weak topic beats an unmeasured general session, and
  // saved mistakes beat starting from nothing.
  const recommendation: { title: string; detail: string; cta: string; action: TodayPlanAction } = activePracticeSession
    ? {
        title: 'Boshlagan mashqingizni yakunlang',
        detail: `${activePracticeSession.totalQuestions - Object.keys(activePracticeSession.answers).length} ta savol qoldi. Javoblaringiz saqlangan.`,
        cta: 'Davom ettirish',
        action: { kind: 'resume_active' },
      }
    : resumable
      ? {
          title: `${getSubjectInfo(resumable.subjectId).uzName} mashqini davom ettiring`,
          detail: `${resumable.answeredCount}/${resumable.totalQuestions} ta savol yechilgan. Qolgan joyidan davom etadi.`,
          cta: 'Davom ettirish',
          action: { kind: 'resume', sessionId: resumable.id },
        }
      : weakestTopic && weakestTopicInfo
        ? {
            title: `Eng zaif mavzuingiz — ${weakestTopicInfo.name}`,
            detail: `${weakestTopicInfo.subjectName} · ${weakestTopic.attempted} ta javobdan ${weakestTopic.accuracy}% to'g'ri. 10 ta savol bilan mustahkamlang.`,
            cta: 'Shu mavzuni mashq qilish',
            action: { kind: 'topic', subjectId: weakestTopicInfo.subjectId, topicId: weakestTopic.topicId, count: 10 },
          }
        : wrongQuestionIds.length > 0 && primarySubjectId
          ? {
              title: `${Math.min(10, wrongQuestionIds.length)} ta xatoingizni qayta ishlang`,
              detail: "Noto'g'ri javob bergan savollaringiz takrorlash uchun saqlangan.",
              cta: 'Xatolarni yechish',
              action: { kind: 'wrong_questions', count: Math.min(10, wrongQuestionIds.length) },
            }
          : {
              title: remainingGoal > 0 ? `Maqsadga yana ${remainingGoal} ta savol qoldi` : 'Bugungi maqsad bajarildi',
              detail:
                remainingGoal > 0
                  ? 'Qisqa mashq bilan bugungi maqsadni yopib qo\'ying.'
                  : 'Qo\'shimcha mashq seriyangizni yanada mustahkamlaydi.',
              cta: 'Mashqni boshlash',
              action: { kind: 'practice' },
            };

  const showWeakTopicShortcut =
    Boolean(weakestTopic && weakestTopicInfo) && (Boolean(activePracticeSession) || Boolean(resumable));

  const otherSections: { label: string; hint: string; go: () => void }[] = [
    { label: 'Kurs sinovi', hint: 'Fan bo\'yicha aralash tekshiruv', go: () => setActiveTab('course_challenge') },
    ...(wrongQuestionIds.length > 0
      ? [{ label: 'Xatolar ustida ishlash', hint: `${wrongQuestionIds.length} ta saqlangan xato`, go: startWrongQuestionPractice }]
      : []),
    ...(userProfile.enrolledSubjects.includes('english')
      ? [{ label: 'Ingliz tili', hint: 'CEFR formatidagi alohida bo\'lim', go: () => setActiveTab('english') }]
      : []),
    ...(myGroups.length > 0
      ? [
          { label: 'Uy vazifalari', hint: "O'qituvchingiz bergan topshiriqlar", go: () => setActiveTab('student_homework') },
          { label: 'Kurslar', hint: 'Guruhingiz materiallari', go: () => setActiveTab('courses') },
        ]
      : []),
  ];

  if (!isDashboardPreview && userProfile.enrolledSubjects.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-xl animate-fade-in flex-col justify-center py-16">
        <p className="text-[15px] text-gray-500 dark:text-gray-400">Salom, {userProfile.name}</p>
        <h1 className="mt-2 text-2xl font-semibold text-brand-900 dark:text-white sm:text-[32px] sm:leading-tight">
          Qaysi fanlarni topshiryapsiz?
        </h1>
        <p className="mt-3 text-sm leading-6 text-gray-500 dark:text-gray-400">
          Fanlarni tanlaganingizdan so'ng mashqlar, sinovlar va tavsiyalar shu yerda ochiladi. Keyin ham
          istalgan vaqtda o'zgartirishingiz mumkin.
        </p>
        <button type="button" onClick={() => setIsSubjectModalOpen(true)} className={`mt-8 ${primaryButton}`}>
          Fanlarni tanlash <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
      </div>
    );
  }

  if (!isDashboardPreview && !hasAnyActivity && primarySubjectId) {
    return (
      <div className="mx-auto flex w-full max-w-xl animate-fade-in flex-col justify-center py-16">
        <p className="text-[15px] text-gray-500 dark:text-gray-400">Salom, {userProfile.name}</p>
        <h1 className="mt-2 text-2xl font-semibold text-brand-900 dark:text-white sm:text-[32px] sm:leading-tight">
          Birinchi mashqdan boshlaymiz
        </h1>
        <p className="mt-3 text-sm leading-6 text-gray-500 dark:text-gray-400">
          {getSubjectInfo(primarySubjectId).uzName} fanidan 10 ta savol — 5 daqiqacha vaqt oladi. Shundan keyin
          bu sahifa sizga aynan qaysi mavzuni mustahkamlash kerakligini ko'rsata boshlaydi.
        </p>
        <button
          type="button"
          onClick={() => startPracticeSession(primarySubjectId, 'all', 'mixed', 10, 'practice')}
          className={`mt-8 ${primaryButton}`}
        >
          10 ta savolni boshlash <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setIsSubjectModalOpen(true)}
          className="mt-3 text-sm font-semibold text-gray-500 hover:text-brand-600 dark:text-gray-400"
        >
          Avval fanlarni o'zgartirish
        </button>
        <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
      </div>
    );
  }

  const today = new Date();
  const todayLabel = `${WEEKDAY_FULL[today.getDay()]}, ${today.getDate()}-${MONTH_LABELS[today.getMonth()]}`;

  // Each card takes the server's data when it is there, otherwise the nearest
  // real data the client already holds, otherwise nothing.
  const examCountdown: ExamCountdownData | null =
    home?.examCountdown ??
    (examDaysRemaining !== null && userProfile.targetExamDate
      ? {
          daysLeft: examDaysRemaining,
          examDate: userProfile.targetExamDate,
          targetGrade: userProfile.targetGrade ? userProfile.targetGrade.split(' ')[0] : undefined,
        }
      : null);

  const streak: StreakData =
    home?.streak ?? {
      current: userProfile.streakDays,
      days: week.dates.map((date, index) => ({ date: isoDay(date), status: week.values[index] > 0 ? 'active' : 'none' })),
    };

  const accuracyTrend = home?.accuracyTrend ?? localAccuracyTrend;

  const subjectLevels: SubjectLevelsData = home?.subjectLevels ?? {
    subjects: readinessBySubject.slice(0, 4).map(({ subject, attempted, score }) => ({
      subjectId: subject.id as SubjectId,
      name: subject.uzName,
      score,
      note: attempted >= 10 ? `${attempted} ta javob asosida` : 'Kamida 10 ta javob kerak',
    })),
  };

  const localPlan: TodayPlanItem[] = [
    { id: 'recommendation', title: recommendation.title, detail: recommendation.detail, action: recommendation.action },
    ...resumeList
      .filter((session) => recommendation.action.kind !== 'resume' || session.id !== resumable?.id)
      .map<TodayPlanItem>((session) => ({
        id: `resume-${session.id}`,
        title: `${getSubjectInfo(session.subjectId).uzName} mashqi`,
        detail: `${session.answeredCount}/${session.totalQuestions} yechilgan`,
        action: { kind: 'resume', sessionId: session.id },
      })),
    ...(showWeakTopicShortcut && weakestTopic && weakestTopicInfo
      ? [{
          id: 'weakest',
          title: `${weakestTopicInfo.name}, 10 savol`,
          detail: `Eng zaif mavzu: ${weakestTopic.accuracy}%`,
          action: { kind: 'topic', subjectId: weakestTopicInfo.subjectId, topicId: weakestTopic.topicId, count: 10 } as TodayPlanAction,
        }]
      : []),
    ...(wrongQuestionIds.length > 0 && recommendation.action.kind !== 'wrong_questions'
      ? [{
          id: 'wrong',
          title: 'Xatolarni qayta yechish',
          detail: `${wrongQuestionIds.length} ta savol kutmoqda`,
          action: { kind: 'wrong_questions', count: Math.min(10, wrongQuestionIds.length) } as TodayPlanAction,
        }]
      : []),
    ...(nextHomework
      ? [{
          id: `homework-${nextHomework.id}`,
          title: nextHomework.title,
          detail: nextHomework.visibleUntil
            ? `Topshirish muddati: ${new Date(nextHomework.visibleUntil).toLocaleDateString('uz-UZ')}`
            : 'Ochiq muddatli vazifa',
          action: { kind: 'homework' } as TodayPlanAction,
        }]
      : []),
  ].slice(0, 4);
  const todayPlan = home?.todayPlan ?? { items: localPlan };

  const weakTopicsData: WeakTopicsData | null =
    home?.weakTopics ??
    (topicStats === null
      ? null
      : {
          topics: weakTopics.map((topic) => {
            const info = topicIndex.get(topic.topicId)!;
            return { topicId: topic.topicId, subjectId: info.subjectId, name: info.name, accuracy: topic.accuracy, attempted: topic.attempted };
          }),
        });

  const statsItems = home?.overallStats
    ? overallStatsItems(home.overallStats)
    : [
        { label: 'yechilgan savol', value: formatCount(displayStats.solved) },
        { label: "to'g'ri javoblar", value: `${Math.round(displayStats.accuracy)}%` },
        { label: lastMock ? `yechilgan sinov, oxirgisi ${lastMock.percentage}%` : 'yechilgan sinov', value: formatCount(displayStats.mocks) },
        { label: "to'plangan XP", value: formatCount(userProfile.xp) },
      ];

  const [spanCountdown, spanStreak, spanTime] = rowSpans([5, 3, 4]);
  // AccuracyTrendCard renders nothing below two points; reserving its columns left a hole in the grid.
  const [spanTrend, spanLevels, spanPlan] = rowSpans([accuracyTrend && accuracyTrend.points.length >= 2 ? 5 : null, 3, 4]);
  const [spanWeak, spanMock, spanStats] = rowSpans([5, home?.mockProgress ? 3 : null, 4]);

  return (
    <div className="mx-auto w-full max-w-[1480px] animate-fade-in pb-10">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between xl:mb-7">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-sm text-gray-500 dark:text-gray-400">{todayLabel}</p>
          <h1 className="truncate text-[26px] font-semibold leading-tight tracking-[-0.02em] text-brand-900 dark:text-white sm:text-[34px]">
            Salom, {userProfile.name}
          </h1>
        </div>
        <button type="button" onClick={() => runPlanAction(recommendation.action)} className={primaryButton}>
          {recommendation.cta}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-12 xl:gap-7">
        <ExamCountdownCard
          data={examCountdown}
          onSetDate={() => setActiveTab('profile')}
          className={`md:col-span-2 ${spanCountdown}`}
        />
        <StreakCard data={streak} className={spanStreak ?? ''} />
        {home?.timeOnSite ? (
          <TimeOnSiteCard data={home.timeOnSite} className={spanTime ?? ''} />
        ) : (
          <WeeklyBarsCard
            title="Mashqda o'tkazilgan vaqt"
            headline={formatDuration(displayStats.time)}
            bars={week.values.map((value, index) => ({
              key: isoDay(week.dates[index]),
              label: week.labels[index],
              value,
              tip: `${WEEKDAY_FULL[week.dates[index].getDay()]}: ${value} ta savol`,
            }))}
            action={
              <button type="button" onClick={() => setActiveTab('history')} className="shrink-0 text-[13px] font-semibold text-brand-500 hover:text-brand-700 dark:text-brand-400">
                Tarix
              </button>
            }
            className={spanTime ?? ''}
          />
        )}

        <AccuracyTrendCard data={accuracyTrend} className={spanTrend ?? ''} />
        <SubjectLevelsCard
          data={subjectLevels}
          title={home?.subjectLevels ? undefined : "Fan bo'yicha tayyorgarlik"}
          footnote={home?.subjectLevels ? undefined : "Mashq va sinov natijalariga asoslangan. Rasmiy baho yoki imtihon prognozi emas."}
          onSelect={(subjectId) => { setPracticePreset({ subjectId }); setActiveTab('practice'); }}
          action={
            <button type="button" onClick={() => setIsSubjectModalOpen(true)} className="shrink-0 text-[13px] font-semibold text-brand-500 hover:text-brand-700 dark:text-brand-400">
              Sozlash
            </button>
          }
          className={spanLevels ?? ''}
        >
          {readinessError && !home?.subjectLevels && (
            <p role="alert" className="text-sm text-error-600 dark:text-error-500">
              Ko'rsatkich yuklanmadi. <button className="underline" onClick={() => setReadinessRetry((v) => v + 1)}>Qayta urinish</button>
            </p>
          )}
        </SubjectLevelsCard>
        <TodayPlanCard
          data={todayPlan}
          onRun={runPlanAction}
          goal={{ solved: userProfile.todayQuestionsSolved, goal: userProfile.dailyGoal, onSave: saveDailyGoal }}
          className={spanPlan ?? ''}
        />

        <WeakTopicsCard
          data={weakTopicsData}
          loading={!home?.weakTopics && topicStats === null}
          error={home?.weakTopics ? null : topicStatsError}
          onRetry={() => setTopicStatsAttempt((attempt) => attempt + 1)}
          onPractice={(topic) => startPracticeSession(topic.subjectId, topic.topicId, 'mixed', 10, 'practice')}
          onSeeAll={() => setActiveTab('lessons')}
          className={spanWeak ?? ''}
        />
        <MockProgressCard data={home?.mockProgress} onStart={() => setActiveTab('mock_exams')} className={spanMock ?? ''} />
        <OverallStatsCard items={statsItems} className={spanStats ?? ''} />

        <HomeCard className="gap-3 xl:col-span-7">
          <CardLabel
            action={
              recentResults.length > 0 ? (
                <button type="button" onClick={() => setActiveTab('history')} className="shrink-0 text-sm font-semibold text-brand-500 hover:text-brand-700 dark:text-brand-400">
                  Barchasi
                </button>
              ) : undefined
            }
          >
            So'nggi natijalar
          </CardLabel>
          {recentResults.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {recentResults.map((result, index) => (
                <li key={result.key} className={`flex items-center gap-3 py-2 ${index > 0 ? 'dark:border-t dark:border-gray-800' : ''}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-gray-900 dark:text-white">{result.title}</span>
                    <span className="block truncate text-[13px] text-gray-500 dark:text-gray-400">
                      {result.subtitle} · {result.questions} ta · {formatDayLabel(result.completedAt)}
                    </span>
                  </span>
                  <span className={`neu-inset-sm shrink-0 rounded-[10px] px-2.5 py-1 text-sm font-bold dark:bg-gray-800 ${accuracyTone(result.accuracy)}`}>{result.accuracy}%</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>Hali yakunlangan mashq yo'q. Birinchisini tugatganingizdan keyin natijalar shu yerda to'plana boshlaydi.</EmptyNote>
          )}
        </HomeCard>

        <HomeCard className="gap-3 xl:col-span-5">
          <CardLabel>{myGroups.length > 0 ? `Boshqa bo'limlar · ${myGroups.length} ta guruh` : "Boshqa bo'limlar"}</CardLabel>
          {otherSections.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {otherSections.map((item) => (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={item.go}
                    className="neu-raised-sm group flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-left transition-colors active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:border dark:border-gray-800 dark:bg-white/[0.03]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-gray-900 group-hover:text-brand-500 dark:text-white">{item.label}</span>
                      <span className="block truncate text-[13px] text-gray-500 dark:text-gray-400">{item.hint}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-500 group-hover:text-brand-500" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>Qo'shimcha bo'lim yo'q. Guruhga qo'shilsangiz, kurs va vazifalaringiz shu yerda chiqadi.</EmptyNote>
          )}
        </HomeCard>
      </div>
      <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
    </div>
  );
};
