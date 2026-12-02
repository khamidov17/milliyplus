import React, { useEffect, useMemo, useState } from 'react';
import { Lock, ChevronRight, Clock } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { MockExamDefinition, MockExamResult, SubjectId } from '../../types';
import type { MockCardStatus, MockGrade, MockStatusMap } from './mockStatus';

export type { MockCardStatus, MockGrade, MockStatusMap } from './mockStatus';

interface MockExamsListProps {
  fixedSubjectId?: SubjectId;
  onChooseSubjects?: () => void;
  onStartMock: (mockDef: MockExamDefinition) => void;
  onViewResult: (resultId: string) => void;
  onLaunchEnglish?: () => void;
  onLaunchMath?: () => void;
  /** Per-mock state keyed by mock id. When absent, every mock is available and a mock with a saved result shows as done. */
  mockStatuses?: MockStatusMap;
}

const PAGE_SIZE = 12;

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

function formatDay(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getDate()}-${MONTHS[date.getMonth()]}`;
}

function formatTotalTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours} soat${minutes ? ` ${minutes} daq` : ''}`;
  return `${minutes} daq`;
}

function gradeTone(grade: MockGrade): string {
  if (grade === 'A+' || grade === 'A') return 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400';
  if (grade === 'B+' || grade === 'B') return 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300';
  if (grade === 'F') return 'bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400';
  return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
}

export const MockExamsList: React.FC<MockExamsListProps> = ({
  fixedSubjectId, onChooseSubjects,
  onStartMock,
  onViewResult,
  onLaunchEnglish,
  onLaunchMath,
  mockStatuses,
}) => {
  const { mockResults, allMockExams, subjects, userProfile, getSubjectInfo, setActiveTab } = useApp();
  const [activeTypeFilter, setActiveTypeFilter] = useState<'all' | 'mini' | 'full'>('all');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<SubjectId | null>(null);
  const [page, setPage] = useState(0);

  const enrolledIds = useMemo(() => userProfile.enrolledSubjects ?? [], [userProfile.enrolledSubjects]);
  const enrolledSubjects = subjects.filter((s) => enrolledIds.includes(s.id as SubjectId) && (!fixedSubjectId || s.id === fixedSubjectId));
  const visibleResults = mockResults.filter((r) => !fixedSubjectId || r.subjectId === fixedSubjectId);

  useEffect(() => {
    if (fixedSubjectId) { setSelectedSubjectFilter(enrolledIds.includes(fixedSubjectId) ? fixedSubjectId : null); return; }
    if (selectedSubjectFilter && enrolledIds.includes(selectedSubjectFilter)) return;
    setSelectedSubjectFilter(enrolledIds[0] ?? null);
  }, [enrolledIds, selectedSubjectFilter, fixedSubjectId]);

  useEffect(() => { setPage(0); }, [selectedSubjectFilter, activeTypeFilter]);

  const filteredMocks = allMockExams.filter((m) => {
    const matchesType = activeTypeFilter === 'all' || m.type === activeTypeFilter;
    const matchesSubject = selectedSubjectFilter !== null && m.subjectId === selectedSubjectFilter;
    const isEnrolledSubject = m.subjectId !== 'all' && enrolledIds.includes(m.subjectId as SubjectId);
    return matchesType && matchesSubject && isEnrolledSubject;
  });

  const latestResultByMock = useMemo(() => {
    const map = new Map<string, MockExamResult>();
    for (const r of mockResults) {
      const prev = map.get(r.mockId);
      if (!prev || new Date(r.completedAt).getTime() > new Date(prev.completedAt).getTime()) map.set(r.mockId, r);
    }
    return map;
  }, [mockResults]);

  const statusFor = (mock: MockExamDefinition, index: number): MockCardStatus => {
    const provided = mockStatuses?.[mock.id];
    if (provided) return provided;
    const result = latestResultByMock.get(mock.id);
    if (result) {
      return {
        state: 'done', order: index + 1, grade: result.grade, resultId: result.id,
        score: result.score, maxScore: result.maxScore, percentage: result.percentage, completedAt: result.completedAt,
      };
    }
    return { state: 'available', order: index + 1 };
  };

  // Only the numbered maths series carries a sequence number: the server's
  // status when it has loaded, else the same id rule the server uses
  // (sequentialMockNumber). /api/mock-exams comes back in table order, so the
  // series is sorted here (then every other mock by title), and an unnumbered
  // mock is never given a "Mock N" label that collides with the real Mock N.
  const sequenceOf = (mock: MockExamDefinition): number | undefined => {
    const provided = mockStatuses?.[mock.id]?.order;
    if (provided !== undefined) return provided;
    const match = mock.subjectId === 'mathematics' && mock.type !== 'b2b_custom' ? /^mock_math_(\d+)$/.exec(mock.id) : null;
    return match ? Number(match[1]) : undefined;
  };
  const orderedMocks = [...filteredMocks].sort((a, b) => {
    const oa = sequenceOf(a);
    const ob = sequenceOf(b);
    if (oa !== undefined && ob !== undefined) return oa - ob;
    if (oa !== undefined) return -1;
    if (ob !== undefined) return 1;
    return a.title.localeCompare(b.title);
  });
  const cards = orderedMocks.map((mock, index) => {
    const status = statusFor(mock, index);
    const number: number | null = mockStatuses?.[mock.id] ? status.order ?? null : sequenceOf(mock) ?? null;
    return { mock, status, number };
  });
  const numberById = new Map(cards.map((c) => [c.mock.id, c.number ?? undefined]));
  const nextCard = cards.find((c) => c.status.state === 'available') ?? null;
  const doneCount = cards.filter((c) => c.status.state === 'done').length;

  const subjectResults = visibleResults.filter((r) => selectedSubjectFilter === null || r.subjectId === selectedSubjectFilter);
  const avgPercentage = subjectResults.length
    ? Math.round(subjectResults.reduce((sum, r) => sum + r.percentage, 0) / subjectResults.length)
    : null;
  const bestResult = subjectResults.reduce<MockExamResult | null>((best, r) => (!best || r.percentage > best.percentage ? r : best), null);
  const totalSeconds = subjectResults.reduce((sum, r) => sum + r.timeSpentSeconds, 0);

  const pageCount = Math.ceil(cards.length / PAGE_SIZE);
  const pageCards = cards.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  const viewResultFor = (mock: MockExamDefinition, status: MockCardStatus) => {
    const id = (status.state === 'done' && status.resultId && mockResults.some((r) => r.id === status.resultId))
      ? status.resultId
      : latestResultByMock.get(mock.id)?.id;
    if (id) onViewResult(id);
  };

  const subjectName = (mock: MockExamDefinition) => (mock.subjectId === 'all' ? 'Barcha fanlar' : getSubjectInfo(mock.subjectId).name);

  const chip = (active: boolean) =>
    `h-9 whitespace-nowrap rounded-full px-4 text-sm transition-colors ${
      active
        ? 'neu-inset-sm font-semibold text-brand-600 dark:bg-brand-500 dark:text-white'
        : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
    }`;

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[28px] font-semibold leading-tight tracking-tight text-brand-900 dark:text-white sm:text-[34px]">Mock imtihonlar</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Vaqt chegaralangan mashq sinovlari. Natijalar rasmiy imtihon bahosi emas.</p>
        </div>
        {enrolledSubjects.length > 1 && (
          <div className="flex max-w-full items-center gap-2 overflow-x-auto no-scrollbar">
            {enrolledSubjects.map((subj) => (
              <button
                key={subj.id}
                onClick={() => setSelectedSubjectFilter(subj.id)}
                className={`h-11 whitespace-nowrap rounded-full px-5 text-sm font-semibold transition-colors ${
                  selectedSubjectFilter === subj.id
                    ? 'neu-inset-sm text-brand-600 dark:bg-brand-500 dark:text-white'
                    : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
                }`}
              >
                {subj.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {(onLaunchEnglish || onLaunchMath) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {onLaunchEnglish && (
            <button onClick={onLaunchEnglish} className="neu-raised-sm h-10 rounded-xl px-4 text-sm font-semibold text-brand-500 hover:text-brand-700 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-brand-300">
              🇬🇧 Ingliz tili test yechuvchisi (Bo'lingan ekran va AI Writing)
            </button>
          )}
          {onLaunchMath && (
            <button onClick={onLaunchMath} className="neu-raised-sm h-10 rounded-xl px-4 text-sm font-semibold text-brand-500 hover:text-brand-700 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-brand-300">
              📐 Matematika to'liq varianti (36-45 ochiq savollar)
            </button>
          )}
        </div>
      )}

      {enrolledSubjects.length === 0 ? (
        <div className="neu-inset rounded-[24px] p-8 text-center dark:border dark:border-brand-500/20 dark:bg-brand-500/10">
          <h3 className="font-display text-lg font-semibold text-brand-900 dark:text-white">Avval fanlaringizni tanlang</h3>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">Mock testlar faqat tanlangan fanlaringiz uchun ko‘rsatiladi.</p>
          <button onClick={() => onChooseSubjects ? onChooseSubjects() : setActiveTab('profile')} className="neu-primary-shadow mt-5 h-[52px] rounded-xl bg-brand-500 px-6 font-semibold text-white hover:bg-brand-600">Fan qo‘shish</button>
        </div>
      ) : allMockExams.length === 0 ? (
        // The server only returns mocks for subjects this student is enrolled
        // in, and most subjects have no mock paper yet — so "keep practising"
        // would be a lie here: nothing a student does on this screen makes one
        // appear. Name the two things that actually help instead.
        <div className="neu-inset rounded-[24px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
          <p className="text-base font-semibold text-gray-900 dark:text-white">
            {enrolledSubjects.length === 1
              ? `${enrolledSubjects[0].name} fani uchun sinov imtihoni hali tayyorlanmagan.`
              : 'Tanlangan fanlaringiz uchun sinov imtihoni hali tayyorlanmagan.'}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500 dark:text-gray-400">
            Sinov imtihonlari hozircha ayrim fanlar uchun ochilgan. Boshqa fan qo‘shsangiz, o‘sha fan uchun sinov bo‘lsa shu yerda paydo bo‘ladi. Shu orada Darslar bo‘limidan istalgan mavzuni mashq qilishingiz mumkin — savollar bazasi to‘liq ochiq.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => (onChooseSubjects ? onChooseSubjects() : setActiveTab('profile'))}
              className="neu-primary-shadow h-[52px] rounded-xl bg-brand-500 px-6 font-semibold text-white hover:bg-brand-600"
            >
              Fan qo‘shish
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lessons')}
              className="neu-raised-sm h-[52px] rounded-xl px-6 font-semibold text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:hover:bg-white/[0.04]"
            >
              Darslarga o‘tish
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Summary tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <div className="neu-inset rounded-[20px] px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm text-gray-500 dark:text-gray-400">Yechildi</p>
              <p className="mt-1 font-display text-2xl font-semibold tracking-tight text-brand-900 dark:text-white sm:text-[28px]">{doneCount} / {cards.length}</p>
            </div>
            <div className="neu-inset rounded-[20px] px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm text-gray-500 dark:text-gray-400">O'rtacha natija</p>
              <p className="mt-1 font-display text-2xl font-semibold tracking-tight text-brand-900 dark:text-white sm:text-[28px]">{avgPercentage === null ? '—' : `${avgPercentage}%`}</p>
            </div>
            <div className="neu-inset rounded-[20px] px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm text-gray-500 dark:text-gray-400">Eng yaxshi natija</p>
              {bestResult ? (
                <p className="mt-1 flex min-w-0 items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold tracking-tight text-success-600 dark:text-success-400 sm:text-[28px]">{bestResult.grade}</span>
                  <span className="truncate text-sm font-semibold text-gray-500 dark:text-gray-400">{bestResult.percentage}%</span>
                </p>
              ) : (
                <p className="mt-1 font-display text-2xl font-semibold text-brand-900 dark:text-white sm:text-[28px]">—</p>
              )}
            </div>
            <div className="neu-inset rounded-[20px] px-5 py-4 dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm text-gray-500 dark:text-gray-400">Jami vaqt</p>
              <p className="mt-1 font-display text-2xl font-semibold tracking-tight text-brand-900 dark:text-white sm:text-[28px]">{subjectResults.length ? formatTotalTime(totalSeconds) : '—'}</p>
            </div>
          </div>

          {/* Next mock hero */}
          {nextCard && (
            <div className="neu-raised flex flex-col gap-5 rounded-[28px] p-6 sm:flex-row sm:items-center sm:p-7 dark:border dark:border-gray-800 dark:bg-gray-900">
              <div className="neu-primary-shadow flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-2xl bg-brand-500 font-display text-4xl font-semibold text-white sm:h-[84px] sm:w-[84px]">
                {nextCard.number ?? <Clock className="h-9 w-9" aria-hidden="true" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-gray-500 dark:text-gray-400">Navbatdagi mock</p>
                <h3 className="mt-1 font-display text-xl font-semibold leading-snug tracking-tight text-brand-900 dark:text-white sm:text-[26px]">{nextCard.mock.title}</h3>
                <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600 dark:text-gray-300">
                  <span>{nextCard.mock.questionCount} savol</span>
                  <span>{nextCard.mock.durationMinutes} daqiqa</span>
                  <span>{subjectName(nextCard.mock)}</span>
                </p>
              </div>
              <button
                onClick={() => onStartMock(nextCard.mock)}
                className="neu-primary-shadow h-14 shrink-0 rounded-xl bg-brand-500 px-7 font-semibold text-white transition-colors hover:bg-brand-600"
              >
                {nextCard.status.state === 'available' && nextCard.status.inProgress ? 'Davom ettirish' : 'Boshlash'}
              </button>
            </div>
          )}

          {/* All mocks */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <h3 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">Barcha mocklar</h3>
            <div className="flex max-w-full items-center gap-2 overflow-x-auto no-scrollbar">
              {pageCount > 1 && Array.from({ length: pageCount }, (_, i) => (
                <button key={i} onClick={() => setPage(i)} className={chip(page === i)}>
                  {i * PAGE_SIZE + 1}–{Math.min(cards.length, (i + 1) * PAGE_SIZE)}
                </button>
              ))}
              {pageCount > 1 && <span className="mx-1 h-6 w-px shrink-0 bg-gray-300 dark:bg-gray-700" />}
              {(['all', 'full', 'mini'] as const).map((filter) => (
                <button key={filter} onClick={() => setActiveTypeFilter(filter)} className={chip(activeTypeFilter === filter)}>
                  {filter === 'all' ? 'Barchasi' : filter === 'full' ? "To'liq" : 'Qisqa'}
                </button>
              ))}
            </div>
          </div>

          {cards.length === 0 ? (
            <div className="neu-inset rounded-[24px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
              <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Tanlangan fan/format bo'yicha sinov imtihonlari topilmadi.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {pageCards.map(({ mock, status, number }) => {
                if (status.state === 'locked') {
                  const afterNumber = status.unlocksAfterMockId ? numberById.get(status.unlocksAfterMockId) : undefined;
                  return (
                    <div key={mock.id} className="neu-inset-sm flex min-h-[150px] flex-col rounded-[22px] p-[18px] dark:border-[1.5px] dark:border-dashed dark:border-gray-700 dark:bg-gray-900/40">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-display text-[17px] font-semibold tracking-tight text-gray-500 dark:text-gray-400">{number !== null ? `Mock ${number}` : mock.type === 'mini' ? 'Mini test' : 'Sinov'}</h4>
                        <Lock className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400" aria-label="Yopiq" />
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">{mock.title}</p>
                      <p className="mt-3 text-[13px] text-gray-500 dark:text-gray-400">
                        {afterNumber ? `Mock ${afterNumber} dan keyin ochiladi` : 'Oldingi mockdan keyin ochiladi'}
                      </p>
                    </div>
                  );
                }

                if (status.state === 'done') {
                  const pct = typeof status.percentage === 'number'
                    ? status.percentage
                    : typeof status.score === 'number' && status.maxScore ? Math.round((status.score / status.maxScore) * 100) : null;
                  const day = formatDay(status.completedAt);
                  const canView = Boolean((status.resultId && mockResults.some((r) => r.id === status.resultId)) || latestResultByMock.get(mock.id));
                  return (
                    <div key={mock.id} className="neu-raised-sm flex flex-col rounded-[22px] p-[18px] dark:border dark:border-gray-800 dark:bg-gray-900">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-display text-[17px] font-semibold tracking-tight text-brand-900 dark:text-white">{number !== null ? `Mock ${number}` : mock.type === 'mini' ? 'Mini test' : 'Sinov'}</h4>
                        <span className={`rounded-full px-2.5 py-0.5 font-display text-sm font-semibold ${gradeTone(status.grade)}`}>{status.grade}</span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">{mock.title}</p>
                      {(pct !== null || day) && (
                        <div className="mt-3">
                          <div className="flex items-center justify-between text-[13px] text-gray-700 dark:text-gray-300">
                            <span>{typeof status.score === 'number' ? `${status.score} ball` : pct !== null ? `${pct}%` : ''}</span>
                            {day && <span>{day}</span>}
                          </div>
                          {pct !== null && (
                            <div className="neu-inset-sm mt-1.5 h-1.5 w-full overflow-hidden rounded-full dark:bg-gray-800">
                              <div className="h-full rounded-full bg-success-500" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                            </div>
                          )}
                        </div>
                      )}
                      <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                        {canView ? (
                          <button onClick={() => viewResultFor(mock, status)} className="text-[13px] font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-300">
                            Natijani ko'rish
                          </button>
                        ) : <span />}
                        <button onClick={() => onStartMock(mock)} className="text-[13px] font-semibold text-gray-500 hover:text-brand-500 dark:text-gray-400">
                          Qayta yechish
                        </button>
                      </div>
                    </div>
                  );
                }

                const isNext = nextCard?.mock.id === mock.id;
                return (
                  <div
                    key={mock.id}
                    className={`neu-raised-sm flex flex-col rounded-[22px] p-[18px] dark:bg-gray-900 ${
                      isNext ? 'outline outline-2 outline-offset-[-2px] outline-brand-500' : 'dark:border dark:border-gray-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="font-display text-[17px] font-semibold tracking-tight text-brand-900 dark:text-white">{number !== null ? `Mock ${number}` : mock.type === 'mini' ? 'Mini test' : 'Sinov'}</h4>
                      <span className="rounded-full bg-brand-500 px-2 py-0.5 text-xs font-semibold text-white">Ochiq</span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">{mock.title}</p>
                    <p className="mt-2 flex items-center gap-1.5 text-[13px] text-gray-700 dark:text-gray-300">
                      <Clock className="h-3.5 w-3.5 text-gray-500" />
                      {mock.questionCount} savol, {mock.durationMinutes} daqiqa
                    </p>
                    <div className="mt-auto pt-3">
                      <button
                        onClick={() => onStartMock(mock)}
                        className="neu-primary-shadow h-10 w-full rounded-xl bg-brand-500 text-sm font-semibold text-white transition-colors hover:bg-brand-600"
                      >
                        {status.inProgress ? 'Davom ettirish' : 'Boshlash'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Past Mock Results History */}
      <div className="neu-raised space-y-3 rounded-[28px] p-5 sm:p-6 dark:bg-gray-900">
        <h3 className="font-display text-lg font-semibold tracking-tight text-brand-900 dark:text-white">O'tgan sinov imtihonlari natijalari</h3>

        {visibleResults.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Hozircha sinov imtihonlari topshirilmagan.</p>
        ) : (
          <div className="divide-y divide-gray-300/60 dark:divide-gray-800">
            {visibleResults.map((res) => (
              <div key={res.id} className="flex items-center justify-between gap-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl ${gradeTone(res.grade)}`}>
                    <span className="font-display text-base font-semibold leading-none">{res.grade}</span>
                    <span className="mt-0.5 text-[9px] font-semibold opacity-80">{res.score}/{res.maxScore}</span>
                  </div>
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-semibold text-gray-900 dark:text-white/90">{res.mockTitle}</h4>
                    <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {res.correctAnswers} to'g'ri • {res.wrongAnswers} noto'g'ri • {res.percentage}% aniqlik
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => onViewResult(res.id)}
                  className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-500 hover:text-brand-600 dark:text-brand-300"
                >
                  <span className="hidden sm:inline">Hisobotni ko'rish</span><span className="sm:hidden">Ko'rish</span> <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
