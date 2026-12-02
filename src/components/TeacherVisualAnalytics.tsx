import React, { useState } from 'react';
import { BarChart3, TrendingUp, Target } from 'lucide-react';
import { B2BGroup } from '../types';

export interface WeeklyTrendPoint {
  day: string;
  count: number;
  accuracy: number;
}

export interface TopicBreakdownPoint {
  topicId: string;
  accuracy: number;
  attempted: number;
}

interface TeacherVisualAnalyticsProps {
  groups: B2BGroup[];
  // Real analytics for the currently-selected group. Undefined while loading;
  // an empty/zeroed payload renders honest empty states rather than mock data.
  weeklyTrend?: WeeklyTrendPoint[];
  topicBreakdown?: TopicBreakdownPoint[];
  resolveTopicName?: (topicId: string) => string;
  loading?: boolean;
}

function topicStatusLabel(accuracy: number): string {
  if (accuracy >= 80) return 'Yaxshi';
  if (accuracy >= 70) return 'O‘rtacha';
  return 'Takrorlash kerak';
}

export const TeacherVisualAnalytics: React.FC<TeacherVisualAnalyticsProps> = ({
  groups,
  weeklyTrend,
  topicBreakdown,
  resolveTopicName,
  loading = false
}) => {
  const [activeMetric, setActiveMetric] = useState<'accuracy' | 'solved' | 'pass_rate'>('accuracy');

  // Cross-group comparison bar chart — real per-group data from
  // loadStudentStats. Groups with no active students report null so the bar
  // reads "No data" instead of a fabricated baseline.
  const chartData = groups.map((g) => {
    const students = g.students || [];
    const active = students.filter((s) => s.totalSolved > 0);
    const totalSolved = students.reduce((acc, s) => acc + s.totalSolved, 0);
    const estimatedCorrect = active.reduce((acc, s) => acc + (s.accuracy / 100) * s.totalSolved, 0);
    const avgAcc = totalSolved > 0
      ? Math.round((estimatedCorrect / totalSolved) * 100)
      : null;
    const passRate = active.length
      ? Math.round((active.filter((s) => s.accuracy >= 75).length / active.length) * 100)
      : null;

    return {
      id: g.id,
      name: g.name,
      subjectId: g.subjectId,
      studentCount: students.length,
      avgAccuracy: avgAcc,
      totalSolved,
      passRate
    };
  });
  const maxSolved = Math.max(1, ...chartData.map((item) => item.totalSolved));

  const trend = weeklyTrend ?? [];
  const maxCount = Math.max(1, ...trend.map((d) => d.count));

  const breakdown = (topicBreakdown ?? []).map((tb) => ({
    topicId: tb.topicId,
    topic: resolveTopicName ? resolveTopicName(tb.topicId) : tb.topicId,
    accuracy: tb.accuracy,
    attempted: tb.attempted,
    status: topicStatusLabel(tb.accuracy)
  }));

  return (
    <div className="space-y-6 animate-fade-in">
      {/* GRAPH CARD 1: GROUP PERFORMANCE COMPARATIVE BAR CHART */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-400">
              <BarChart3 className="w-4 h-4" /> O‘quvchilar vizual tahlili
            </div>
            <h3 className="font-serif font-black text-xl text-gray-800 dark:text-white/90 mt-0.5">
              Guruh natijadorligi ko‘rsatkichlari
            </h3>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-1.5 bg-gray-50 dark:bg-gray-800 p-1 rounded-xl border border-gray-300 dark:border-gray-700" role="tablist" aria-label="Guruhlarni solishtirish mezoni">
            <button
              type="button"
              role="tab"
              aria-selected={activeMetric === 'accuracy'}
              onClick={() => setActiveMetric('accuracy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeMetric === 'accuracy'
                  ? 'bg-brand-700 dark:bg-brand-700 text-white shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
              }`}
            >
              Aniqlik %
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMetric === 'solved'}
              onClick={() => setActiveMetric('solved')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeMetric === 'solved'
                  ? 'bg-brand-700 dark:bg-brand-700 text-white shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
              }`}
            >
              Yechilgan savollar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMetric === 'pass_rate'}
              onClick={() => setActiveMetric('pass_rate')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeMetric === 'pass_rate'
                  ? 'bg-brand-700 dark:bg-brand-700 text-white shadow-xs'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
              }`}
            >
              O‘tish darajasi %
            </button>
          </div>
        </div>

        {/* Custom Interactive Bar Graph */}
        <div className="space-y-4">
          {chartData.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-300 px-5 py-10 text-center dark:border-gray-700">
              <p className="text-sm font-semibold text-gray-800 dark:text-white/90">Hali guruhlar yo'q</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Guruh yaratilgach taqqoslash shu yerda ko'rinadi.</p>
            </div>
          ) : chartData.map((item) => {
            const noData =
              (activeMetric === 'accuracy' && item.avgAccuracy === null) ||
              (activeMetric === 'pass_rate' && item.passRate === null);

            const val =
              activeMetric === 'accuracy'
                ? item.avgAccuracy ?? 0
                : activeMetric === 'solved'
                ? Math.round((item.totalSolved / maxSolved) * 100)
                : item.passRate ?? 0;

            const displayLabel = noData
              ? 'Hozircha ma’lumot yo‘q'
              : activeMetric === 'accuracy'
                ? `${item.avgAccuracy}%`
                : activeMetric === 'solved'
                ? `${item.totalSolved} ta savol`
                : `${item.passRate}%`;

            return (
              <div key={item.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-extrabold text-gray-800 dark:text-white/90">
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-brand-700 dark:bg-brand-700" />
                    {item.name}
                    <span className="text-[10px] text-gray-500 dark:text-gray-400 font-normal">({item.studentCount} o‘quvchi)</span>
                  </span>
                  <span className={`font-mono font-black ${noData ? 'text-gray-400 dark:text-gray-500' : 'text-brand-700 dark:text-brand-400'}`}>
                    {displayLabel}
                  </span>
                </div>

                {/* The value is stated once, in the header row above. It used
                    to ALSO be rendered inside this 16px-tall bar, where the
                    long "Hozircha ma'lumot yo'q" string overflowed and clipped
                    across the track. A group with no data now also renders an
                    empty bar rather than the old Math.max(10, val) floor,
                    which drew a 10% blue fill and read as a real score. */}
                <div className="w-full bg-gray-50 dark:bg-gray-800 h-4 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden" role="meter" aria-label={`${item.name}: ${displayLabel}`} aria-valuemin={0} aria-valuemax={activeMetric === 'solved' ? maxSolved : 100} aria-valuenow={noData ? undefined : activeMetric === 'solved' ? item.totalSolved : val}>
                  {!noData && (
                    <div
                      className="bg-gradient-to-r from-brand-700 dark:from-brand-700 to-[#4281B5] h-full rounded-xl transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(2, val))}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* GRAPH CARD 2: WEEKLY QUESTION SOLVING ACTIVITY TREND */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Activity Bar Trend */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
            <div>
              <h4 className="font-serif font-bold text-base text-gray-800 dark:text-white/90 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-brand-700 dark:text-brand-400" /> Haftalik savol yechish hajmi
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400">Yakunlangan mashq va mock savollari · UTC kuni bo'yicha</p>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 italic py-8 text-center">Faollik yuklanmoqda…</p>
          ) : trend.every((wt) => wt.count === 0) ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-8 text-center">
              So‘nggi 7 kun ichida bu guruhda savollar yechilmagan.
            </p>
          ) : (
          <div className="h-44 flex items-end justify-between gap-2 pt-4 px-2">
            {trend.map((wt, i) => {
              const heightPercent = Math.round((wt.count / maxCount) * 100);
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                  <span className="text-[10px] font-mono font-bold text-gray-800 dark:text-white/90">
                    {wt.count}
                  </span>
                  <div className="w-full bg-gray-50 dark:bg-gray-800 h-32 rounded-xl flex items-end overflow-hidden p-0.5 border border-gray-200 dark:border-gray-800">
                    <div
                      className="w-full bg-brand-700 dark:bg-brand-700 hover:bg-brand-500 rounded-lg transition-all duration-300"
                      style={{ height: `${heightPercent}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold text-gray-500 dark:text-gray-400">{wt.day}</span>
                </div>
              );
            })}
          </div>
          )}
        </div>

        {/* Topic Weakness & Mastery Heatmap */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
            <div>
              <h4 className="font-serif font-bold text-base text-gray-800 dark:text-white/90 flex items-center gap-2">
                <Target className="w-4 h-4 text-brand-500 dark:text-brand-400" /> Mavzular bo‘yicha aniqlik tahlili
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400">Savollar soni bo'yicha vaznlangan natija; 70% dan pasti takrorlashga tavsiya qilinadi</p>
            </div>
          </div>

          <div className="space-y-3">
            {loading ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 italic py-8 text-center">Mavzular yuklanmoqda…</p>
            ) : breakdown.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 py-8 text-center">
                Hozircha mavzu ma'lumoti yo‘q — bu guruh o‘quvchilari savol yecha boshlagach aniqlik ko‘rinadi.
              </p>
            ) : (
              breakdown.map((tb) => (
              <div key={tb.topicId} className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-gray-800 dark:text-white/90 truncate max-w-[200px]">{tb.topic}</span>
                  <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-black ${
                    tb.accuracy >= 80
                      ? 'bg-emerald-100 text-emerald-800'
                      : tb.accuracy >= 70
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {tb.accuracy}% • {tb.status}
                  </span>
                </div>

                <p className="text-[10px] text-gray-500 dark:text-gray-400">{tb.attempted.toLocaleString()} ta savol natijasi</p>

                <div className="w-full bg-gray-100 dark:bg-gray-800 h-2 rounded-full overflow-hidden" role="meter" aria-label={`${tb.topic} aniqligi`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={tb.accuracy}>
                  <div
                    className={`h-full rounded-full ${
                      tb.accuracy >= 80 ? 'bg-emerald-600' : tb.accuracy >= 70 ? 'bg-brand-700 dark:bg-brand-700' : 'bg-brand-500 dark:bg-brand-500'
                    }`}
                    style={{ width: `${tb.accuracy}%` }}
                  />
                </div>
              </div>
            ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
