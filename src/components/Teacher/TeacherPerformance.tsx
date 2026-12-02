import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/useApp';
import { TeacherVisualAnalytics } from '../TeacherVisualAnalytics';
import { Users, Award, Search, ChevronRight, ChevronLeft, TrendingUp, Target, BarChart3, Loader2, AlertCircle, RefreshCw, Clock3, CalendarDays } from 'lucide-react';

const formatDuration = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainder = safeSeconds % 60;
  return hours > 0 ? `${hours}s ${minutes}d` : minutes > 0 ? `${minutes}d ${remainder}s` : `${remainder}s`;
};

export const TeacherPerformance: React.FC = () => {
  const { b2bGroups, studentPerformance, loadStudentPerformance, teacherPerformance, loadTeacherPerformance, groupAnalytics, loadGroupAnalytics, subjects } = useApp();

  const [view, setView] = useState<'students' | 'me'>('students');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isLoadingStudent, setIsLoadingStudent] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [isLoadingGroup, setIsLoadingGroup] = useState(false);
  const [isLoadingTeacher, setIsLoadingTeacher] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);
  const [teacherError, setTeacherError] = useState<string | null>(null);
  const studentSelectionRequestRef = useRef(0);
  const groupSelectionRequestRef = useRef(0);

  const loadTeacherSummary = async () => {
    setTeacherError(null);
    setIsLoadingTeacher(true);
    try {
      await loadTeacherPerformance();
    } catch (err) {
      setTeacherError(err instanceof Error ? err.message : "Natijadorlikni yuklab bo'lmadi.");
    } finally {
      setIsLoadingTeacher(false);
    }
  };

  useEffect(() => {
    if (view === 'me') {
      setSelectedGroupId(null);
      void loadTeacherSummary();
    }
    // Context actions are intentionally not effect dependencies: they are
    // recreated with context state and would re-fetch on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const handleSelectGroup = async (groupId: string) => {
    const requestId = ++groupSelectionRequestRef.current;
    setSelectedGroupId(groupId || null);
    setGroupError(null);
    if (!groupId) {
      setIsLoadingGroup(false);
      return;
    }
    setIsLoadingGroup(true);
    try {
      await loadGroupAnalytics(groupId);
    } catch (err) {
      if (requestId === groupSelectionRequestRef.current) {
        setGroupError(err instanceof Error ? err.message : "Guruh analitikasini yuklab bo'lmadi.");
      }
    } finally {
      if (requestId === groupSelectionRequestRef.current) setIsLoadingGroup(false);
    }
  };

  const allStudents = useMemo(() => {
    const map = new Map<string, { id: string; name: string; phoneNumber: string; groupNames: Set<string> }>();
    for (const g of b2bGroups) {
      for (const s of g.students ?? []) {
        const existing = map.get(s.id);
        if (existing) existing.groupNames.add(g.name);
        else map.set(s.id, { id: s.id, name: s.name, phoneNumber: s.phoneNumber, groupNames: new Set([g.name]) });
      }
    }
    const query = search.trim().toLowerCase();
    return Array.from(map.values())
      .map((student) => ({ ...student, groupName: Array.from(student.groupNames).join(', ') }))
      .filter((student) => !query || student.name.toLowerCase().includes(query) || student.phoneNumber.includes(query));
  }, [b2bGroups, search]);

  const handleSelectStudent = async (studentId: string) => {
    const requestId = ++studentSelectionRequestRef.current;
    setSelectedStudentId(studentId);
    setSelectedSubjectId(null);
    setSelectedTopicId(null);
    setStudentError(null);
    setIsLoadingStudent(true);
    try {
      await loadStudentPerformance(studentId);
    } catch (err) {
      if (requestId === studentSelectionRequestRef.current) {
        setStudentError(err instanceof Error ? err.message : "O'quvchi natijasini yuklab bo'lmadi.");
      }
    } finally {
      if (requestId === studentSelectionRequestRef.current) setIsLoadingStudent(false);
    }
  };

  const selectedSubject = studentPerformance?.subjects.find((s) => s.subjectId === selectedSubjectId);
  const selectedTopic = selectedSubject?.topics.find((t) => t.topicId === selectedTopicId);

  // Helper to resolve topic names for analytics display
  const resolveTopicName = useMemo(() => {
    const topicMap = new Map<string, string>();
    for (const subject of subjects) {
      for (const topic of subject.topics) {
        topicMap.set(topic.id, topic.name);
      }
    }
    return (topicId: string) => topicMap.get(topicId) || topicId;
  }, [subjects]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 p-1.5 rounded-2xl border border-gray-200 dark:border-gray-800 w-fit" role="tablist" aria-label="Natijadorlik ko'rinishi">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'students'}
          onClick={() => setView('students')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            view === 'students' ? 'bg-brand-700 dark:bg-brand-700 text-white shadow-xs' : 'text-gray-700 dark:text-gray-200'
          }`}
        >
          <Users className="w-4 h-4" /> O'quvchilar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'me'}
          onClick={() => setView('me')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            view === 'me' ? 'bg-brand-700 dark:bg-brand-700 text-white shadow-xs' : 'text-gray-700 dark:text-gray-200'
          }`}
        >
          <Award className="w-4 h-4" /> Mening natijadorligim
        </button>
      </div>

      {view === 'students' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-500 dark:text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O'quvchilarni qidirish…"
                aria-label="O'quvchini ism yoki telefon bo'yicha qidirish"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs"
              />
            </div>
            <div className="space-y-1.5 max-h-[32rem] overflow-y-auto">
              {allStudents.map((s) => (
                <button
                  key={s.id}
                  onClick={() => handleSelectStudent(s.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    selectedStudentId === s.id ? 'bg-white dark:bg-gray-900 border-brand-700 dark:border-brand-700 ring-1 ring-brand-700 dark:ring-brand-700/20' : 'bg-gray-50 dark:bg-gray-800/60 border-gray-200 dark:border-gray-800 hover:bg-gray-50'
                  }`}
                >
                  <p className="text-xs font-bold text-gray-800 dark:text-white/90">{s.name}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">{s.groupName}</p>
                </button>
              ))}
              {allStudents.length === 0 && (
                <div className="rounded-2xl border border-dashed border-gray-300 p-5 text-center dark:border-gray-700">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">{search ? "Qidiruvga mos o'quvchi topilmadi." : "Hozircha o'quvchilar yo'q."}</p>
                  {search && <button type="button" onClick={() => setSearch('')} className="mt-2 text-xs font-bold text-brand-700 dark:text-brand-400">Qidiruvni tozalash</button>}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm min-h-[24rem]">
            {!selectedStudentId ? (
              <p className="text-xs text-gray-500 dark:text-gray-400">Batafsil natijadorlikni ko'rish uchun o'quvchini tanlang.</p>
            ) : isLoadingStudent ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 className="w-6 h-6 animate-spin text-brand-700 dark:text-brand-400" />
              </div>
            ) : studentError ? (
              <div className="flex h-full min-h-48 flex-col items-center justify-center text-center" role="alert">
                <AlertCircle className="h-6 w-6 text-error-500" />
                <p className="mt-2 text-sm font-semibold text-gray-800 dark:text-white/90">Natija yuklanmadi</p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{studentError}</p>
                <button type="button" onClick={() => void handleSelectStudent(selectedStudentId)} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 dark:border-gray-700 dark:text-gray-200"><RefreshCw className="h-4 w-4" /> Qayta urinish</button>
              </div>
            ) : !studentPerformance ? (
              <p className="text-xs text-gray-500 dark:text-gray-400">Bu o'quvchi uchun natija topilmadi.</p>
            ) : selectedTopic ? (
              <div className="space-y-3">
                <button onClick={() => setSelectedTopicId(null)} className="text-xs font-bold text-brand-700 dark:text-brand-400 flex items-center gap-1">
                  <ChevronLeft className="w-3.5 h-3.5" /> {selectedSubject?.subjectName}ga qaytish
                </button>
                <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">{selectedTopic.topicName}</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">{selectedTopic.attempted} urinish • {selectedTopic.accuracy}% aniqlik</p>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {selectedTopic.attempts.map((a) => (
                    <div key={`${a.questionId}-${a.answeredAt}`} className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 flex items-start justify-between gap-3">
                      <p className="text-[11px] text-gray-800 dark:text-white/90 flex-1">{a.questionText}</p>
                      <div className="flex shrink-0 items-center gap-2">
                        {a.timeSpentSeconds !== null && <span className="text-[10px] text-gray-500 dark:text-gray-400">{formatDuration(a.timeSpentSeconds)}</span>}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${a.isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {a.isCorrect ? "To'g'ri" : "Noto'g'ri"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : selectedSubject ? (
              <div className="space-y-3">
                <button onClick={() => setSelectedSubjectId(null)} className="text-xs font-bold text-brand-700 dark:text-brand-400 flex items-center gap-1">
                  <ChevronLeft className="w-3.5 h-3.5" /> Fanlarga qaytish
                </button>
                <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">{selectedSubject.subjectName}</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">{selectedSubject.attempted} bajarildi • {selectedSubject.accuracy}% aniqlik</p>
                <div className="space-y-2">
                  {selectedSubject.topics.map((t) => (
                    <button
                      key={t.topicId}
                      onClick={() => setSelectedTopicId(t.topicId)}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 transition-colors"
                    >
                      <div className="text-left">
                        <p className="text-xs font-bold text-gray-800 dark:text-white/90">{t.topicName}</p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t.attempted} bajarildi</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold ${t.accuracy >= 70 ? 'text-emerald-700' : 'text-rose-700'}`}>{t.accuracy}%</span>
                        <ChevronRight className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">{studentPerformance.studentName}</h3>
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">Aniqlik</p>
                    <p className="mt-1 text-xl font-black text-gray-900 dark:text-white">{studentPerformance.accuracy === null ? '—' : `${studentPerformance.accuracy}%`}</p>
                    {studentPerformance.accuracyVsCohort !== null && (
                      <p className={`mt-1 text-[10px] font-semibold ${studentPerformance.accuracyVsCohort >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        Guruhlar o'rtachasidan {studentPerformance.accuracyVsCohort >= 0 ? '+' : ''}{studentPerformance.accuracyVsCohort} foiz band
                      </p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400"><BarChart3 className="h-3 w-3" /> Javoblar</p>
                    <p className="mt-1 text-xl font-black text-gray-900 dark:text-white">{studentPerformance.correctAnswers}/{studentPerformance.totalAnswered}</p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400"><Clock3 className="h-3 w-3" /> Sarflangan vaqt</p>
                    <p className="mt-1 text-xl font-black text-gray-900 dark:text-white">{formatDuration(studentPerformance.totalTimeSpentSeconds)}</p>
                    <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">O'rtacha: {studentPerformance.averageTimePerAnswerSeconds === null ? '—' : formatDuration(studentPerformance.averageTimePerAnswerSeconds)}</p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400"><CalendarDays className="h-3 w-3" /> Faol kunlar</p>
                    <p className="mt-1 text-xl font-black text-gray-900 dark:text-white">{studentPerformance.activeDays}</p>
                    <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">Taqqoslash: {studentPerformance.cohortStudentCount || 0} o'quvchi</p>
                  </div>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400">Fan va mavzu bo'yicha barcha urinishlarni ko'rish uchun fanni tanlang.</p>
                <div className="space-y-2">
                  {studentPerformance.subjects.map((s) => (
                    <button
                      key={s.subjectId}
                      onClick={() => setSelectedSubjectId(s.subjectId)}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 transition-colors"
                    >
                      <div className="text-left">
                        <p className="text-xs font-bold text-gray-800 dark:text-white/90">{s.subjectName}</p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400">{s.attempted} bajarildi • {s.topics.length} mavzu</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold ${s.accuracy >= 70 ? 'text-emerald-700' : 'text-rose-700'}`}>{s.accuracy}%</span>
                        <ChevronRight className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                      </div>
                    </button>
                  ))}
                  {studentPerformance.subjects.length === 0 && <p className="text-xs text-gray-400 dark:text-gray-500 italic">Hozircha mashq tarixi yo'q.</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'me' && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-gray-800 dark:text-white/90">Guruhdni tanlang:</label>
            <select
              value={selectedGroupId || ''}
              onChange={(e) => handleSelectGroup(e.target.value)}
              aria-label="Natijadorlik uchun guruhni tanlang"
              className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs font-medium"
            >
              <option value="">Barchasi (Umumiy statistika)</option>
              {b2bGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {isLoadingGroup || isLoadingTeacher ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-brand-700 dark:text-brand-400" />
            </div>
          ) : teacherError || groupError ? (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-3xl border border-error-200 bg-error-50 p-6 text-center dark:border-error-500/30 dark:bg-error-500/10" role="alert">
              <AlertCircle className="h-6 w-6 text-error-500" />
              <p className="mt-2 text-sm font-semibold text-error-700 dark:text-error-400">Natijadorlik yuklanmadi</p>
              <p className="mt-1 text-xs text-error-600 dark:text-error-400">{groupError || teacherError}</p>
              <button type="button" onClick={() => selectedGroupId ? void handleSelectGroup(selectedGroupId) : void loadTeacherSummary()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-error-600 px-4 py-2 text-xs font-bold text-white"><RefreshCw className="h-4 w-4" /> Qayta urinish</button>
            </div>
          ) : !teacherPerformance ? (
            <div className="rounded-3xl border border-dashed border-gray-300 p-10 text-center dark:border-gray-700">
              <p className="text-sm font-semibold text-gray-800 dark:text-white/90">Hali umumiy natija yo'q</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Guruh o'quvchilari savol yechgach natijadorlik paydo bo'ladi.</p>
            </div>
          ) : selectedGroupId && groupAnalytics ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> O'rtacha aniqlik
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{groupAnalytics.groupAvgAccuracy ?? '—'}{groupAnalytics.groupAvgAccuracy !== null && '%'}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <Target className="w-3.5 h-3.5" /> O'tish ko'rsatkichi
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{groupAnalytics.groupPassRate ?? '—'}{groupAnalytics.groupPassRate !== null && '%'}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5" /> Yechilgan savollar
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{groupAnalytics.totalSolved}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5" /> Faol o'quvchilar (7 kun)
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{groupAnalytics.activeStudents7d}</h3>
                </div>
              </div>

              <TeacherVisualAnalytics
                groups={b2bGroups}
                weeklyTrend={groupAnalytics.weeklyTrend}
                topicBreakdown={groupAnalytics.topicBreakdown}
                resolveTopicName={resolveTopicName}
              />
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> Faol o'quvchilar
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{teacherPerformance.activeStudents}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <Target className="w-3.5 h-3.5" /> O'rtacha aniqlik
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{teacherPerformance.avgAccuracy ?? '—'}{teacherPerformance.avgAccuracy !== null && '%'}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5" /> O'tish ko'rsatkichi
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{teacherPerformance.passRate ?? '—'}{teacherPerformance.passRate !== null && '%'}</h3>
                </div>
                <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                  <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5" /> Yechilgan savollar
                  </span>
                  <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90 mt-1">{teacherPerformance.totalSolved}</h3>
                </div>
              </div>

              <TeacherVisualAnalytics
                groups={b2bGroups}
                weeklyTrend={teacherPerformance.weeklyTrend}
                topicBreakdown={teacherPerformance.topicBreakdown}
                resolveTopicName={resolveTopicName}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};
