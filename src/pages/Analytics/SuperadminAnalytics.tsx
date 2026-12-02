import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import PageMeta from "../../components/common/PageMeta";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import StatTile from "../../components/analytics/StatTile";
import ChartCard from "../../components/analytics/ChartCard";
import { LightweightColumns, LightweightHorizontalBars, LightweightLineChart } from "../../components/analytics/LightweightCharts";
import { useViz } from "../../components/charts/vizTheme";
import { api } from "../../lib/api";

interface Snapshot {
  totalStudents: number;
  activeToday: number;
  activeThisWeek: number;
  newRegistrations7d: number;
  totalQuestionsSolved: number;
  totalMocksCompleted: number;
  totalTimeSpentSeconds: number;
  centerActivity: Array<{ centerId: string; studentCount: number; avgAccuracy: number | null }>;
  hourlyActivity: Array<{ hour: number; count: number }>;
  subjectAccuracy: Array<{ subjectId: string; attempts: number; avgAccuracy: number }>;
  dailyActiveTrend: Array<{ day: string; activeUsers: number }>;
  metricDefinitions: {
    timezone: string;
    activeWindowDays: number;
    accuracy: string;
    studyTime: string;
    hourlyActivity: string;
  };
}

interface Center {
  id: string;
  name: string;
}

const SUBJECT_LABEL: Record<string, string> = {
  mathematics: "Mathematics",
  english: "English",
  physics: "Physics",
  chemistry: "Chemistry",
  biology: "Biology",
  uzbek: "Uzbek",
  history: "History",
  geography: "Geography",
  computer_science: "Computer science",
  russian: "Russian",
  uzbekistan_history: "History of Uzbekistan",
};

function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function SuperadminAnalytics() {
  const { series, sequential } = useViz();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [centers, setCenters] = useState<Center[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, c] = await Promise.all([
        api.get<Snapshot>("/api/superadmin/analytics"),
        // Names only — the snapshot RPC returns centerId, not a label.
        api.get<{ items: Center[] }>("/api/b2b/centers")
          .then((r) => r.items ?? [])
          .catch(() => [] as Center[]),
      ]);
      setSnap(s);
      setCenters(c);
    } catch (err) {
      setError((err as Error)?.message ?? "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const centerName = useMemo(() => {
    const byId = new Map(centers.map((c) => [c.id, c.name]));
    return (id: string) => byId.get(id) ?? `${id.slice(0, 8)}…`;
  }, [centers]);

  const centerRows = useMemo(
    () => {
      const activityByCenter = new Map((snap?.centerActivity ?? []).map((row) => [row.centerId, row]));
      const knownRows = centers.map((center) => ({
        centerId: center.id,
        name: center.name,
        studentCount: activityByCenter.get(center.id)?.studentCount ?? 0,
        avgAccuracy: activityByCenter.get(center.id)?.avgAccuracy ?? null,
      }));
      const unknownRows = (snap?.centerActivity ?? [])
        .filter((row) => !centers.some((center) => center.id === row.centerId))
        .map((row) => ({ ...row, name: centerName(row.centerId) }));
      return [...knownRows, ...unknownRows]
        .sort((a, b) => (b.avgAccuracy ?? -1) - (a.avgAccuracy ?? -1));
    },
    [snap, centerName, centers]
  );

  const subjectRows = useMemo(
    () =>
      (snap?.subjectAccuracy ?? [])
        .map((s) => ({ ...s, label: SUBJECT_LABEL[s.subjectId] ?? s.subjectId }))
        .sort((a, b) => b.attempts - a.attempts),
    [snap]
  );

  // A full 0–23 axis: a missing hour means zero activity, and leaving gaps
  // out would misrepresent the shape of the day.
  const hourly = useMemo(() => {
    const byHour = new Map((snap?.hourlyActivity ?? []).map((h) => [h.hour, h.count]));
    return Array.from({ length: 24 }, (_, h) => ({ hour: h, count: byHour.get(h) ?? 0 }));
  }, [snap]);

  if (loading && !snap) return (
    <div className="space-y-4" aria-busy="true" aria-label="Platform analytics loading">
      <div className="h-24 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-32 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />)}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
    </div>
  );
  if (error && !snap)
    return (
      <div className="rounded-2xl border border-error-200 bg-error-50 p-6 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400" role="alert">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Platform analytics could not be loaded</p>
            <p className="mt-1 text-sm">{error}</p>
            <button type="button" onClick={() => void loadAnalytics()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-error-600 px-4 py-2 text-xs font-semibold text-white hover:bg-error-700">
              <RefreshCw className="h-4 w-4" /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  if (!snap) return null;

  return (
    <>
      <PageMeta title="Platform analytics" description="Cross-center platform analytics" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PageBreadcrumb pageTitle="Platform analytics" />
        <button type="button" onClick={() => void loadAnalytics()} disabled={loading} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-gray-300 px-4 py-2 text-theme-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-wait disabled:opacity-60 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh data
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-theme-xs font-medium text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400" role="status">
          <AlertCircle className="h-4 w-4 shrink-0" /> Refresh failed. Showing the last successfully loaded snapshot.
        </div>
      )}

      <div className="mb-4 rounded-2xl border border-gray-200 bg-white px-5 py-4 text-theme-xs text-gray-500 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400">
        All activity windows and chart buckets use {snap.metricDefinitions?.timezone ?? "UTC"}. Accuracy is question-weighted; study time includes completed practice and mock sessions with idle time capped.
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Students"
          value={snap.totalStudents.toLocaleString()}
          hint={`${snap.newRegistrations7d} new in 7 days`}
        />
        <StatTile
          label="Active this week"
          value={snap.activeThisWeek.toLocaleString()}
          hint={`${snap.activeToday} today`}
        />
        <StatTile
          label="Questions solved"
          value={snap.totalQuestionsSolved.toLocaleString()}
          hint={`${snap.totalMocksCompleted} mock exams completed`}
        />
        <StatTile
          label="Completed study time"
          value={formatDuration(snap.totalTimeSpentSeconds)}
          hint="Practice + mock time, idle-capped"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="Daily active students"
          subtitle="Distinct students who answered a practice question or completed a mock · UTC"
          tableRows={snap.dailyActiveTrend}
          tableColumns={[
            { header: "Day", cell: (d) => d.day },
            { header: "Active", cell: (d) => d.activeUsers, align: "right" },
          ]}
        >
          {snap.dailyActiveTrend.length === 0 ? <EmptyChart message="No completed student activity in this window." /> : (
            <LightweightLineChart
              area
              labels={snap.dailyActiveTrend.map((d) => new Date(d.day).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}
              series={[{ name: "Active students", color: series[0], values: snap.dailyActiveTrend.map((d) => d.activeUsers) }]}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Practice answers by hour"
          subtitle="Answered practice questions · UTC · all 24 hours shown"
          tableRows={hourly.filter((h) => h.count > 0)}
          tableColumns={[
            { header: "Hour", cell: (h) => `${String(h.hour).padStart(2, "0")}:00` },
            { header: "Answers", cell: (h) => h.count, align: "right" },
          ]}
        >
          {hourly.some((hour) => hour.count > 0) ? (
            <LightweightColumns rows={hourly.map((h) => ({
              label: `${String(h.hour).padStart(2, "0")}:00`,
              value: h.count,
              color: series[0],
              displayValue: String(h.count),
              detail: `${String(h.hour).padStart(2, "0")}:00 · ${h.count} answers`,
            }))} />
          ) : <EmptyChart message="No completed practice answers in this window." />}
        </ChartCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="Accuracy by center"
          subtitle="Strongest first"
          tableRows={centerRows}
          tableColumns={[
            { header: "Center", cell: (c) => c.name },
            { header: "Students", cell: (c) => c.studentCount, align: "right" },
            { header: "Accuracy", cell: (c) => c.avgAccuracy === null ? "—" : `${c.avgAccuracy}%`, align: "right" },
          ]}
        >
          {centerRows.length > 0 ? (
            <LightweightHorizontalBars rows={centerRows.map((c) => ({
              label: c.name,
              value: c.avgAccuracy ?? 0,
              color: series[0],
              displayValue: c.avgAccuracy === null ? "—" : `${c.avgAccuracy}%`,
              detail: c.avgAccuracy === null ? `No completed results · ${c.studentCount} students` : `${c.avgAccuracy}% weighted · ${c.studentCount} students`,
            }))} />
          ) : <EmptyChart message="No centers have been created yet." />}
        </ChartCard>

        <ChartCard
          title="Subject accuracy"
          subtitle="Question-weighted practice + mock accuracy; low-volume subjects are less reliable"
          tableRows={subjectRows}
          tableColumns={[
            { header: "Subject", cell: (s) => s.label },
            { header: "Attempts", cell: (s) => s.attempts.toLocaleString(), align: "right" },
            { header: "Accuracy", cell: (s) => `${s.avgAccuracy}%`, align: "right" },
          ]}
        >
          {subjectRows.length > 0 ? (
            <LightweightHorizontalBars rows={subjectRows.map((s) => ({
              label: s.label,
              value: s.avgAccuracy,
              color: sequential[3],
              displayValue: `${s.avgAccuracy}%`,
              detail: `${s.avgAccuracy}% correct of ${s.attempts} attempts`,
            }))} />
          ) : <EmptyChart message="No completed subject results yet." />}
        </ChartCard>
      </div>
    </>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-gray-300 px-6 text-center text-theme-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
      {message}
    </div>
  );
}
