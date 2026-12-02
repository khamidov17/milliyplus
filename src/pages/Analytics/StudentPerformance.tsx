import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import PageMeta from "../../components/common/PageMeta";
import PageBreadcrumb from "../../components/common/PageBreadCrumb";
import StatTile from "../../components/analytics/StatTile";
import ChartCard from "../../components/analytics/ChartCard";
import { LightweightHorizontalBars, LightweightLineChart } from "../../components/analytics/LightweightCharts";
import { useViz } from "../../components/charts/vizTheme";
import { api } from "../../lib/api";

interface Attempt {
  questionId: string;
  questionText: string;
  selectedOptionId: string | null;
  isCorrect: boolean;
  timeSpentSeconds: number | null;
  answeredAt: string;
}
interface Topic {
  topicId: string;
  topicName: string;
  attempted: number;
  accuracy: number;
  attempts: Attempt[];
}
interface Subject {
  subjectId: string;
  subjectName: string;
  attempted: number;
  accuracy: number;
  topics: Topic[];
}
interface Performance {
  studentId: string;
  studentName: string;
  subjects: Subject[];
}

const PASS_MARK = 75;

export default function StudentPerformance() {
  const { studentId } = useParams<{ studentId: string }>();
  const { series } = useViz();

  const [data, setData] = useState<Performance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSubject, setActiveSubject] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<Performance>(`/api/b2b/students/${studentId}/performance`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setActiveSubject(res.subjects[0]?.subjectId ?? null);
      })
      .catch((err) => !cancelled && setError(err?.message ?? "Failed to load performance"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const subject = useMemo(
    () => data?.subjects.find((s) => s.subjectId === activeSubject) ?? null,
    [data, activeSubject]
  );

  const overall = useMemo(() => {
    if (!data) return null;
    const attempted = data.subjects.reduce((n, s) => n + s.attempted, 0);
    const correct = data.subjects.reduce((n, s) => n + Math.round((s.accuracy / 100) * s.attempted), 0);
    const allAttempts = data.subjects.flatMap((s) => s.topics.flatMap((t) => t.attempts));
    const timed = allAttempts.filter((a) => typeof a.timeSpentSeconds === "number");
    const avgSeconds = timed.length
      ? Math.round(timed.reduce((n, a) => n + (a.timeSpentSeconds ?? 0), 0) / timed.length)
      : null;
    const weak = data.subjects
      .flatMap((s) => s.topics)
      .filter((t) => t.attempted >= 3)
      .sort((a, b) => a.accuracy - b.accuracy)[0];
    return {
      attempted,
      accuracy: attempted > 0 ? Math.round((correct / attempted) * 100) : null,
      avgSeconds,
      weakTopic: weak ?? null,
      subjectCount: data.subjects.length,
    };
  }, [data]);

  // Accuracy over time, bucketed by day across every subject. A student's
  // trajectory is the question this page exists to answer, so it leads.
  const trend = useMemo(() => {
    if (!data) return { categories: [] as string[], data: [] as (number | null)[] };
    const byDay = new Map<string, { correct: number; total: number }>();
    for (const s of data.subjects) {
      for (const t of s.topics) {
        for (const a of t.attempts) {
          const day = a.answeredAt.slice(0, 10);
          const b = byDay.get(day) ?? { correct: 0, total: 0 };
          b.total += 1;
          if (a.isCorrect) b.correct += 1;
          byDay.set(day, b);
        }
      }
    }
    const days = Array.from(byDay.keys()).sort();
    return {
      categories: days.map((d) =>
        new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" })
      ),
      data: days.map((d) => {
        const b = byDay.get(d)!;
        return Math.round((b.correct / b.total) * 100);
      }),
    };
  }, [data]);

  if (loading) {
    return <div className="p-6 text-gray-500 dark:text-gray-400">Loading performance…</div>;
  }
  if (error) {
    return (
      <div className="rounded-2xl border border-error-200 bg-error-50 p-6 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
        {error}
      </div>
    );
  }
  if (!data || data.subjects.length === 0) {
    return (
      <>
        <PageMeta title="Student performance" description="Individual student performance" />
        <PageBreadcrumb pageTitle={data?.studentName ?? "Student"} />
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center dark:border-gray-800 dark:bg-white/[0.03]">
          <p className="text-gray-500 dark:text-gray-400">
            No answered questions yet, so there is nothing to chart.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageMeta
        title={`${data.studentName} — performance`}
        description="Detailed per-student performance breakdown"
      />
      <PageBreadcrumb pageTitle={data.studentName} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Overall accuracy"
          value={overall?.accuracy === null ? "—" : `${overall?.accuracy}%`}
          hint={`Pass mark ${PASS_MARK}%`}
        />
        <StatTile label="Questions answered" value={overall?.attempted.toLocaleString() ?? "—"} />
        <StatTile
          label="Average time per question"
          value={overall?.avgSeconds === null ? "—" : `${overall?.avgSeconds}s`}
        />
        <StatTile
          label="Weakest topic"
          value={overall?.weakTopic ? `${overall.weakTopic.accuracy}%` : "—"}
          hint={overall?.weakTopic?.topicName ?? "Needs 3+ attempts on a topic"}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="Accuracy over time"
          subtitle="Every answered question, bucketed by day"
          tableRows={trend.categories.map((c, i) => ({ day: c, acc: trend.data[i] }))}
          tableColumns={[
            { header: "Day", cell: (r) => r.day },
            { header: "Accuracy", cell: (r) => `${r.acc}%`, align: "right" },
          ]}
        >
          <LightweightLineChart
            area
            labels={trend.categories}
            max={100}
            valueSuffix="%"
            referenceValue={PASS_MARK}
            referenceLabel={`Pass ${PASS_MARK}%`}
            series={[{ name: "Accuracy", color: series[0], values: trend.data }]}
          />
        </ChartCard>

        <ChartCard
          title="Accuracy by subject"
          subtitle="Sorted weakest first — where to spend the next lesson"
          tableRows={data.subjects}
          tableColumns={[
            { header: "Subject", cell: (s) => s.subjectName },
            { header: "Answered", cell: (s) => s.attempted, align: "right" },
            { header: "Accuracy", cell: (s) => `${s.accuracy}%`, align: "right" },
          ]}
        >
          <LightweightHorizontalBars rows={[...data.subjects]
            .sort((a, b) => a.accuracy - b.accuracy)
            .map((s, index) => ({
              label: s.subjectName,
              value: s.accuracy,
              color: series[index % series.length],
              displayValue: `${s.accuracy}%`,
              detail: `${s.accuracy}% correct · ${s.attempted} answered`,
            }))} />
        </ChartCard>
      </div>

      <div className="mt-4">
        <ChartCard
          title="Topic breakdown"
          subtitle={subject ? `${subject.subjectName} — weakest topics first` : undefined}
          action={
            <div className="flex flex-wrap gap-1.5">
              {data.subjects.map((s) => (
                <button
                  key={s.subjectId}
                  type="button"
                  onClick={() => setActiveSubject(s.subjectId)}
                  aria-pressed={s.subjectId === activeSubject}
                  className={`text-theme-xs rounded-lg px-3 py-1.5 font-medium transition ${
                    s.subjectId === activeSubject
                      ? "bg-brand-500 text-white"
                      : "border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                  }`}
                >
                  {s.subjectName}
                </button>
              ))}
            </div>
          }
          tableRows={subject?.topics ?? []}
          tableColumns={[
            { header: "Topic", cell: (t) => t.topicName },
            { header: "Attempted", cell: (t) => t.attempted, align: "right" },
            { header: "Accuracy", cell: (t) => `${t.accuracy}%`, align: "right" },
          ]}
        >
          <LightweightHorizontalBars rows={[...(subject?.topics ?? [])]
            .sort((a, b) => a.accuracy - b.accuracy)
            .map((topic) => ({
              label: topic.topicName,
              value: topic.accuracy,
              color: series[0],
              displayValue: `${topic.accuracy}%`,
              detail: `${topic.accuracy}% correct of ${topic.attempted} attempted`,
            }))} />
        </ChartCard>
      </div>
    </>
  );
}
