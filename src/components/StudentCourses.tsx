import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronRight, Loader2, Lock, RefreshCw, School, User, Users } from 'lucide-react';
import { useApp } from '../context/useApp';
import { StudentGroupDetail } from './StudentGroupDetail';
import { api } from '../lib/api';
import type { StudentGroup } from '../types';

/**
 * "Kurslaringiz" — the groups this student actually belongs to.
 *
 * Replaces the old "Sinf" + "Darslar" pair, which duplicated each other and
 * this: "Sinf" rendered a homework list (now its own "Uy vazifa" tab) and
 * "Darslar" was a permanent empty placeholder. Gated on real group
 * membership rather than profile.center_id — an invited-but-unassigned
 * student has a center but no group, and should see the locked state, not
 * an empty page.
 */
export const StudentCourses: React.FC = () => {
  const { myGroups, getSubjectInfo, isDashboardPreview } = useApp();
  // Group detail is a sub-view of this tab rather than its own nav entry —
  // there is nothing to reach it from except a group card.
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [groups, setGroups] = useState<StudentGroup[]>(myGroups);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (isDashboardPreview) {
      setGroups([]);
      setError(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    api
      .get<{ items: StudentGroup[] }>('/api/my-groups')
      .then((response) => {
        if (!cancelled) setGroups(response.items);
      })
      .catch((requestError) => {
        console.error('Failed to load student courses', requestError);
        if (!cancelled) setError("Kurslarni yuklab bo'lmadi.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDashboardPreview, reloadKey]);

  if (openGroupId) {
    return <StudentGroupDetail groupId={openGroupId} onBack={() => setOpenGroupId(null)} />;
  }

  if (isLoading) {
    return <div className="flex min-h-[360px] items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-brand-500" aria-label="Kurslar yuklanmoqda" /></div>;
  }

  if (error) {
    return (
      <div role="alert" className="mx-auto max-w-lg rounded-[20px] border border-error-200 bg-error-50 p-8 text-center text-error-800 dark:border-error-900/40 dark:bg-error-950/20 dark:text-error-300">
        <AlertTriangle className="mx-auto mb-3 h-7 w-7" aria-hidden="true" />
        <p className="text-sm font-semibold">{error}</p>
        <button onClick={() => setReloadKey((value) => value + 1)} className="mx-auto mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-500 neu-primary-shadow px-5 text-sm font-semibold text-white hover:bg-brand-600">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Qayta urinish
        </button>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 space-y-3">
        <div className="w-14 h-14 rounded-[18px] neu-inset dark:bg-gray-800 flex items-center justify-center mx-auto text-gray-500 dark:text-gray-500">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-brand-900 dark:text-white">Siz hali guruhga qo'shilmagansiz</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Bu bo'limdan foydalanish uchun o'quv markazi guruhiga qo'shilishingiz kerak. O'qituvchingiz sizni qo'shgach,
          guruhingiz shu yerda ko'rinadi.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      <div>
        <h1 className="text-[26px] sm:text-[30px] font-semibold text-brand-900 dark:text-white flex items-center gap-3">
          <School className="w-6 h-6 text-brand-500 dark:text-brand-400" aria-hidden="true" /> Kurslaringiz
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Siz a'zo bo'lgan guruhlar</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-[18px]">
        {groups.map((group) => {
          const subject = getSubjectInfo(group.subjectId);
          return (
            <button
              type="button"
              key={group.id}
              onClick={() => setOpenGroupId(group.id)}
              className="group neu-raised flex flex-col overflow-hidden rounded-[28px] text-left transition-shadow hover:outline-2 hover:outline-brand-200 hover:outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-brand-500 focus-visible:outline-offset-[-2px] dark:bg-white/[0.03] dark:border dark:border-gray-800"
            >
              <div
                className="h-24 bg-cover bg-center"
                style={{
                  backgroundImage: group.coverImageUrl ? `url(${group.coverImageUrl})` : undefined,
                  backgroundColor: subject?.color ?? '#2563EB',
                }}
              />
              <div className="flex flex-1 flex-col gap-2.5 p-[22px]">
                <span
                  className="self-start text-xs font-semibold px-2.5 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: subject?.color ?? '#2563EB' }}
                >
                  {subject?.name ?? group.subjectId}
                </span>
                <h3 className="font-display text-[19px] font-semibold leading-tight text-brand-900 dark:text-white">{group.name}</h3>
                <div className="space-y-1 text-sm text-gray-500 dark:text-gray-400">
                  {group.teacherName && (
                    <p className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> O'qituvchi: {group.teacherName}
                    </p>
                  )}
                  <p className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {group.studentCount} o'quvchi
                  </p>
                  {group.centerName && <p className="text-gray-500 dark:text-gray-500">{group.centerName}</p>}
                </div>
                <span className="mt-auto inline-flex h-11 w-full items-center justify-center gap-1 rounded-xl bg-brand-900 text-[15px] font-semibold text-white transition-colors group-hover:bg-brand-800 dark:bg-brand-500 dark:group-hover:bg-brand-600">
                  Guruhni ochish <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
