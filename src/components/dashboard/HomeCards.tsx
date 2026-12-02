import React, { useState } from 'react';
import { Check, Loader2, Pencil, X } from 'lucide-react';
import type { SubjectId } from '../../types';
import { formatDuration } from './homeFormat';

/*
 * Presentational cards for the student home ("Bosh sahifa" design screen).
 * Each card takes its data as a plain prop and renders nothing when that prop
 * is absent, so a card whose backend data does not exist yet never shows a
 * made-up number. Dashboard.tsx maps whatever real data it has onto these
 * shapes; the rest arrives through `HomeDashboardData`.
 */

export type SubjectGrade = 'C' | 'C+' | 'B' | 'B+' | 'A' | 'A+';
const GRADE_SCALE: SubjectGrade[] = ['C', 'C+', 'B', 'B+', 'A', 'A+'];

export interface ExamCountdownData {
  daysLeft: number;
  /** YYYY-MM-DD */
  examDate: string;
  subjectName?: string;
  /** YYYY-MM-DD. With it the card draws how much of the prep window has passed. */
  prepStartedAt?: string;
  targetGrade?: string;
}

export type StreakDayStatus = 'active' | 'freeze' | 'none';

export interface StreakData {
  current: number;
  longest?: number;
  /** Oldest first, normally the last 7 days. */
  days: { date: string; status: StreakDayStatus }[];
}

export interface TimeOnSiteData {
  totalSeconds: number;
  /** Oldest first, normally the last 7 days. */
  days: { date: string; seconds: number }[];
}

export interface AccuracyTrendData {
  /** 0-100 */
  current: number;
  /** Change over the window in percentage points, e.g. 16 for "+16%". */
  deltaPct?: number;
  /** Oldest first, 0-100. */
  points: { date: string; accuracy: number }[];
}

export interface SubjectLevelsData {
  subjects: {
    subjectId: SubjectId;
    name: string;
    grade?: SubjectGrade | null;
    /** 0-100, shown only when there is no grade. */
    score?: number | null;
    note?: string;
  }[];
}

export type TodayPlanAction =
  | { kind: 'topic'; subjectId: SubjectId; topicId: string; count: number }
  | { kind: 'wrong_questions'; count: number }
  | { kind: 'resume'; sessionId: string }
  | { kind: 'resume_active' }
  | { kind: 'practice' }
  | { kind: 'mock' }
  | { kind: 'homework' };

export interface TodayPlanItem {
  id: string;
  title: string;
  detail?: string;
  action: TodayPlanAction;
}

export interface TodayPlanData {
  items: TodayPlanItem[];
}

export interface WeakTopicsData {
  topics: { topicId: string; subjectId: SubjectId; name: string; accuracy: number; attempted?: number }[];
}

export interface MockProgressData {
  completed: number;
  total: number;
  /** Oldest first, one per completed mock. */
  results: { percentage: number; grade?: SubjectGrade | null }[];
  lastGrade?: SubjectGrade | null;
  nextMockTitle?: string;
}

export interface OverallStatsData {
  solved: number;
  /** 0-100 */
  accuracy: number;
  masteredSkills?: number;
  rank?: number;
}

/** Everything the home can show beyond what the client already holds. */
export interface HomeDashboardData {
  examCountdown?: ExamCountdownData;
  streak?: StreakData;
  timeOnSite?: TimeOnSiteData;
  accuracyTrend?: AccuracyTrendData;
  subjectLevels?: SubjectLevelsData;
  todayPlan?: TodayPlanData;
  weakTopics?: WeakTopicsData;
  mockProgress?: MockProgressData;
  overallStats?: OverallStatsData;
  wrongQuestionCount?: number;
}

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAY_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const WEEKDAY_FULL = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

function parseDay(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
}

function dayMonth(value: string): string {
  const date = parseDay(value);
  return `${date.getDate()}-${MONTHS[date.getMonth()]}`;
}

export function HomeCard({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col neu-raised rounded-[28px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900 ${className}`}>
      {children}
    </section>
  );
}

export function CardLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 className="text-sm font-semibold leading-6 text-gray-600 dark:text-gray-400">{children}</h3>
      {action}
    </div>
  );
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="neu-inset rounded-[18px] px-4 py-4 text-sm leading-6 text-gray-500 dark:border dark:border-dashed dark:border-gray-800 dark:bg-white/[0.02] dark:text-gray-400">
      {children}
    </p>
  );
}

const linkButton = 'shrink-0 text-sm font-semibold text-brand-500 hover:text-brand-700 dark:text-brand-400';
const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';
const secondaryButton = `neu-raised-sm transition-colors hover:text-brand-600 active:neu-inset-sm dark:bg-white/5 dark:hover:bg-brand-500/15 ${focusRing}`;

export function ExamCountdownCard({
  data,
  onSetDate,
  className = '',
}: {
  data?: ExamCountdownData | null;
  onSetDate: () => void;
  className?: string;
}) {
  const shell = `neu-raised flex min-w-0 flex-col gap-3.5 rounded-[28px] px-7 py-[26px] dark:border dark:border-gray-800 dark:bg-gray-900 ${className}`;
  if (!data) {
    return (
      <section className={shell}>
        <span className="text-sm font-semibold text-gray-600 dark:text-gray-400">Imtihongacha</span>
        <p className="font-display text-2xl font-semibold leading-tight tracking-tight text-brand-900 dark:text-white">Imtihon sanasi belgilanmagan</p>
        <p className="text-sm leading-6 text-gray-500 dark:text-gray-400">Profilda imtihon sanasini kiritsangiz, sanoq shu yerda boshlanadi.</p>
        <button
          type="button"
          onClick={onSetDate}
          className={`mt-auto inline-flex h-11 w-fit items-center rounded-xl px-5 text-sm font-semibold text-brand-900 dark:text-gray-200 ${secondaryButton}`}
        >
          Sanani belgilash
        </button>
      </section>
    );
  }

  const days = Math.max(0, data.daysLeft);
  let progress: number | null = null;
  if (data.prepStartedAt) {
    const start = parseDay(data.prepStartedAt).getTime();
    const end = parseDay(data.examDate).getTime();
    if (end > start) progress = Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
  }

  return (
    <section className={shell}>
      <div className="flex items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400">
        <span className="font-semibold text-gray-600 dark:text-gray-400">Imtihongacha</span>
        <span className="truncate">
          {data.subjectName ? `${data.subjectName}, ` : ''}
          {dayMonth(data.examDate)}
        </span>
      </div>
      <div className="flex items-baseline gap-3.5">
        <span className="font-display text-[56px] font-bold leading-none tracking-[-0.04em] text-brand-900 sm:text-[84px] dark:text-white">{days}</span>
        <span className="text-xl font-medium text-gray-700 dark:text-gray-300">kun qoldi</span>
      </div>
      {(progress !== null || data.targetGrade) && (
        <div className="mt-auto flex flex-col gap-3.5">
          {progress !== null && (
            <div
              className="neu-inset-sm h-3.5 rounded-[7px] p-[3px] dark:bg-gray-800"
              role="progressbar"
              aria-label="Tayyorgarlik davri"
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-[5px] bg-success-500" style={{ width: `${progress}%` }} />
            </div>
          )}
          <div className="flex justify-between gap-3 text-[13px] text-gray-500 dark:text-gray-400">
            <span>{data.prepStartedAt ? `Tayyorgarlik boshlandi: ${dayMonth(data.prepStartedAt)}` : ''}</span>
            {data.targetGrade && (
              <span>
                Maqsad: <strong className="text-brand-900 dark:text-white">{data.targetGrade}</strong>
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function FireIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 22c4.4 0 7-2.9 7-6.6 0-3.3-2.2-5.8-4-7.9-.6 1.8-1.6 3-3 3.5.4-2.9-.6-6-3-9C8.5 5 5 8.6 5 13.5 5 18.6 7.6 22 12 22z" fill="#F08A24" />
      <path d="M12 21c2 0 3.3-1.4 3.3-3.2 0-1.6-1-2.8-2-3.8-.3.9-.9 1.5-1.6 1.7.1-1.3-.3-2.7-1.4-4-1.1 1.6-2.6 3.3-2.6 5.8 0 2 1.8 3.5 4.3 3.5z" fill="#FFD166" />
    </svg>
  );
}

function FreezeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E8FC7" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5L4.9 17.5M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5" />
    </svg>
  );
}

export function StreakCard({ data, className = '' }: { data?: StreakData | null; className?: string }) {
  if (!data) return null;
  const freezes = data.days.filter((day) => day.status === 'freeze');
  const notes = [
    freezes.length > 0
      ? `${freezes.map((day) => WEEKDAY_FULL[parseDay(day.date).getDay()]).join(', ')} muzlatildi.`
      : null,
    data.longest !== undefined ? `Eng uzun seriya: ${data.longest} kun` : null,
  ].filter(Boolean);

  return (
    <HomeCard className={`gap-3 ${className}`}>
      <CardLabel>Ketma-ket kunlar</CardLabel>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-[44px] font-bold leading-none text-brand-900 dark:text-white">{data.current}</span>
        <span className="text-[15px] text-gray-700 dark:text-gray-200">kun</span>
      </div>
      <ol className="grid grid-cols-7 gap-1.5">
        {data.days.map((day) => {
          const weekday = parseDay(day.date).getDay();
          const tip =
            WEEKDAY_FULL[weekday] +
            (day.status === 'active' ? ': mashq qilindi' : day.status === 'freeze' ? ': muzlatish ishlatildi' : ': mashq qilinmadi');
          return (
            <li key={day.date} className="flex flex-col items-center gap-1.5" title={tip} aria-label={tip}>
              <span
                className={`flex aspect-square w-full max-w-[30px] items-center justify-center rounded-full ${
                  day.status === 'active'
                    ? 'neu-raised-sm dark:bg-warning-500/15'
                    : day.status === 'freeze'
                      ? 'neu-inset-sm dark:bg-sky-500/15'
                      : 'neu-inset-sm dark:border-[1.5px] dark:border-dashed dark:border-gray-700'
                }`}
              >
                {day.status === 'active' && <FireIcon />}
                {day.status === 'freeze' && <FreezeIcon />}
              </span>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">{WEEKDAY_SHORT[weekday]}</span>
            </li>
          );
        })}
      </ol>
      {notes.length > 0 && <p className="text-xs leading-[1.45] text-gray-500 dark:text-gray-400">{notes.join(' ')}</p>}
    </HomeCard>
  );
}

export interface WeeklyBar {
  key: string;
  label: string;
  value: number;
  tip: string;
}

/** Hoverable bar chart used by the time card; the design calls it "ustiga olib boring". */
export function WeeklyBarsCard({
  title,
  headline,
  bars,
  action,
  className = '',
}: {
  title: string;
  headline: string;
  bars: WeeklyBar[];
  action?: React.ReactNode;
  className?: string;
}) {
  const lastActive = bars.reduce((found, bar, index) => (bar.value > 0 ? index : found), -1);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? (lastActive >= 0 ? lastActive : null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const heightPct = (value: number) => (value === 0 ? 0 : Math.max(8, (value / max) * 100));

  return (
    <HomeCard className={`gap-2.5 ${className}`}>
      <CardLabel action={action ?? <span className="text-xs text-gray-500 dark:text-gray-400">ustiga olib boring</span>}>{title}</CardLabel>
      <span className="font-display text-[30px] font-bold leading-tight tracking-[-0.02em] text-brand-900 dark:text-white">{headline}</span>
      <div className="relative mt-auto pt-9" onMouseLeave={() => setHover(null)}>
        <div className="flex h-[78px] items-stretch gap-2.5">
          {bars.map((bar, index) => (
            <div
              key={bar.key}
              tabIndex={0}
              role="img"
              aria-label={bar.tip}
              onMouseEnter={() => setHover(index)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(null)}
              className={`neu-inset-sm flex flex-1 cursor-pointer items-end rounded-[10px] p-[3px] dark:bg-gray-800 ${focusRing}`}
            >
              <div
                className={`w-full rounded-[7px] transition-colors ${index === shown ? 'bg-brand-500' : 'bg-brand-200 dark:bg-brand-500/40'}`}
                style={{ height: `${heightPct(bar.value)}%` }}
              />
            </div>
          ))}
        </div>
        {shown !== null && bars[shown] && (
          <div
            className="pointer-events-none absolute whitespace-nowrap rounded-[10px] bg-brand-900 px-2.5 py-1.5 text-xs font-semibold text-white"
            style={{
              bottom: `calc(${(heightPct(bars[shown].value) / 100) * 72}px + 3px + 22px + 8px)`,
              left: `${((shown + 0.5) / bars.length) * 100}%`,
              transform: `translateX(${shown === 0 ? '-20%' : shown === bars.length - 1 ? '-80%' : '-50%'})`,
            }}
          >
            {bars[shown].tip}
          </div>
        )}
        <div className="mt-[5px] flex gap-2.5">
          {bars.map((bar) => (
            <span key={bar.key} className="flex-1 text-center text-[11px] text-gray-500 dark:text-gray-400">
              {bar.label}
            </span>
          ))}
        </div>
      </div>
    </HomeCard>
  );
}

export function TimeOnSiteCard({ data, className = '' }: { data?: TimeOnSiteData | null; className?: string }) {
  if (!data) return null;
  const bars = data.days.map((day) => {
    const weekday = parseDay(day.date).getDay();
    return {
      key: day.date,
      label: WEEKDAY_SHORT[weekday],
      value: day.seconds,
      tip: `${WEEKDAY_FULL[weekday]}: ${day.seconds > 0 ? formatDuration(day.seconds) : 'kirilmagan'}`,
    };
  });
  return <WeeklyBarsCard title="Saytda o'tkazilgan vaqt" headline={formatDuration(data.totalSeconds)} bars={bars} className={className} />;
}

export function AccuracyTrendCard({
  data,
  title = "To'g'ri javoblar ulushi, 30 kun",
  className = '',
}: {
  data?: AccuracyTrendData | null;
  title?: string;
  className?: string;
}) {
  if (!data || data.points.length < 2) return null;
  const W = 440;
  const H = 130;
  const left = 30;
  const right = 430;
  const bottom = 128;
  const values = data.points.map((point) => point.accuracy);
  const lo = Math.max(0, Math.floor((Math.min(...values) - 10) / 25) * 25);
  const hi = Math.min(100, Math.ceil((Math.max(...values) + 5) / 25) * 25);
  const span = Math.max(25, hi - lo);
  const y = (value: number) => bottom - ((value - lo) / span) * 110;
  const x = (index: number) => left + (index / (data.points.length - 1)) * (right - left);
  const coords = data.points.map((point, index) => `${x(index).toFixed(1)},${y(point.accuracy).toFixed(1)}`);
  const gridlines = [lo + span / 2, hi].filter((value) => value > lo);
  const first = values[0];
  const last = values[values.length - 1];
  const delta = data.deltaPct;

  return (
    <HomeCard className={`gap-2.5 ${className}`}>
      <CardLabel
        action={
          delta !== undefined && delta !== 0 ? (
            <span className={`neu-inset-sm rounded-[10px] px-2.5 py-1 text-[13px] font-bold dark:bg-gray-800 ${delta > 0 ? 'text-success-700 dark:text-success-400' : 'text-error-600 dark:text-error-400'}`}>
              {delta > 0 ? '+' : ''}
              {delta}%
            </span>
          ) : undefined
        }
      >
        {title}
      </CardLabel>
      <span className="font-display text-[40px] font-bold leading-none text-brand-900 dark:text-white">{Math.round(data.current)}%</span>
      <div className="neu-inset mt-auto rounded-[18px] px-3.5 py-3 dark:bg-gray-800/60">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className="block text-gray-300 dark:text-gray-700"
        role="img"
        aria-label={`To'g'ri javoblar ulushi ${Math.round(first)}% dan ${Math.round(last)}% ga`}
      >
        {gridlines.map((value) => (
          <g key={value}>
            <line x1="0" y1={y(value)} x2={W} y2={y(value)} stroke="currentColor" strokeDasharray="3 5" />
            <text x="0" y={y(value) - 6} fontSize="11" className="fill-gray-500 dark:fill-gray-400">
              {Math.round(value)}%
            </text>
          </g>
        ))}
        <path d={`M${coords.join(' L')} L${right} ${bottom} L${left} ${bottom} Z`} className="fill-success-500/12 dark:fill-success-500/10" />
        <polyline points={coords.join(' ')} fill="none" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" className="stroke-success-500" />
        <circle cx={right} cy={y(last)} r="5" className="fill-success-500" />
      </svg>
      </div>
    </HomeCard>
  );
}

function gradeTone(grade: SubjectGrade): { text: string; bar: string } {
  if (grade.startsWith('A')) return { text: 'text-success-600 dark:text-success-400', bar: 'bg-success-500' };
  if (grade.startsWith('B')) return { text: 'text-brand-500 dark:text-brand-400', bar: 'bg-brand-500' };
  return { text: 'text-gray-500 dark:text-gray-400', bar: 'bg-gray-500' };
}

export function SubjectLevelsCard({
  data,
  title = "Fanlar bo'yicha daraja",
  footnote,
  onSelect,
  action,
  children,
  className = '',
}: {
  data?: SubjectLevelsData | null;
  title?: string;
  footnote?: string;
  onSelect?: (subjectId: SubjectId) => void;
  action?: React.ReactNode;
  /** Extra content under the list, e.g. a retry line. */
  children?: React.ReactNode;
  className?: string;
}) {
  if (!data) return null;
  const hasGrades = data.subjects.some((subject) => subject.grade);
  return (
    <HomeCard className={`gap-4 ${className}`}>
      <CardLabel action={action}>{title}</CardLabel>
      {children}
      {data.subjects.length === 0 ? (
        <EmptyNote>Fan tanlanmagan. Fan qo'shsangiz, ko'rsatkich shu yerda ochiladi.</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.subjects.map((subject) => {
            const grade = subject.grade ?? null;
            const tone = grade ? gradeTone(grade) : { text: 'text-brand-500 dark:text-brand-400', bar: 'bg-brand-500' };
            const filled = grade
              ? GRADE_SCALE.indexOf(grade) + 1
              : subject.score != null
                ? Math.round((subject.score / 100) * 6)
                : 0;
            const value = grade ?? (subject.score != null ? `${subject.score}%` : '—');
            const body = (
              <>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-base font-semibold text-gray-900 dark:text-white">{subject.name}</span>
                  <span className={`font-display text-[22px] font-bold leading-none ${grade || subject.score != null ? tone.text : 'text-gray-500'}`}>{value}</span>
                </span>
                <span className="mt-2.5 grid grid-cols-6 gap-[5px]" aria-hidden="true">
                  {GRADE_SCALE.map((step, index) => (
                    <span key={step} className={`h-2.5 rounded-[5px] ${index < filled ? tone.bar : 'neu-inset-sm dark:bg-gray-800'}`} />
                  ))}
                </span>
                {subject.note && <span className="mt-1 block text-xs text-gray-500 dark:text-gray-400">{subject.note}</span>}
              </>
            );
            return (
              <li key={subject.subjectId}>
                {onSelect ? (
                  <button type="button" onClick={() => onSelect(subject.subjectId)} className={`block w-full rounded-lg text-left ${focusRing}`}>
                    {body}
                  </button>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(footnote || hasGrades) && (
        <p className="text-xs leading-5 text-gray-500 dark:text-gray-400">{footnote ?? 'C, C+, B, B+, A, A+ shkalasi'}</p>
      )}
    </HomeCard>
  );
}

export interface DailyGoalProps {
  solved: number;
  goal: number;
  onSave: (goal: number) => Promise<void>;
}

function DailyGoalRow({ solved, goal, onSave }: DailyGoalProps) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState(String(goal));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pct = Math.min(100, Math.round((solved / Math.max(1, goal)) * 100));

  const save = async () => {
    const parsed = Number(input);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
      setError("1 dan 500 gacha bo'lgan butun son kiriting.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Maqsadni saqlab bo'lmadi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="py-1 dark:rounded-xl dark:bg-white/[0.03] dark:px-3.5 dark:py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-900 dark:text-white">Kundalik maqsad</span>
        {!editing && (
          <span className="flex items-center gap-1">
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {solved}/{goal} savol
            </span>
            <button
              type="button"
              onClick={() => {
                setInput(String(goal));
                setError(null);
                setEditing(true);
              }}
              className={`grid h-8 w-8 place-items-center rounded-[10px] text-gray-500 ${secondaryButton}`}
              aria-label="Kundalik maqsadni tahrirlash"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={500}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setError(null);
              }}
              className="neu-inset-sm h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white"
              aria-label="Yangi kundalik maqsad"
            />
            <button onClick={save} disabled={saving} className={`neu-primary-shadow grid h-10 w-10 place-items-center rounded-xl bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50 ${focusRing}`} aria-label="Maqsadni saqlash">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            </button>
            <button
              onClick={() => setEditing(false)}
              disabled={saving}
              className={`grid h-10 w-10 place-items-center rounded-xl text-gray-500 dark:border-[1.5px] dark:border-gray-700 ${secondaryButton}`}
              aria-label="Tahrirlashni bekor qilish"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {error && <p className="text-xs font-medium text-error-600">{error}</p>}
        </div>
      ) : (
        <div className="neu-inset-sm mt-2 h-3 overflow-hidden rounded-md p-0.5 dark:bg-gray-800" role="progressbar" aria-label="Kundalik maqsad" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-[4px] bg-success-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

export function TodayPlanCard({
  data,
  onRun,
  goal,
  className = '',
}: {
  data?: TodayPlanData | null;
  onRun: (action: TodayPlanAction) => void;
  goal?: DailyGoalProps;
  className?: string;
}) {
  if (!data) return null;
  return (
    <HomeCard className={`gap-3.5 ${className}`}>
      <CardLabel>Bugungi reja</CardLabel>
      {goal && <DailyGoalRow {...goal} />}
      {data.items.length === 0 ? (
        <EmptyNote>Bugun uchun reja yo'q.</EmptyNote>
      ) : (
        <ol className="flex flex-col gap-3.5">
          {data.items.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onRun(item.action)}
                className={`group flex w-full items-center gap-3.5 rounded-2xl text-left ${focusRing}`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold dark:border-2 ${
                    index === 0
                      ? 'neu-raised-sm text-brand-500 dark:border-brand-500 dark:text-brand-400'
                      : 'neu-inset-sm text-gray-600 dark:border-gray-700 dark:text-gray-400'
                  }`}
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold text-gray-900 group-hover:text-brand-500 dark:text-white">{item.title}</span>
                  {item.detail && <span className="line-clamp-2 text-[13px] text-gray-500 dark:text-gray-400">{item.detail}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </HomeCard>
  );
}

export function WeakTopicsCard({
  data,
  loading = false,
  error,
  onRetry,
  onPractice,
  onSeeAll,
  className = '',
}: {
  data?: WeakTopicsData | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onPractice: (topic: WeakTopicsData['topics'][number]) => void;
  onSeeAll?: () => void;
  className?: string;
}) {
  if (!data && !loading && !error) return null;
  return (
    <HomeCard className={`gap-1.5 ${className}`}>
      <div className="pb-1.5">
        <CardLabel
          action={
            error && onRetry ? (
              <button type="button" onClick={onRetry} className={linkButton}>
                Qayta yuklash
              </button>
            ) : onSeeAll && data && data.topics.length > 0 ? (
              <button type="button" onClick={onSeeAll} className={linkButton}>
                Hammasi
              </button>
            ) : undefined
          }
        >
          Zaif mavzular
        </CardLabel>
      </div>
      {loading ? (
        <div className="space-y-2" aria-label="Mavzular yuklanmoqda">
          {[0, 1, 2].map((item) => (
            <div key={item} className="neu-inset-sm h-10 animate-pulse rounded-xl dark:bg-gray-800" />
          ))}
        </div>
      ) : error ? (
        <div className="neu-inset rounded-[18px] p-4 text-sm text-error-700 dark:border dark:border-error-900/40 dark:bg-error-950/20 dark:text-error-300">{error}</div>
      ) : data && data.topics.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {data.topics.map((topic) => {
            const low = topic.accuracy < 55;
            return (
              <li key={topic.topicId} className="flex items-center gap-4 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-gray-900 dark:text-white">{topic.name}</span>
                  {topic.attempted !== undefined && (
                    <span className="block text-xs text-gray-500 sm:hidden dark:text-gray-400">{topic.attempted} ta javob</span>
                  )}
                </span>
                <span className="neu-inset-sm hidden h-3 w-24 shrink-0 rounded-md p-0.5 sm:flex dark:bg-gray-800">
                  <span className={`block h-full rounded-[4px] ${low ? 'bg-error-500' : 'bg-warning-500'}`} style={{ width: `${Math.max(4, topic.accuracy)}%` }} />
                </span>
                <span className={`w-11 shrink-0 text-right text-sm font-bold ${low ? 'text-error-700 dark:text-error-400' : 'text-warning-700 dark:text-warning-400'}`}>
                  {topic.accuracy}%
                </span>
                <button
                  type="button"
                  onClick={() => onPractice(topic)}
                  className={`flex h-10 shrink-0 items-center rounded-xl px-4 text-[13px] font-semibold text-brand-900 dark:text-gray-200 ${secondaryButton}`}
                  aria-label={`${topic.name} mavzusini mashq qilish`}
                >
                  Mashq
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyNote>Hali zaif mavzu aniqlanmadi. Bir mavzudan kamida 3 ta savol yechsangiz, u shu ro'yxatda o'lchana boshlaydi.</EmptyNote>
      )}
    </HomeCard>
  );
}

function mockCellTone(result: MockProgressData['results'][number]): string {
  if (result.grade) return gradeTone(result.grade).bar;
  if (result.percentage >= 85) return 'bg-success-500';
  if (result.percentage >= 60) return 'bg-brand-500';
  return 'bg-gray-500';
}

export function MockProgressCard({
  data,
  onStart,
  className = '',
}: {
  data?: MockProgressData | null;
  onStart: () => void;
  className?: string;
}) {
  if (!data) return null;
  const cells = Array.from({ length: Math.max(data.total, data.results.length) }, (_, index) => index);
  return (
    <HomeCard className={`gap-3 ${className}`}>
      <CardLabel>Mock yo'li</CardLabel>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-[40px] font-bold leading-none text-brand-900 dark:text-white">{data.completed}</span>
        <span className="text-[15px] text-gray-700 dark:text-gray-400">/ {data.total} yechildi</span>
      </div>
      <div className="grid grid-cols-10 gap-[5px]" role="img" aria-label={`${data.total} ta mockdan ${data.completed} tasi yechilgan`}>
        {cells.map((index) => {
          const result = data.results[index];
          const isNext = !result && index === data.results.length && data.completed < data.total;
          return (
            <span
              key={index}
              className={`aspect-square rounded-[5px] ${
                result
                  ? mockCellTone(result)
                  : isNext
                    ? 'neu-raised-sm outline-2 -outline-offset-2 outline-brand-500 dark:bg-gray-900'
                    : 'neu-inset-sm dark:bg-gray-800'
              }`}
            />
          );
        })}
      </div>
      {data.lastGrade && (
        <p className="text-sm text-gray-700 dark:text-gray-200">
          Oxirgi natija: <strong className="font-display text-brand-900 dark:text-white">{data.lastGrade}</strong>
        </p>
      )}
      {data.completed < data.total && (
        <button type="button" onClick={onStart} className={`${linkButton} text-left`}>
          {data.nextMockTitle ? `${data.nextMockTitle} ni boshlash` : 'Keyingi mockni boshlash'}
        </button>
      )}
    </HomeCard>
  );
}

export function OverallStatsCard({
  items,
  className = '',
}: {
  items?: { label: string; value: string }[] | null;
  className?: string;
}) {
  if (!items || items.length === 0) return null;
  return (
    <HomeCard className={`gap-[18px] ${className}`}>
      <CardLabel>Umumiy statistika</CardLabel>
      <dl className="grid grid-cols-2 gap-4">
        {items.map((item) => (
          <div key={item.label} className="neu-inset flex min-w-0 flex-col gap-1 rounded-[18px] p-4 dark:bg-gray-800/60">
            <dt className="text-xs text-gray-500 dark:text-gray-400">{item.label}</dt>
            <dd className="order-first truncate font-display text-[26px] font-bold leading-tight text-brand-900 dark:text-white">{item.value}</dd>
          </div>
        ))}
      </dl>
    </HomeCard>
  );
}
