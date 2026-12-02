import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Megaphone,
  FileText,
  Download,
  Users,
  User,
  Clock,
  Loader2,
  AlertCircle,
  BarChart3,
} from 'lucide-react';
import { useApp } from '../context/useApp';
import type { StudentGroupDetail as StudentGroupDetailData } from '../types';

interface StudentGroupDetailProps {
  groupId: string;
  onBack: () => void;
}

const UZ_WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];

// `toLocaleDateString('uz-UZ', ...)` is not reliably present in every browser
// ICU build, and a silent fallback to English weekday names on a
// Uzbek-only product is worse than formatting the two fields by hand.
function formatWeekdayTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${UZ_WEEKDAYS[d.getDay()]} ${hh}:${mm}`;
}

function formatDayMonth(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`;
}

function formatMonth(iso: string): string {
  return UZ_MONTHS[new Date(iso).getMonth()];
}

function formatSum(amount: number | null): string | null {
  if (amount == null) return null;
  return `${amount.toLocaleString('uz-UZ')} so'm`;
}

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string; hint?: string }> = ({
  icon,
  label,
  value,
  hint,
}) => (
  <div className="neu-inset dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[20px] p-4 space-y-1">
    <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-500 dark:text-gray-400">
      {icon} {label}
    </div>
    <p className="text-sm font-extrabold text-gray-800 dark:text-white/90">{value}</p>
    {hint && <p className="text-[11px] text-gray-500 dark:text-gray-400">{hint}</p>}
  </div>
);

export const StudentGroupDetail: React.FC<StudentGroupDetailProps> = ({ groupId, onBack }) => {
  const { loadStudentGroupDetail, downloadMaterial, getSubjectInfo } = useApp();

  const [data, setData] = useState<StudentGroupDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    loadStudentGroupDetail(groupId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Guruh ma\'lumotlarini yuklab bo\'lmadi.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, loadStudentGroupDetail]);

  const handleDownload = async (materialId: string) => {
    setError(null);
    try {
      const url = await downloadMaterial(materialId);
      window.open(url, '_blank', 'noopener');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faylni ochib bo\'lmadi.');
    }
  };

  if (isLoading) {
    return (
      <div className="py-20 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-lg mx-auto py-16 space-y-4 text-center">
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold inline-flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error ?? 'Guruh topilmadi.'}
        </div>
        <div>
          <button onClick={onBack} className="px-4 py-2 rounded-xl neu-raised-sm active:neu-inset-sm dark:bg-gray-800 dark:border dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-white/90 transition-shadow">
            Orqaga
          </button>
        </div>
      </div>
    );
  }

  const subject = getSubjectInfo(data.group.subjectId);
  const attendanceValue =
    data.attendance.heldCount > 0
      ? `${data.attendance.attendedCount}/${data.attendance.heldCount} darsga qatnashdingiz`
      : 'Hali dars o\'tkazilmagan';

  const paymentValue = data.payment
    ? data.payment.status === 'active'
      ? `${data.payment.paidAt ? formatMonth(data.payment.paidAt) : 'To\'langan'} ✅`
      : data.payment.status === 'expired'
        ? 'Muddati tugagan ⚠️'
        : 'Bekor qilingan'
    : "To'lov qayd etilmagan";

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl neu-raised-sm active:neu-inset-sm dark:bg-gray-800 dark:border dark:border-gray-800 text-xs font-bold text-gray-800 dark:text-white/90 hover:text-brand-500 dark:hover:border-brand-500 transition-shadow"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Kurslarga qaytish
      </button>

      {/* Deadline strip — the first thing a student needs to see. */}
      {data.upcomingDeadlines.length > 0 && (
        <div className="rounded-[20px] border border-amber-200 bg-amber-50 p-4 space-y-2 dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Yaqinlashayotgan muddatlar
          </p>
          <div className="flex flex-wrap gap-2">
            {data.upcomingDeadlines.map((d) => (
              <span
                key={d.homeworkId}
                className="text-[11px] font-bold px-3 py-1.5 rounded-full bg-amber-100 text-amber-900 dark:bg-white/[0.03] dark:text-amber-300"
              >
                {d.title} — {d.daysLeft === 0 ? 'bugun tugaydi' : `${d.daysLeft} kun qoldi`}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="neu-raised dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[28px] overflow-hidden">
        <div
          className="h-24 bg-cover bg-center"
          style={{
            backgroundImage: data.group.coverImageUrl ? `url(${data.group.coverImageUrl})` : undefined,
            backgroundColor: subject?.color ?? '#2563EB',
          }}
        />
        <div className="p-5 space-y-1.5">
          <span
            className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-white inline-block"
            style={{ backgroundColor: subject?.color ?? '#2563EB' }}
          >
            {subject?.name ?? data.group.subjectId}
          </span>
          <h2 className="text-lg font-black text-gray-800 dark:text-white/90">{data.group.name}</h2>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 space-y-0.5">
            {data.group.teacherName && (
              <p className="flex items-center gap-1.5">
                <User className="w-3 h-3 shrink-0" /> O'qituvchi: {data.group.teacherName}
              </p>
            )}
            <p className="flex items-center gap-1.5">
              <Users className="w-3 h-3 shrink-0" /> {data.group.studentCount} o'quvchi
            </p>
            {data.group.centerName && <p className="text-gray-500 dark:text-gray-500">{data.group.centerName}</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          icon={<CalendarClock className="w-3.5 h-3.5" />}
          label="Keyingi dars"
          value={data.nextSession ? formatWeekdayTime(data.nextSession.scheduledAt) : 'Rejalashtirilmagan'}
          hint={data.nextSession ? formatDayMonth(data.nextSession.scheduledAt) : undefined}
        />
        <StatCard icon={<CheckCircle2 className="w-3.5 h-3.5" />} label="Davomat" value={attendanceValue} />
        <StatCard
          icon={<CreditCard className="w-3.5 h-3.5" />}
          label="To'lov"
          value={paymentValue}
          hint={
            data.payment
              ? [formatSum(data.payment.amountPaid), data.payment.expiresAt ? `${formatDayMonth(data.payment.expiresAt)}gacha` : null]
                  .filter(Boolean)
                  .join(' · ') || undefined
              : undefined
          }
        />
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-extrabold text-gray-800 dark:text-white/90 flex items-center gap-1.5">
          <Megaphone className="w-4 h-4 text-brand-500 dark:text-brand-400" /> E'lonlar
        </h3>
        {data.announcements.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400 italic">Hozircha e'lon yo'q.</p>
        ) : (
          <div className="space-y-2">
            {data.announcements.map((a) => (
              <div key={a.id} className="neu-raised-sm dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[18px] p-4">
                <p className="text-sm text-gray-800 dark:text-white/90 whitespace-pre-wrap">{a.body}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                  {a.authorName ?? "O'qituvchi"} · {formatDayMonth(a.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-extrabold text-gray-800 dark:text-white/90 flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-brand-500 dark:text-brand-400" /> Materiallar
        </h3>
        {data.materials.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400 italic">Hozircha material yo'q.</p>
        ) : (
          <div className="space-y-2">
            {data.materials.map((m) => (
              <div key={m.id} className="neu-raised-sm dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[18px] p-4 flex items-center gap-3">
                <FileText className="w-4 h-4 text-brand-500 dark:text-brand-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-800 dark:text-white/90 truncate">{m.title}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    {m.uploadedByName ?? "O'qituvchi"} · {formatDayMonth(m.createdAt)}
                  </p>
                </div>
                <button
                  onClick={() => handleDownload(m.id)}
                  className="px-3 py-1.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 neu-primary-shadow text-white text-[11px] font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" /> Yuklab olish
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-extrabold text-gray-800 dark:text-white/90 flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-brand-500 dark:text-brand-400" /> Uy vazifalari — natijangiz va sinf o'rtachasi
        </h3>
        {data.homework.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400 italic">Bu guruhga hali uy vazifasi berilmagan.</p>
        ) : (
          <div className="space-y-2">
            {data.homework.map((h) => (
              <div key={h.id} className="neu-raised-sm dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[18px] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-gray-800 dark:text-white/90">{h.title}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{formatDayMonth(h.visibleUntil)}gacha</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="neu-inset-sm rounded-xl px-3 py-2 dark:bg-transparent">
                    <p className="font-bold text-gray-500 dark:text-gray-400">Sizning natijangiz</p>
                    <p className="text-sm font-extrabold text-brand-500 dark:text-brand-400">
                      {h.myScorePercent === null ? 'Bajarilmagan' : `${h.myScorePercent}%`}
                    </p>
                  </div>
                  <div className="neu-inset-sm rounded-xl px-3 py-2 dark:bg-transparent">
                    <p className="font-bold text-gray-500 dark:text-gray-400">Sinf o'rtachasi</p>
                    <p className="text-sm font-extrabold text-gray-800 dark:text-white/90">
                      {h.classAveragePercent === null ? '—' : `${h.classAveragePercent}%`}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {h.completedCount} / {h.assignedCount} o'quvchi bajardi
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
