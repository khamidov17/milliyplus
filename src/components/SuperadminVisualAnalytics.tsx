import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Clock, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { B2BCenter, SubjectId } from '../types';
import { api } from '../lib/api';
import { useApp } from '../context/useApp';

interface SuperadminVisualAnalyticsProps {
  centers: B2BCenter[];
}

interface AnalyticsSnapshot {
  totalStudents: number;
  activeToday: number;
  activeThisWeek: number;
  newRegistrations7d: number;
  totalQuestionsSolved: number;
  totalMocksCompleted: number;
  totalTimeSpentSeconds: number;
  hourlyActivity: { hour: number; count: number }[];
  dailyActiveTrend: { day: string; activeUsers: number }[];
  subjectAccuracy: { subjectId: string; avgAccuracy: number; attempts: number }[];
  centerActivity: { centerId: string; studentCount: number; avgAccuracy: number | null }[];
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return hours > 0 ? `${hours} soat ${minutes} daqiqa` : `${minutes} daqiqa`;
}

function formatDayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('uz-UZ', { weekday: 'short', timeZone: 'UTC' });
}

/**
 * 100% real, platform-wide aggregate analytics — every number here comes
 * from GET /api/superadmin/analytics (superadmin_analytics_snapshot() in
 * Postgres), which only ever returns COUNT/SUM/AVG values, never a student
 * name, id, or individual record. No third party, and not even the
 * superadmin viewing this, can see any single student's activity from this
 * screen — that's the whole point of aggregating inside the database query
 * itself instead of fetching rows and summarizing client-side.
 */
export const SuperadminVisualAnalytics: React.FC<SuperadminVisualAnalyticsProps> = ({ centers }) => {
  const { getSubjectInfo } = useApp();
  const [activeTab, setActiveTab] = useState<'general' | 'growth' | 'centers' | 'subjects'>('general');
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSnapshot(await api.get<AnalyticsSnapshot>('/api/superadmin/analytics'));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Statistikani yuklab bo'lmadi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const maxHourly = Math.max(1, ...(snapshot?.hourlyActivity.map((h) => h.count) ?? [0]));
  const hourlyByHour = new Map<number, number>((snapshot?.hourlyActivity ?? []).map((h) => [h.hour, h.count]));
  const maxDaily = Math.max(1, ...(snapshot?.dailyActiveTrend.map((d) => d.activeUsers) ?? [0]));

  const centerRows = useMemo(() => centers.map((c) => {
    const activity = snapshot?.centerActivity.find((a) => a.centerId === c.id);
    return { ...c, studentCount: activity?.studentCount ?? c.studentCount, avgAccuracy: activity?.avgAccuracy ?? null };
  }).sort((a, b) => b.studentCount - a.studentCount), [centers, snapshot]);
  const maxCenterStudents = Math.max(1, ...centerRows.map((center) => center.studentCount));
  const hasHourlyActivity = (snapshot?.hourlyActivity ?? []).some((hour) => hour.count > 0);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-900">
              <Activity className="w-4 h-4 text-purple-800" /> Platforma statistikasi (real vaqtda)
            </div>
            <h3 className="font-serif font-black text-xl text-gray-800 dark:text-white/90 mt-0.5">
              Faqat umumiy ko'rsatkichlar — hech qanday o'quvchi shaxsiy ma'lumoti yo'q
            </h3>
          </div>

          <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-gray-800 p-1 rounded-xl border border-gray-300 dark:border-gray-700 flex-wrap" role="tablist" aria-label="Platforma statistikasi bo'limlari">
            {([
              ['general', 'Umumiy'],
              ['growth', "Faollik tendensiyasi"],
              ['centers', 'B2B Markazlar'],
              ['subjects', 'Fan bo\'yicha aniqlik'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === id ? 'bg-purple-900 text-white shadow-xs' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex flex-wrap items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{snapshot ? "Yangilash bajarilmadi. Avvalgi ma'lumot ko'rsatilmoqda." : error}</span>
            <button type="button" onClick={() => void loadSnapshot()} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-white hover:bg-rose-800">
              <RefreshCw className="h-3.5 w-3.5" /> Qayta urinish
            </button>
          </div>
        )}

        {!snapshot && loading && (
          <div className="py-16 flex items-center justify-center text-gray-500 dark:text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Yuklanmoqda...
          </div>
        )}

        {snapshot && activeTab === 'general' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800">
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold">Ro'yxatdan o'tgan o'quvchilar</p>
                <p className="text-2xl font-black text-gray-800 dark:text-white/90">{snapshot.totalStudents.toLocaleString()}</p>
                <p className="text-[10px] text-emerald-700 font-bold mt-0.5">+{snapshot.newRegistrations7d} so'nggi 7 kunda</p>
              </div>
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800">
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold">Hozir faol (bugun)</p>
                <p className="text-2xl font-black text-gray-800 dark:text-white/90">{snapshot.activeToday.toLocaleString()}</p>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 font-bold mt-0.5">{snapshot.activeThisWeek} ta bu hafta faol</p>
              </div>
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800">
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold">Yechilgan savollar</p>
                <p className="text-2xl font-black text-gray-800 dark:text-white/90">{snapshot.totalQuestionsSolved.toLocaleString()}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800">
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold">Topshirilgan mock testlar</p>
                <p className="text-2xl font-black text-gray-800 dark:text-white/90">{snapshot.totalMocksCompleted.toLocaleString()}</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 flex items-center gap-3">
              <Clock className="w-5 h-5 text-purple-900 shrink-0" />
              <div>
                <p className="text-xs font-bold text-gray-800 dark:text-white/90">Yakunlangan o‘qish vaqti: {formatDuration(snapshot.totalTimeSpentSeconds)}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">Faqat o‘quvchilarning yakunlangan mashq va mock vaqti; fon/bo‘sh vaqt cheklangan</p>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Mashq javoblari (UTC soati bo‘yicha) — mock yakunlari bu grafikda hisoblanmaydi
              </h4>
              {!hasHourlyActivity ? (
                <div className="rounded-2xl border border-dashed border-gray-300 py-10 text-center text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                  Hozircha soatlik mashq faolligi yo'q.
                </div>
              ) : <div className="h-40 flex items-end gap-1">
                {Array.from({ length: 24 }, (_, hour) => {
                  const count = hourlyByHour.get(hour) ?? 0;
                  const heightPercent = Math.round((count / maxHourly) * 100);
                  return (
                    <div key={hour} className="flex-1 flex flex-col items-center justify-end h-full gap-1 group">
                      <div className="text-[9px] font-mono text-purple-900 opacity-0 group-hover:opacity-100">{count}</div>
                      <div className="w-full bg-gray-50 dark:bg-gray-800 rounded-t-md overflow-hidden flex items-end" style={{ height: '100%' }}>
                        <div
                          className="w-full bg-gradient-to-t from-purple-900 to-brand-500 dark:to-brand-500 rounded-t-md transition-all"
                          style={{ height: `${Math.max(heightPercent, count > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                      <span className="text-[8px] text-gray-400 dark:text-gray-500 font-bold">{hour}</span>
                    </div>
                  );
                })}
              </div>}
            </div>
          </div>
        )}

        {snapshot && activeTab === 'growth' && (
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">So'nggi 7 kundagi faol o'quvchilar (real)</h4>
            {snapshot.dailyActiveTrend.length === 0 ? (
              <p className="text-xs text-gray-400 dark:text-gray-500 py-8 text-center">Hozircha faollik ma'lumoti yo'q.</p>
            ) : (
              <div className="h-52 flex items-end justify-between gap-3 pt-4 px-2">
                {snapshot.dailyActiveTrend.map((d) => {
                  const heightPercent = Math.round((d.activeUsers / maxDaily) * 100);
                  return (
                    <div key={d.day} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                      <div className="text-[10px] font-mono font-bold text-purple-900 opacity-0 group-hover:opacity-100 transition-opacity text-center">
                        {d.activeUsers} o'quvchi
                      </div>
                      <div className="w-full bg-gray-50 dark:bg-gray-800 h-40 rounded-xl flex items-end overflow-hidden p-0.5 border border-gray-200 dark:border-gray-800">
                        <div
                          className="w-full bg-gradient-to-t from-purple-900 via-indigo-800 to-brand-500 dark:to-brand-500 hover:brightness-110 rounded-lg transition-all duration-300"
                          style={{ height: `${Math.max(heightPercent, d.activeUsers > 0 ? 4 : 0)}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{formatDayLabel(d.day)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {snapshot && activeTab === 'centers' && (
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Filiallar bo'yicha o'quvchilar soni va o'rtacha aniqlik</h4>
            {centerRows.length === 0 ? (
              <p className="text-xs text-gray-400 dark:text-gray-500 py-8 text-center">Hozircha B2B markazlar yo'q.</p>
            ) : (
              <div className="space-y-3">
                {centerRows.map((cp) => (
                  <div key={cp.id} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-gray-800 dark:text-white/90">
                      <div>
                        <span className="font-extrabold text-purple-900">{cp.name}</span>
                        <span className="text-gray-500 dark:text-gray-400 ml-2">• {cp.city}</span>
                      </div>
                      <span className="font-mono text-brand-500 dark:text-brand-400 font-black">{cp.studentCount} o'quvchi</span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-gray-800 h-3 rounded-full overflow-hidden flex">
                      <div
                        className="bg-purple-900 h-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(cp.studentCount > 0 ? 8 : 0, (cp.studentCount / maxCenterStudents) * 100))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 pt-1">
                      <span>{cp.teacherCount} vakolatli o'qituvchi</span>
                      <span className="font-bold text-emerald-800">
                        Savol bo‘yicha vaznlangan aniqlik: {cp.avgAccuracy === null ? '—' : `${cp.avgAccuracy}%`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {snapshot && activeTab === 'subjects' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {snapshot.subjectAccuracy.length === 0 ? (
              <p className="col-span-full text-xs text-gray-400 dark:text-gray-500 py-8 text-center">Hozircha yetarli mashq ma'lumoti yo'q.</p>
            ) : (
              snapshot.subjectAccuracy.map((spr) => (
                <div key={spr.subjectId} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className="text-gray-800 dark:text-white/90">{getSubjectInfo(spr.subjectId as SubjectId).uzName}</span>
                    <span className="font-mono font-black text-brand-500 dark:text-brand-400">{spr.avgAccuracy}% o'rtacha aniqlik</span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 h-3 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-brand-500 dark:bg-brand-500 transition-all duration-500" style={{ width: `${spr.avgAccuracy}%` }} />
                  </div>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold">{spr.attempts} ta savol natijasi</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
