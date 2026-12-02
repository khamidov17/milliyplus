import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Play,
  RotateCcw,
  Bookmark,
  Search,
  Layers,
  BookOpenCheck,
  X,
  Timer,
  ChevronRight
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { SubjectId, Topic } from '../../types';
import { MASTERY_STYLES } from '../../pages/Lessons/mastery';
import { MasterySteps, MasteryTile } from '../../pages/Lessons/MasteryMosaic';
import type { TopicMasteryLevels } from '../../pages/Lessons/bankTypes';
import { testKeyLabel } from '../../pages/Lessons/topicGroups';

/** Mirrors MAX_UNFINISHED_PRACTICE_SESSIONS server-side (POST /api/practice-sessions 409s past it). */
const UNFINISHED_SESSION_LIMIT = 10;

/** A saved-mistake pool can be hundreds of rows; one sitting stays a sitting. */
const QUICK_MODE_MAX_QUESTIONS = 20;

/** Flat estimate (not a measured stat) — ~45s/question is a reasonable average pace assumption, shown as "taxminan" so it reads as an estimate. */
function estimateMinutes(questionCount: number): number {
  return Math.max(1, Math.round((questionCount * 45) / 60));
}

export interface PracticeSetupProps {
  fixedSubjectId?: SubjectId;
  /** Per-topic mastery (topic id -> level): drives the tile on each card and the level ladder in the start window. */
  topicMastery?: TopicMasteryLevels;
  /** "Qisqa eslatma" per topic id, plain text. */
  topicNotes?: Record<string, string>;
  /** Default question count for a new topic session (the design's "10 ta savol"); the student can still change it. */
  sessionLength?: number;
}

export const PracticeSetup: React.FC<PracticeSetupProps> = ({ fixedSubjectId, topicMastery, topicNotes, sessionLength }) => {
  const {
    startPracticeSession,
    practicePreset,
    setPracticePreset,
    wrongQuestionIds,
    bookmarks,
    userProfile,
    subjects,
    getSubjectInfo,
    startPracticeSessionError,
    unfinishedSessions,
    resumePracticeSessionById,
    discardUnfinishedSession
  } = useApp();

  const [discardingId, setDiscardingId] = useState<string | null>(null);

  const visibleUnfinished = useMemo(
    () => unfinishedSessions.filter((session) => !fixedSubjectId || session.subjectId === fixedSubjectId),
    [fixedSubjectId, unfinishedSessions]
  );

  const handleDiscardSession = async (sessionId: string) => {
    setDiscardingId(sessionId);
    try {
      await discardUnfinishedSession(sessionId);
    } finally {
      setDiscardingId(null);
    }
  };

  const enrolledSubjects = useMemo(() => {
    if (fixedSubjectId) {
      return subjects.filter((subject) => subject.id === fixedSubjectId);
    }
    const enrolledIds = userProfile.enrolledSubjects && userProfile.enrolledSubjects.length > 0
      ? userProfile.enrolledSubjects
      : subjects.map((s) => s.id as SubjectId);
    const filtered = subjects.filter((s) => enrolledIds.includes(s.id as SubjectId));
    return filtered.length > 0 ? filtered : subjects;
  }, [fixedSubjectId, subjects, userProfile.enrolledSubjects]);

  const [selectedSubject, setSelectedSubject] = useState<SubjectId>(
    fixedSubjectId || practicePreset?.subjectId || userProfile.targetSubject || enrolledSubjects[0]?.id as SubjectId || 'mathematics'
  );
  const [selectedMode, setSelectedMode] = useState<'practice' | 'wrong_questions' | 'bookmarks'>(
    practicePreset?.mode || 'practice'
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(practicePreset?.topicId || null);
  const [practiceQuestionCount, setPracticeQuestionCount] = useState(sessionLength ?? 20);
  const [topicSearchQuery, setTopicSearchQuery] = useState('');

  useEffect(() => {
    if (!enrolledSubjects.some((s) => s.id === selectedSubject)) {
      setSelectedSubject(enrolledSubjects[0]?.id as SubjectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enrolledSubjects]);

  useEffect(() => {
    if (practicePreset) {
      if (practicePreset.subjectId && (!fixedSubjectId || practicePreset.subjectId === fixedSubjectId)) setSelectedSubject(practicePreset.subjectId);
      if (practicePreset.topicId) {
        setPracticeQuestionCount(sessionLength ?? 20);
        setSelectedTopicId(practicePreset.topicId);
      }
      if (practicePreset.mode) setSelectedMode(practicePreset.mode);
      setPracticePreset(null);
    }
  }, [fixedSubjectId, practicePreset, setPracticePreset, sessionLength]);

  useEffect(() => {
    if (!selectedTopicId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedTopicId(null);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [selectedTopicId]);

  const handleSelectSubject = (subjId: SubjectId) => {
    if (fixedSubjectId && subjId !== fixedSubjectId) return;
    setSelectedSubject(subjId);
    setSelectedTopicId(null);
    setTopicSearchQuery('');
    setSelectedMode('practice');
  };

  const handleStartTopic = (topic: Topic) => {
    const count = Math.min(Math.max(1, topic.questionCount ?? 20), practiceQuestionCount);
    startPracticeSession(topic.subjectId, topic.id, 'mixed', count, 'practice', true);
  };

  const handleOpenTopic = (topic: Topic) => {
    setPracticeQuestionCount(Math.min(sessionLength ?? 20, Math.max(1, topic.questionCount ?? 20)));
    setSelectedTopicId(topic.id);
  };

  const handleStartQuickMode = (mode: 'wrong_questions' | 'bookmarks') => {
    const pool = mode === 'wrong_questions' ? wrongQuestionIds.length : bookmarks.length;
    const count = Math.min(QUICK_MODE_MAX_QUESTIONS, Math.max(1, pool));
    startPracticeSession(selectedSubject, 'all', 'mixed', count, mode);
  };

  const currentSubjectObj = getSubjectInfo(selectedSubject);

  const topics = currentSubjectObj.topics.filter((t) => {
    const query = topicSearchQuery.toLowerCase().trim();
    if (!query) return true;
    return t.name.toLowerCase().includes(query) || t.subtopics.some((st) => st.toLowerCase().includes(query));
  });

  const modeButtonClass = (isActive: boolean) =>
    `inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 ${
      isActive
        ? 'neu-inset-sm text-brand-500 dark:bg-brand-500 dark:text-white'
        : 'text-gray-600 hover:text-gray-900 active:neu-inset-sm dark:text-gray-400 dark:hover:bg-white/[0.04] dark:hover:text-white'
    }`;

  return (
    <div className="max-w-[1480px] mx-auto space-y-6 animate-fade-in pb-16">
      {/* Shown when startPracticeSession's request actually failed (not the
          normal loading gap, which PracticeContainer's spinner covers) —
          previously a failure just silently dropped the user here with no
          explanation at all. */}
      {startPracticeSessionError && (
        <div role="alert" className="p-3 rounded-xl bg-error-50 border border-error-200 text-error-800 text-sm font-semibold dark:bg-error-500/10 dark:border-error-500/30 dark:text-error-300">
          {startPracticeSessionError}
        </div>
      )}

      {/* HEADER: title + mode switch, then the enrolled subjects as pills */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-[26px] sm:text-[30px] font-semibold text-brand-900 dark:text-white">Savollar banki</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {currentSubjectObj.uzName} · {currentSubjectObj.topics.length} ta mavzu
          </p>
        </div>

        <div className="neu-raised-sm flex flex-wrap items-center gap-1 self-start rounded-2xl p-1.5 dark:bg-white/[0.03] dark:ring-1 dark:ring-gray-800" role="group" aria-label="Mashq turi">
          <button
            onClick={() => setSelectedMode('practice')}
            aria-pressed={selectedMode === 'practice'}
            className={modeButtonClass(selectedMode === 'practice')}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>Mavzular</span>
          </button>
          <button
            onClick={() => {
              setSelectedMode('wrong_questions');
              handleStartQuickMode('wrong_questions');
            }}
            aria-pressed={selectedMode === 'wrong_questions'}
            disabled={wrongQuestionIds.length === 0}
            className={modeButtonClass(selectedMode === 'wrong_questions')}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Xatolar ({Math.min(QUICK_MODE_MAX_QUESTIONS, wrongQuestionIds.length)}{wrongQuestionIds.length > QUICK_MODE_MAX_QUESTIONS ? `/${wrongQuestionIds.length}` : ''})</span>
          </button>
          <button
            onClick={() => {
              setSelectedMode('bookmarks');
              handleStartQuickMode('bookmarks');
            }}
            aria-pressed={selectedMode === 'bookmarks'}
            disabled={bookmarks.length === 0}
            className={modeButtonClass(selectedMode === 'bookmarks')}
          >
            <Bookmark className="w-4 h-4" aria-hidden="true" />
            <span>Saqlanganlar ({Math.min(QUICK_MODE_MAX_QUESTIONS, bookmarks.length)}{bookmarks.length > QUICK_MODE_MAX_QUESTIONS ? `/${bookmarks.length}` : ''})</span>
          </button>
        </div>
      </div>

      {enrolledSubjects.length > 1 && (
        <div
          role="tablist"
          aria-label="Fanlar"
          className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {enrolledSubjects.map((subj) => {
            const isSel = selectedSubject === subj.id;
            return (
              <button
                key={subj.id}
                type="button"
                role="tab"
                aria-selected={isSel}
                onClick={() => handleSelectSubject(subj.id as SubjectId)}
                className={`my-1.5 flex h-[42px] shrink-0 items-center gap-2 rounded-full px-[18px] text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] ${
                  isSel
                    ? 'neu-inset-sm font-semibold text-brand-500 dark:border-brand-500 dark:bg-brand-500 dark:text-white'
                    : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:text-white'
                }`}
              >
                {subj.uzName}
              </button>
            );
          })}
        </div>
      )}

      {visibleUnfinished.length > 0 && (
        <div className="neu-raised rounded-[28px] p-5 space-y-3 dark:bg-white/[0.03] dark:ring-1 dark:ring-gray-800 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-brand-900 dark:text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-brand-500 dark:text-brand-400" aria-hidden="true" /> Davom ettirish
              <span className="neu-inset-sm font-outfit px-2 py-0.5 rounded-lg dark:bg-gray-800 text-xs font-semibold tracking-normal text-gray-500 dark:text-gray-400">
                {visibleUnfinished.length} ta
              </span>
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Tugallanmagan mashqlar {UNFINISHED_SESSION_LIMIT} tagacha saqlanadi.
            </p>
          </div>

          {unfinishedSessions.length >= UNFINISHED_SESSION_LIMIT && (
            <p className="rounded-xl bg-warning-50 border border-warning-200 px-3 py-2 text-xs font-semibold text-warning-900 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200">
              Chegaraga yetdingiz. Yangi mashq boshlash uchun avval bittasini yakunlang yoki o'chiring.
            </p>
          )}

          <ul className="dark:divide-y dark:divide-gray-800">
            {visibleUnfinished.map((session) => {
              const subjectInfo = getSubjectInfo(session.subjectId);
              const topicName =
                session.topicId === 'all'
                  ? 'Kurs sinovi'
                  : subjectInfo.topics.find((t) => t.id === session.topicId)?.name ?? testKeyLabel(session.topicId) ?? session.topicId;
              const progress = session.totalQuestions > 0
                ? Math.round((session.answeredCount / session.totalQuestions) * 100)
                : 0;
              const isDiscarding = discardingId === session.id;
              return (
                <li key={session.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium text-gray-900 dark:text-white truncate">
                      {subjectInfo.uzName} • {topicName}
                    </p>
                    <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-0.5">
                      {session.answeredCount}/{session.totalQuestions} ta savol javob berilgan
                    </p>
                    <div className="neu-inset-sm mt-2 h-1.5 w-full max-w-xs rounded-full dark:bg-gray-800" role="presentation">
                      <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => resumePracticeSessionById(session.id)}
                      disabled={isDiscarding}
                      className="neu-primary-shadow h-10 px-4 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50"
                    >
                      Davom etish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDiscardSession(session.id)}
                      disabled={isDiscarding}
                      aria-label={`${subjectInfo.uzName} • ${topicName} mashqini o'chirish`}
                      className="neu-raised-sm active:neu-inset-sm h-10 px-4 rounded-xl dark:border-[1.5px] dark:border-gray-700 dark:bg-transparent text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-error-600 disabled:opacity-50"
                    >
                      {isDiscarding ? "O'chirilmoqda…" : "O'chirish"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {selectedMode === 'practice' && (
        <div className="space-y-4">
          {selectedSubject === 'english' && (
            <div className="neu-raised rounded-[24px] border-2 border-warning-500 px-5 py-4 text-sm text-warning-900 dark:bg-warning-500/10 dark:text-warning-100">
              <p className="font-semibold">English beta practice</p>
              <p className="mt-1 text-[13px] leading-5">Original, norasmiy Reading, Listening va Writing topshiriqlari bilan beta sinov. Bu rasmiy UZBMB imtihoni emas; yangi to‘plamlar bosqichma-bosqich qo‘shiladi.</p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-[17px] font-semibold text-brand-900 dark:text-white">Bo'limlar</h2>
            <div className="relative w-full sm:max-w-xs">
              <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={topicSearchQuery}
                onChange={(e) => setTopicSearchQuery(e.target.value)}
                aria-label="Mavzularni qidirish"
                placeholder="Mavzularni qidirish..."
                className="neu-inset h-11 w-full pl-10 pr-3 rounded-xl dark:bg-gray-900 dark:border-[1.5px] dark:border-gray-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-500 focus:outline-none focus-visible:outline-2 focus-visible:outline-brand-500 dark:focus:border-brand-500"
              />
            </div>
          </div>

          {/* One calm card per topic. Platform popularity/rating is omitted:
              it is not useful for choosing what the learner should study. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-[18px]">
            {topics.map((topic) => {
              const total = topic.questionCount ?? 0;
              const level = topicMastery?.[topic.id];

              return (
                <button
                  key={topic.id}
                  onClick={() => handleOpenTopic(topic)}
                  className="neu-raised-sm active:neu-inset-sm group flex flex-col gap-3 text-left rounded-[24px] p-4 transition-colors hover:outline-[1.5px] hover:outline-brand-200 focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-white/[0.03] dark:ring-1 dark:ring-gray-800 sm:p-[22px]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[13px] text-gray-500 dark:text-gray-400">{currentSubjectObj.uzName}</span>
                    {level && (
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-900 dark:text-white">
                        <MasteryTile level={level} size="xs" />
                        {MASTERY_STYLES[level].label}
                      </span>
                    )}
                  </span>

                  <h3 className="font-display text-[17px] font-semibold leading-snug text-brand-900 dark:text-white line-clamp-2">{topic.name}</h3>

                  <span className="mt-auto flex items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
                    <span className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <BookOpenCheck className="w-4 h-4 text-success-500" aria-hidden="true" />
                        {total} savol
                      </span>
                      <span className="flex items-center gap-1">
                        <Timer className="w-4 h-4 text-success-500" aria-hidden="true" />
                        ~{estimateMinutes(Math.min(total || 1, 20))} daq
                      </span>
                    </span>
                    <ChevronRight className="h-[18px] w-[18px] text-gray-500 group-hover:text-brand-500" aria-hidden="true" />
                  </span>
                </button>
              );
            })}

            {topics.length === 0 && (
              <p className="neu-inset col-span-full rounded-[28px] p-8 text-sm text-gray-500 dark:bg-white/[0.03] dark:text-gray-400 text-center">Qidiruvingizga mos mavzular topilmadi.</p>
            )}
          </div>
        </div>
      )}

      {/* Start-practice popup (the "ko'nikma oynasi") — only the
          decision-relevant question count and estimated time. Deliberately no
          participant/leaderboard list here: this is a solo practice launcher,
          not a competition.
          Rendered via a portal straight to <body>: this component's root is
          wrapped in `animate-fade-in`, which sets a `transform` — and any
          transform on an ancestor turns a `position: fixed` descendant into
          "fixed relative to that ancestor's box" instead of the real
          viewport (CSS containing-block rules), which is exactly what made
          this modal render low on the page instead of centered on screen.
          A portal sidesteps that ancestor entirely, so this can't recur no
          matter what animation classes wrap the trigger. */}
      {selectedTopicId && (() => {
        const topic = topics.find((t) => t.id === selectedTopicId);
        if (!topic) return null;
        // The real DB-aggregate count (topic.questionCount), not a client-side
        // filter over a capped local question cache — see the removed
        // `allQuestions`/`questionsByTopic` (AppContext's loadQuestions caps
        // at 1000 of the ~37k real questions, so filtering that cache by
        // topic showed 0 for the vast majority of topics even though they
        // have real content — exactly the "shows 15, opens to 0" bug).
        const questionCount = topic.questionCount ?? 0;
        const countOptions = Array.from(
          new Set([10, 20, 30, Math.min(questionCount, 30)].filter((count) => count > 0 && count <= questionCount)),
        ).sort((a, b) => a - b);
        // handleStartTopic clamps to the topic's real size, so show that number
        // rather than the raw default — a 15-question topic was reporting
        // "20 selected" next to buttons that only offered 10 and 15.
        const effectiveCount = Math.min(Math.max(1, questionCount), practiceQuestionCount);
        // A topic absent from the stats has never been answered: that is a real level (Boshlanmagan), not unknown.
        const level = topicMastery ? topicMastery[topic.id] ?? 'untouched' : undefined;
        const note = (topicNotes?.[topic.id] ?? '').trim();

        return createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/50 backdrop-blur-xs p-5 animate-fade-in"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setSelectedTopicId(null);
            }}
          >
            <div role="dialog" aria-modal="true" aria-labelledby="practice-topic-title" className="neu-modal w-full max-w-[560px] max-h-[92vh] overflow-y-auto rounded-[24px] sm:rounded-[28px] dark:bg-gray-900 dark:border dark:border-gray-800">
              <div className="p-[22px] sm:p-8 space-y-[22px]">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm text-gray-500 dark:text-gray-400">{currentSubjectObj.uzName}</p>
                    <h3 id="practice-topic-title" className="font-display mt-0.5 text-[22px] sm:text-[26px] font-semibold leading-tight text-brand-900 dark:text-white">{topic.name}</h3>
                  </div>
                  <button
                    onClick={() => setSelectedTopicId(null)}
                    aria-label="Mashq oynasini yopish"
                    className="neu-raised-sm active:neu-inset-sm inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl text-gray-900 transition-colors hover:text-brand-600 focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-gray-800 dark:text-white dark:hover:bg-gray-700"
                    title="Yopish"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {level && <MasterySteps level={level} />}

                {note && (
                  <div className="neu-inset rounded-[18px] px-5 py-[18px] dark:bg-white/[0.03]">
                    <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Qisqa eslatma</p>
                    <p className="mt-1.5 whitespace-pre-wrap text-base leading-relaxed text-gray-900 dark:text-white">{note}</p>
                  </div>
                )}

                {questionCount === 0 ? (
                  <p className="neu-inset rounded-[18px] px-5 py-4 text-sm text-gray-500 dark:bg-white/[0.03] dark:text-gray-400 text-center">Bu mavzuda hozircha savollar yo'q.</p>
                ) : (
                  <>
                    <fieldset>
                      <legend className="mb-2 text-sm font-semibold text-gray-500 dark:text-gray-400">
                        Mashq hajmini tanlang · mavzuda jami {questionCount.toLocaleString()} ta savol
                      </legend>
                      <div className="grid grid-cols-3 gap-2">
                        {countOptions.map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setPracticeQuestionCount(count)}
                            aria-pressed={effectiveCount === count}
                            className={`h-11 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                              effectiveCount === count
                                ? 'neu-inset-sm border-2 border-brand-500 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300'
                                : 'neu-raised-sm text-gray-700 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-transparent dark:text-gray-300'
                            }`}
                          >
                            {count} ta
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <p className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[15px] text-gray-700 dark:text-gray-300">
                      <span>
                        <span className="font-display text-xl font-semibold text-brand-900 dark:text-white">{effectiveCount}</span> ta savol
                      </span>
                      <span>Vaqt cheklanmagan</span>
                      <span className="hidden sm:inline">Javob darhol tekshiriladi</span>
                      <span className="text-gray-500 dark:text-gray-400">~{estimateMinutes(effectiveCount)} daq</span>
                    </p>

                    <button
                      onClick={() => handleStartTopic(topic)}
                      className="neu-primary-shadow flex h-[54px] sm:h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-5 text-[17px] font-semibold text-white transition-colors hover:bg-brand-600"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      Boshlash
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
};
