import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { AlertCircle, RefreshCw } from "lucide-react";
import PageMeta from "../../components/common/PageMeta";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import StatTile from "../../components/analytics/StatTile";
import ChartCard from "../../components/analytics/ChartCard";
import { LightweightHorizontalBars, LightweightLineChart } from "../../components/analytics/LightweightCharts";
import { useViz } from "../../components/charts/vizTheme";
import { api } from "../../lib/api";
import { useApp } from "../../context/useApp";

interface GroupSummary {
  id: string;
  name: string;
  subjectId: string;
  teacherName: string;
  students: Array<{ id: string; name: string; totalSolved: number; accuracy: number }>;
}

interface GroupAnalytics {
  topicBreakdown: Array<{ topicId: string; attempted: number; accuracy: number }>;
  weeklyTrend: Array<{ day: string; count: number; accuracy: number }>;
  groupAvgAccuracy: number | null;
  groupPassRate: number | null;
  totalSolved: number;
}

interface Row extends GroupSummary {
  analytics: GroupAnalytics | null;
}

/**
 * Comparison across groups. Every group keeps its colour slot for the whole
 * page — the trend chart and the ranking read as the same set of entities,
 * and hiding a group must not repaint the others.
 */
export default function GroupComparison() {
  const { series } = useViz();
  const { isDashboardPreview } = useApp();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [failedGroupIds, setFailedGroupIds] = useState<string[]>([]);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    // Role preview deliberately blocks authenticated server calls. Treat it
    // as the empty tenant it represents instead of showing a scary network
    // error that suggests the analytics feature itself is broken.
    if (isDashboardPreview) {
      setRows([]);
      setFailedGroupIds([]);
      setLoading(false);
      return;
    }
    try {
      const groups = (await api.get<{ items: GroupSummary[] }>("/api/b2b/groups")).items ?? [];
      const results = await Promise.allSettled(
        groups.map((group) => api.get<GroupAnalytics>(`/api/b2b/groups/${group.id}/analytics`))
      );
      setRows(groups.map((group, index) => ({
        ...group,
        analytics: results[index]?.status === "fulfilled" ? results[index].value : null,
      })));
      setFailedGroupIds(groups.filter((_, index) => results[index]?.status === "rejected").map((group) => group.id));
      setHidden((previous) => new Set([...previous].filter((id) => groups.some((group) => group.id === id))));
    } catch (err) {
      setError((err as Error)?.message ?? "Failed to load groups");
    } finally {
      setLoading(false);
    }
  }, [isDashboardPreview]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const visible = useMemo(() => rows.filter((r) => !hidden.has(r.id)), [rows, hidden]);

  // Colour is bound to the group's index in the full list, never to its
  // position after filtering.
  const colorFor = (id: string) => {
    const i = rows.findIndex((r) => r.id === id);
    return series[i % series.length];
  };

  const ranked = useMemo(
    () =>
      [...visible]
        .filter((r) => r.analytics?.groupAvgAccuracy != null)
        .sort((a, b) => (b.analytics!.groupAvgAccuracy ?? 0) - (a.analytics!.groupAvgAccuracy ?? 0)),
    [visible]
  );

  const totals = useMemo(() => {
    // A student can belong to multiple groups. The roster stats are already
    // platform-derived per student, so deduplicate before rolling up headline
    // totals instead of summing group totals and counting that activity twice.
    const students = new Map<string, GroupSummary["students"][number]>();
    for (const student of rows.flatMap((r) => r.students)) {
      if (!students.has(student.id)) students.set(student.id, student);
    }
    const unique = Array.from(students.values());
    const solved = unique.reduce((n, s) => n + s.totalSolved, 0);
    const weightedCorrect = unique.reduce((n, s) => n + (s.accuracy / 100) * s.totalSolved, 0);
    return {
      groups: rows.length,
      students: unique.length,
      solved,
      avgAccuracy: solved > 0 ? Math.round((weightedCorrect / solved) * 100) : null,
    };
  }, [rows]);

  // The trend chart compares groups on one shared 0–100 accuracy scale —
  // never a second y-axis for volume.
  const trendCategories = Array.from(new Set(
    visible.flatMap((row) => row.analytics?.weeklyTrend.map((day) => day.day) ?? [])
  )).sort();
  const trendSeries = visible
    .filter((r) => r.analytics)
    .map((r) => ({
      name: r.name,
      data: trendCategories.map((day) => r.analytics!.weeklyTrend.find((point) => point.day === day)?.accuracy ?? null),
      color: colorFor(r.id),
    }));

  if (loading && rows.length === 0) return (
    <div className="space-y-4" aria-busy="true" aria-label="Group comparison loading">
      <div className="h-20 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />)}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
    </div>
  );
  if (error && rows.length === 0)
    return (
      <div className="rounded-2xl border border-error-200 bg-error-50 p-6 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400" role="alert">
        <p className="font-semibold">Guruhlar taqqoslashini yuklab bo'lmadi</p>
        <p className="mt-1 text-sm">{error}</p>
        <button type="button" onClick={() => void loadGroups()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-error-600 px-4 py-2 text-theme-xs font-semibold text-white hover:bg-error-700">
          <RefreshCw className="h-4 w-4" /> Qayta urinish
        </button>
      </div>
    );
  if (rows.length === 0)
    return (
      <>
        <PageMeta title="Guruhlarni solishtirish" description="Guruhlar natijalarini solishtirish" />
        <PageBreadcrumb pageTitle="Guruhlarni solishtirish" />
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center dark:border-gray-800 dark:bg-white/[0.03]">
          <p className="font-semibold text-gray-800 dark:text-white/90">Hozircha guruh yo'q</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {isDashboardPreview
              ? "Bu xavfsiz andozada haqiqiy guruh ma'lumotlari ko'rsatilmaydi."
              : "Natijalarni solishtirish uchun avval guruh yarating va unga o'quvchilar qo'shing."}
          </p>
          {!isDashboardPreview && <Link to="/groups" className="mt-4 inline-flex rounded-xl bg-brand-500 px-4 py-2 text-theme-xs font-semibold text-white hover:bg-brand-600">Guruhlarni ochish</Link>}
        </div>
      </>
    );

  return (
    <>
      <PageMeta title="Guruhlarni solishtirish" description="Guruhlar natijalarini solishtirish" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PageBreadcrumb pageTitle="Group comparison" />
        <button type="button" onClick={() => void loadGroups()} disabled={loading} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-gray-300 px-4 py-2 text-theme-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh data
        </button>
      </div>

      {(failedGroupIds.length > 0 || error) && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-theme-xs text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400" role="status">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error ? "Refresh failed; the previous comparison remains visible." : `${failedGroupIds.length} group${failedGroupIds.length === 1 ? "" : "s"} could not be included. Missing values are shown as —.`}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Groups" value={totals.groups} />
        <StatTile label="Students" value={totals.students} />
        <StatTile
          label="Average accuracy"
          value={totals.avgAccuracy === null ? "—" : `${totals.avgAccuracy}%`}
          hint="Question-weighted across unique students"
        />
        <StatTile label="Questions solved" value={totals.solved.toLocaleString()} hint="Unique students; no multi-group duplicates" />
      </div>

      {/* Filters sit in one row above the charts and drive every chart on the page. */}
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white px-5 py-4 dark:border-gray-800 dark:bg-white/[0.03]">
        <span className="text-theme-sm mr-1 text-gray-500 dark:text-gray-400">Groups:</span>
        {rows.map((r) => {
          const on = !hidden.has(r.id);
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setHidden((prev) => {
                  const next = new Set(prev);
                  if (next.has(r.id)) next.delete(r.id);
                  else next.add(r.id);
                  return next;
                })
              }
              className={`text-theme-xs flex items-center gap-2 rounded-lg border px-3 py-1.5 font-medium transition ${
                on
                  ? "border-gray-300 text-gray-800 dark:border-gray-600 dark:text-white/90"
                  : "border-gray-200 text-gray-400 dark:border-gray-800 dark:text-gray-600"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: on ? colorFor(r.id) : "transparent", outline: `1px solid ${colorFor(r.id)}` }}
              />
              {r.name}
            </button>
          );
        })}
        {hidden.size > 0 && (
          <button type="button" onClick={() => setHidden(new Set())} className="ml-auto rounded-lg px-3 py-1.5 text-theme-xs font-semibold text-brand-500 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/10">
            Show all
          </button>
        )}
      </div>

      {visible.length === 0 && (
        <div className="mt-4 rounded-2xl border border-dashed border-gray-300 px-6 py-10 text-center dark:border-gray-700">
          <p className="text-sm font-semibold text-gray-800 dark:text-white/90">All groups are hidden</p>
          <button type="button" onClick={() => setHidden(new Set())} className="mt-3 rounded-xl bg-brand-500 px-4 py-2 text-theme-xs font-semibold text-white hover:bg-brand-600">Show all groups</button>
        </div>
      )}

      {visible.length > 0 && <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="Accuracy trend by group"
          subtitle="Last 7 days, one shared 0–100% scale"
          tableRows={trendCategories.map((day, i) => ({
            day,
            values: trendSeries.map((s) => `${s.name}: ${s.data[i]}%`).join(", "),
          }))}
          tableColumns={[
            { header: "Day", cell: (r) => r.day },
            { header: "Accuracy", cell: (r) => r.values },
          ]}
        >
          <LightweightLineChart
            labels={trendCategories}
            max={100}
            valueSuffix="%"
            height={320}
            series={trendSeries.map((item) => ({ name: item.name, color: item.color, values: item.data }))}
          />
        </ChartCard>

        <ChartCard
          title="Group ranking"
          subtitle="Average accuracy, strongest first"
          tableRows={ranked}
          tableColumns={[
            { header: "Group", cell: (r) => r.name },
            { header: "Teacher", cell: (r) => r.teacherName || "—" },
            { header: "Students", cell: (r) => r.students.length, align: "right" },
            {
              header: "Accuracy",
              cell: (r) => `${r.analytics?.groupAvgAccuracy ?? 0}%`,
              align: "right",
            },
            {
              header: "Pass rate",
              cell: (r) => (r.analytics?.groupPassRate == null ? "—" : `${r.analytics.groupPassRate}%`),
              align: "right",
            },
          ]}
        >
          <LightweightHorizontalBars rows={ranked.map((r) => ({
            label: r.name,
            value: r.analytics!.groupAvgAccuracy ?? 0,
            color: colorFor(r.id),
            displayValue: `${r.analytics!.groupAvgAccuracy ?? 0}%`,
            detail: `${r.analytics!.groupAvgAccuracy ?? 0}% avg · ${r.students.length} students`,
          }))} />
        </ChartCard>
      </div>}

      {visible.length > 0 && <div className="mt-4 rounded-2xl border border-gray-200 bg-white px-5 pb-5 pt-5 dark:border-gray-800 dark:bg-white/[0.03] sm:px-6">
        <h3 className="mb-4 text-lg font-semibold text-gray-800 dark:text-white/90">
          Group detail
        </h3>
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                {["Group", "Teacher", "Students", "Solved", "Accuracy", "Pass rate", ""].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="text-theme-xs px-3 py-2.5 font-medium text-gray-500 dark:text-gray-400"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800/60">
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-2 font-medium text-gray-800 dark:text-white/90">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: colorFor(r.id) }}
                      />
                      {r.name}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-gray-600 dark:text-gray-400">{r.teacherName || "—"}</td>
                  <td className="px-3 py-3 tabular-nums text-gray-600 dark:text-gray-400">
                    {r.students.length}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-gray-600 dark:text-gray-400">
                    {r.analytics?.totalSolved.toLocaleString() ?? "—"}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-gray-800 dark:text-white/90">
                    {r.analytics?.groupAvgAccuracy == null ? "—" : `${r.analytics.groupAvgAccuracy}%`}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-gray-600 dark:text-gray-400">
                    {r.analytics?.groupPassRate == null ? "—" : `${r.analytics.groupPassRate}%`}
                  </td>
                  <td className="px-3 py-3">
                    <Link
                      to={`/groups/${r.id}`}
                      className="text-theme-xs font-medium text-brand-500 hover:underline dark:text-brand-400"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>}
    </>
  );
}
