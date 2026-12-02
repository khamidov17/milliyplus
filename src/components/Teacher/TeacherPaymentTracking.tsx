import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Check, Loader2, AlertCircle, XCircle } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { B2BGroupStudent, GroupSubscription } from '../../types';

interface TeacherPaymentTrackingProps {
  groupId: string;
  students: B2BGroupStudent[];
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatSum(amount: number | null): string {
  if (amount == null) return '—';
  return `${amount.toLocaleString('uz-UZ')} so'm`;
}

/** One month from today, as the yyyy-mm-dd a `<input type="date">` expects. */
function defaultExpiry(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export const TeacherPaymentTracking: React.FC<TeacherPaymentTrackingProps> = ({ groupId, students }) => {
  const { loadGroupSubscriptions, recordGroupPayment, updateGroupSubscription } = useApp();

  const [subscriptions, setSubscriptions] = useState<GroupSubscription[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [payingStudentId, setPayingStudentId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [expiresAt, setExpiresAt] = useState(defaultExpiry());
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setSubscriptions(await loadGroupSubscriptions(groupId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'To\'lovlarni yuklab bo\'lmadi.');
    } finally {
      setIsLoading(false);
    }
  }, [groupId, loadGroupSubscriptions]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The list is ordered newest-first by the API, so the first hit per student
  // is their current record.
  const latestFor = (studentId: string) => subscriptions.find((s) => s.studentId === studentId) ?? null;

  const openPayForm = (studentId: string) => {
    setPayingStudentId(studentId);
    setAmount('');
    setExpiresAt(defaultExpiry());
    setNotes('');
    setError(null);
    setNotice(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingStudentId) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const parsedAmount = amount.trim() === '' ? null : Number(amount);
      if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
        setError('To\'lov summasi noto\'g\'ri.');
        setIsSaving(false);
        return;
      }
      await recordGroupPayment(groupId, {
        studentId: payingStudentId,
        amountPaid: parsedAmount,
        // A date input gives a bare yyyy-mm-dd; the column is timestamptz.
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
        notes: notes.trim() || null,
      });
      setPayingStudentId(null);
      await refresh();
      setNotice('To\'lov qayd etildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'To\'lovni saqlab bo\'lmadi.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkExpired = async (sub: GroupSubscription) => {
    setError(null);
    setNotice(null);
    try {
      await updateGroupSubscription(sub.studentId, sub.id, { status: 'expired' });
      await refresh();
      setNotice('To\'lov muddati tugagan deb belgilandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'To\'lovni yangilab bo\'lmadi.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-base text-gray-800 dark:text-white/90">To'lovlar</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">Har bir o'quvchining to'lovini qayd eting va amal qilish muddatini belgilang.</p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}

      {isLoading ? (
        <div className="py-8 text-center">
          <Loader2 className="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
        </div>
      ) : students.length === 0 ? (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">Bu guruhda o'quvchilar yo'q.</p>
      ) : (
        <div className="space-y-2">
          {students.map((student) => {
            const sub = latestFor(student.id);
            const isPaid = sub?.status === 'active';
            return (
              <div key={student.id} className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-gray-800 dark:text-white/90">{student.name}</p>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      {sub
                        ? `${formatSum(sub.amountPaid)} · to'langan: ${formatDate(sub.paidAt)} · amal qiladi: ${formatDate(sub.expiresAt)}`
                        : 'To\'lov qayd etilmagan'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                        isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isPaid ? "To'langan" : sub?.status === 'expired' ? 'Muddati tugagan' : "To'lanmagan"}
                    </span>
                    <button
                      onClick={() => openPayForm(student.id)}
                      className="px-3 py-1.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <CreditCard className="w-3.5 h-3.5" /> To'lovni qayd etish
                    </button>
                    {sub && isPaid && (
                      <button
                        onClick={() => handleMarkExpired(sub)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 dark:border-gray-800 text-[11px] font-bold text-gray-800 dark:text-white/90 flex items-center gap-1.5 dark:bg-white/[0.03]"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Muddati tugadi
                      </button>
                    )}
                  </div>
                </div>

                {payingStudentId === student.id && (
                  <form onSubmit={handleRecordPayment} className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="text-[11px] font-bold text-gray-800 dark:text-white/90">
                        To'lov summasi (so'm)
                        <input
                          type="number"
                          min="0"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          placeholder="masalan, 400000"
                          className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm font-medium text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
                        />
                      </label>
                      <label className="text-[11px] font-bold text-gray-800 dark:text-white/90">
                        Qaysi sanagacha amal qiladi
                        <input
                          type="date"
                          value={expiresAt}
                          onChange={(e) => setExpiresAt(e.target.value)}
                          className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm font-medium text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
                        />
                      </label>
                    </div>
                    <label className="block text-[11px] font-bold text-gray-800 dark:text-white/90">
                      Izoh (ixtiyoriy)
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="masalan, naqd pul"
                        className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm font-medium text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="px-4 py-2 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Saqlash
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayingStudentId(null)}
                        className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold"
                      >
                        Bekor qilish
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
