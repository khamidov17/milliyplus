import React, { useEffect, useState } from 'react';
import { NotebookPen, Lock, Clock, CheckCircle2, Play, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/useApp';
import { api } from '../lib/api';
import { HomeworkAssignment, StudentGroup } from '../types';

/**
 * "Uy vazifa" — homework assigned to any group this student belongs to.
 *
 * This is the old Classroom ("Sinf") screen, renamed to what it actually
 * showed. Gated on real group membership, not profile.center_id: homework
 * only ever reaches a student through a group, so someone with a center but
 * no group has nothing here by definition and should see the locked state.
 *
 * Real data from GET /api/homework — RLS-scoped, visibility-window filtered
 * server-side. "Start" launches the same practice/mock flow homework
 * creation wired up (AppContext's startHomeworkPractice/startHomeworkMock).
 */
export const StudentHomework: React.FC = () => {
  const { homework, startHomeworkPractice, startHomeworkMock, getSubjectInfo, allMockExams, isDashboardPreview } = useApp();
  const [hasGroup, setHasGroup] = useState<boolean | null>(null);
  const [visibleHomework, setVisibleHomework] = useState<HomeworkAssignment[]>(homework);
  const [isLoadingHomework, setIsLoadingHomework] = useState(true);
  const [homeworkError, setHomeworkError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [startingHomeworkId, setStartingHomeworkId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const handleStart = async (hw: HomeworkAssignment) => {
    setStartError(null);
    setStartingHomeworkId(hw.id);
    try {
      if (hw.kind === 'mock_exam') {
        if (!allMockExams.some((mock) => mock.id === hw.mockExamId)) {
          throw new Error("Bu uy vazifasiga biriktirilgan mock test topilmadi. O'qituvchingizga murojaat qiling.");
        }
        startHomeworkMock(hw);
      }
      else await startHomeworkPractice(hw);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Uy vazifasini boshlab bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setStartingHomeworkId(null);
    }
  };

  useEffect(() => {
    if (isDashboardPreview) {
      setHasGroup(false);
      setVisibleHomework([]);
      setHomeworkError(null);
      setIsLoadingHomework(false);
      return;
    }
    let cancelled = false;
    setIsLoadingHomework(true);
    setHomeworkError(null);
    Promise.all([
      api.get<{ items: StudentGroup[] }>('/api/my-groups'),
      api.get<{ items: HomeworkAssignment[] }>('/api/homework'),
    ])
      .then(([groupsResponse, homeworkResponse]) => {
        if (cancelled) return;
        setHasGroup(groupsResponse.items.length > 0);
        setVisibleHomework(homeworkResponse.items);
      })
      .catch((err) => {
        console.error('Failed to load student homework', err);
        if (!cancelled) setHomeworkError("Uy vazifalarini yuklab bo'lmadi.");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHomework(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDashboardPreview, reloadKey]);

  if (!isLoadingHomework && !homeworkError && hasGroup === false) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 space-y-3">
        <div className="w-14 h-14 rounded-[18px] neu-inset dark:bg-gray-800 dark:border dark:border-gray-800 flex items-center justify-center mx-auto text-gray-500 dark:text-gray-500">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-gray-800 dark:text-white/90">Siz hali guruhga qo'shilmagansiz</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Uy vazifalari o'quv markazi guruhi orqali beriladi. O'qituvchingiz sizni guruhga qo'shgach, topshiriqlar shu
          yerda paydo bo'ladi.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      <div>
        <h2 className="text-xl font-black text-gray-800 dark:text-white/90 flex items-center gap-2">
          <NotebookPen className="w-5 h-5 text-brand-500 dark:text-brand-400" /> Uy vazifa
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">O'qituvchingiz bergan topshiriqlar</p>
      </div>

      {startError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {startError}
        </div>
      )}

      {isLoadingHomework ? (
        <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-brand-500" /></div>
      ) : homeworkError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center text-rose-800">
          <AlertTriangle className="mx-auto mb-2 h-7 w-7" />
          <p className="text-sm font-semibold">{homeworkError}</p>
          <button onClick={() => setReloadKey((value) => value + 1)} className="mx-auto mt-4 flex items-center gap-1.5 rounded-xl bg-brand-500 neu-primary-shadow px-4 py-2 text-xs font-bold text-white">
            <RefreshCw className="h-3.5 w-3.5" /> Qayta urinish
          </button>
        </div>
      ) : visibleHomework.length === 0 ? (
        <div className="neu-inset dark:bg-gray-900 rounded-[28px] p-10 dark:border dark:border-gray-800 text-center">
          <p className="text-sm font-semibold text-gray-800 dark:text-white/90">Hozircha uy vazifasi yo'q</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            O'qituvchingiz hali hech narsa topshirmagan — birozdan so'ng qayta tekshiring.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleHomework.map((hw) => {
            const subject = getSubjectInfo(hw.subjectId);
            return (
              <div
                key={hw.id}
                className="neu-raised-sm dark:bg-gray-900 rounded-[20px] p-4 sm:p-5 dark:border dark:border-gray-800 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span
                      className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-white shrink-0"
                      style={{ backgroundColor: subject?.color ?? '#2563EB' }}
                    >
                      {subject?.uzName ?? hw.subjectId}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full neu-inset-sm dark:bg-gray-800 text-gray-500 dark:text-gray-400 dark:border dark:border-gray-800 shrink-0">
                      {hw.kind === 'mock_exam' ? "To'liq sinov" : "Mavzu bo'yicha mashq"}
                    </span>
                    {hw.completedByMe && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1 shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Bajarildi
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-gray-800 dark:text-white/90 truncate">{hw.title}</h4>
                  {hw.description && <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1">{hw.description}</p>}
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {hw.visibleUntil ? `Muddat: ${new Date(hw.visibleUntil).toLocaleString()}` : 'Muddat belgilanmagan'}
                  </p>
                </div>
                <button
                  onClick={() => void handleStart(hw)}
                  disabled={startingHomeworkId !== null}
                  aria-label={`${hw.completedByMe ? 'Qayta topshirish' : 'Boshlash'}: ${hw.title}`}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center gap-1.5 neu-primary-shadow transition-colors disabled:cursor-wait disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> {startingHomeworkId === hw.id ? 'Ochilmoqda...' : hw.completedByMe ? 'Qayta topshirish' : 'Boshlash'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
