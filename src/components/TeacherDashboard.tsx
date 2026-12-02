import React, { useMemo } from 'react';
import { useApp } from '../context/useApp';
import { TeacherGroups } from './Teacher/TeacherGroups';
import { TeacherHomework } from './Teacher/TeacherHomework';
import { TeacherPerformance } from './Teacher/TeacherPerformance';
import { TeacherBusinessSettings } from './Teacher/TeacherBusinessSettings';
import { TeacherQuestionBank } from './Teacher/TeacherQuestionBank';
import { TeacherProfile } from './Teacher/TeacherProfile';
import { CenterAdminStats } from './B2B/CenterAdminStats';
import { Users, Crown, NotebookPen, Clock, ChevronRight, BookOpenCheck, Plus } from 'lucide-react';

/**
 * Classroom-style overview: a tile per group (cover photo, subject, real
 * student count) plus a couple of headline numbers. Read-only — clicking a
 * tile jumps into Performance for a closer look at that group's students.
 */
const TeacherDashboardOverview: React.FC<{ isCenterAdmin: boolean }> = ({ isCenterAdmin }) => {
  const { b2bGroups, homework, setActiveTab, getSubjectInfo } = useApp();

  const totalStudents = useMemo(
    () => new Set(b2bGroups.flatMap((g) => (g.students ?? []).map((s) => s.id))).size,
    [b2bGroups]
  );
  const activeHomeworkCount = useMemo(() => {
    const now = Date.now();
    return homework.filter((h) => now >= new Date(h.visibleFrom).getTime() && (!h.visibleUntil || now <= new Date(h.visibleUntil).getTime())).length;
  }, [homework]);

  return (
    <div className="space-y-6">
      {/* Center Admin Stats — only show for center_admin role */}
      {isCenterAdmin && <CenterAdminStats />}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase block mb-1">Guruhlar</span>
          <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{b2bGroups.length}</h3>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase block mb-1">O'quvchilar</span>
          <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{totalStudents}</h3>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
          <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase block mb-1">Faol uyga vazifalar</span>
          <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{activeHomeworkCount}</h3>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <button onClick={() => setActiveTab('teacher_questions')} className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-theme-xs transition hover:border-brand-300 hover:bg-brand-50/50 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><BookOpenCheck className="h-5 w-5" /></span>
          <span><span className="block text-sm font-bold text-gray-900 dark:text-white">Savol yaratish</span><span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">Savollar bankini ochish</span></span>
          <ChevronRight className="ml-auto h-4 w-4 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
        </button>
        <button onClick={() => setActiveTab('teacher_homework')} className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-theme-xs transition hover:border-brand-300 hover:bg-brand-50/50 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><NotebookPen className="h-5 w-5" /></span>
          <span><span className="block text-sm font-bold text-gray-900 dark:text-white">Uy vazifasi</span><span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">Yangi topshiriq rejalash</span></span>
          <ChevronRight className="ml-auto h-4 w-4 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
        </button>
        <button onClick={() => setActiveTab('teacher_groups')} className="group flex min-h-20 items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-theme-xs transition hover:border-brand-300 hover:bg-brand-50/50 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300"><Plus className="h-5 w-5" /></span>
          <span><span className="block text-sm font-bold text-gray-900 dark:text-white">Guruh boshqaruvi</span><span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">O'quvchilar va davomat</span></span>
          <ChevronRight className="ml-auto h-4 w-4 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
        </button>
      </div>

      <div>
        <h3 className="font-serif font-bold text-sm text-gray-800 dark:text-white/90 mb-3">Mening guruhlarim</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {b2bGroups.map((group) => {
            const subject = getSubjectInfo(group.subjectId);
            return (
              <button
                key={group.id}
                onClick={() => setActiveTab('teacher_performance')}
                className="text-left rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:border-brand-700 hover:shadow-md transition-all"
              >
                <div
                  className="h-24 bg-cover bg-center"
                  style={{
                    backgroundImage: group.coverImageUrl ? `url(${group.coverImageUrl})` : undefined,
                    backgroundColor: group.coverImageUrl ? undefined : subject?.color ?? '#2B5B84'
                  }}
                />
                <div className="p-4 space-y-1">
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: subject?.color ?? '#2B5B84' }}>
                    {subject?.name ?? group.subjectId}
                  </span>
                  <h4 className="font-bold text-sm text-gray-800 dark:text-white/90 line-clamp-1">{group.name}</h4>
                  <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {group.students?.length ?? 0} o'quvchi
                  </p>
                </div>
              </button>
            );
          })}
          {b2bGroups.length === 0 && (
            <button
              onClick={() => setActiveTab('teacher_groups')}
              className="rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 p-8 text-center text-xs font-bold text-gray-500 dark:text-gray-400 hover:border-brand-700 hover:text-brand-700 transition-colors"
            >
              Hozircha guruhlar yo'q — birinchisini "Mening guruhlarim" bo'limida yarating
            </button>
          )}
        </div>
      </div>

      {homework.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-serif font-bold text-sm text-gray-800 dark:text-white/90">So'nggi uyga vazifalar</h3>
            <button onClick={() => setActiveTab('teacher_homework')} className="text-xs font-bold text-brand-700 dark:text-brand-400 flex items-center gap-1">
              Barchasini ko'rish <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {homework.slice(0, 3).map((hw) => (
              <div key={hw.id} className="p-3.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <NotebookPen className="w-4 h-4 text-brand-700 dark:text-brand-400 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-gray-800 dark:text-white/90">{hw.title}</p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {hw.visibleUntil ? `${new Date(hw.visibleUntil).toLocaleDateString()} gacha` : 'Muddat belgilanmagan'}
                    </p>
                  </div>
                </div>
                {typeof hw.assignedCount === 'number' && (
                  <span className="text-[11px] font-bold text-gray-800 dark:text-white/90 shrink-0">
                    {hw.completedCount}/{hw.assignedCount} bajarildi
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const TeacherDashboard: React.FC = () => {
  const { activeTab, userRole, b2bGroups, teachers, telegramUser } = useApp();
  const isCenterAdmin = userRole === 'center_admin';

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-6 animate-fade-in pb-16">
      {/* Header — real numbers, no marketing copy (same treatment as the B2C Dashboard hero) */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-brand-700 dark:text-brand-400 uppercase tracking-widest mb-1">
            {isCenterAdmin ? <Crown className="w-4 h-4" /> : <Users className="w-4 h-4" />}
            <span>{isCenterAdmin ? "Markaz administratori" : "O'qituvchi"} • {telegramUser?.centerName ?? 'B2B'}</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white sm:text-2xl">{telegramUser?.name ?? 'Bosh sahifa'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-gray-700 dark:text-gray-200 sm:justify-end">
          <span>{b2bGroups.length} ta guruh</span>
          <span className="text-gray-200">•</span>
          <span>{new Set(b2bGroups.flatMap((g) => (g.students ?? []).map((s) => s.id))).size} ta o'quvchi</span>
          {isCenterAdmin && (
            <>
              <span className="text-gray-200">•</span>
              <span>{teachers.length} ta o'qituvchi</span>
            </>
          )}
        </div>
      </div>

      {/* Subject is assigned centrally by the platform superadmin, never
          self-picked — this is a read-only status, not a picker. */}
      {telegramUser && !telegramUser.teachingSubject && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 font-semibold">
          Sizga hali o'qitish faningiz tayinlanmagan — platforma administratoridan buni sozlashni so'rang. Shu vaqtgacha sizning maxsus savollaringiz va ommaviy sinov testlaringiz boshqa hamkasblar bilan ulashilmaydi.
        </div>
      )}

      {activeTab === 'teacher_groups' && <TeacherGroups />}
      {activeTab === 'teacher_homework' && <TeacherHomework />}
      {activeTab === 'teacher_performance' && <TeacherPerformance />}
      {activeTab === 'teacher_questions' && <TeacherQuestionBank />}
      {activeTab === 'business_settings' && <TeacherBusinessSettings />}
      {activeTab === 'profile' && <TeacherProfile />}
      {(activeTab === 'teacher_dashboard' || activeTab === 'dashboard' || activeTab === 'groups') && <TeacherDashboardOverview isCenterAdmin={isCenterAdmin} />}
    </div>
  );
};
