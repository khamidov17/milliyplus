import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Plus, Check, Loader2, AlertCircle, CalendarX2, CalendarCheck2, Pencil } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { B2BGroupStudent, ClassSession } from '../../types';

interface TeacherAttendanceTrackingProps {
  groupId: string;
  students: B2BGroupStudent[];
}

/** `<input type="datetime-local">` wants local wall-clock time, not the ISO/UTC string the API returns. */
function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatSessionDate(iso: string): string {
  return new Date(iso).toLocaleString('uz-UZ', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const TeacherAttendanceTracking: React.FC<TeacherAttendanceTrackingProps> = ({ groupId, students }) => {
  const { loadGroupSessions, createGroupSession, updateGroupSession, loadSessionAttendance, saveSessionAttendance } = useApp();

  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newSessionTime, setNewSessionTime] = useState('');
  const [isScheduling, setIsScheduling] = useState(false);

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTime, setEditTime] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [attendance, setAttendance] = useState<Record<string, boolean>>({});
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);
  const [isSavingAttendance, setIsSavingAttendance] = useState(false);

  const refreshSessions = useCallback(
    async (preferSessionId?: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const items = await loadGroupSessions(groupId);
        setSessions(items);
        setSelectedSessionId((current) => preferSessionId ?? current ?? items[0]?.id ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Darslarni yuklab bo\'lmadi.');
      } finally {
        setIsLoading(false);
      }
    },
    [groupId, loadGroupSessions]
  );

  useEffect(() => {
    setSelectedSessionId(null);
    setSessions([]);
    refreshSessions();
  }, [groupId, refreshSessions]);

  // Pull the marks already saved for the selected session so opening a
  // session shows what was recorded last time instead of resetting everyone
  // to "kelmadi".
  useEffect(() => {
    if (!selectedSessionId) {
      setAttendance({});
      return;
    }
    let cancelled = false;
    setIsLoadingAttendance(true);
    loadSessionAttendance(groupId, selectedSessionId)
      .then((saved) => {
        if (cancelled) return;
        const next: Record<string, boolean> = {};
        students.forEach((s) => {
          next[s.id] = Boolean(saved[s.id]);
        });
        setAttendance(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Davomatni yuklab bo\'lmadi.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAttendance(false);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, selectedSessionId, students, loadSessionAttendance]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTime) return;
    setIsScheduling(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createGroupSession(groupId, new Date(newSessionTime).toISOString());
      setNewSessionTime('');
      await refreshSessions(created.id);
      setNotice('Dars rejaga qo\'shildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Darsni rejalashtirib bo\'lmadi.');
    } finally {
      setIsScheduling(false);
    }
  };

  const handleSaveEdit = async (sessionId: string) => {
    if (!editTime) return;
    setIsSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      await updateGroupSession(groupId, sessionId, { scheduledAt: new Date(editTime).toISOString() });
      setEditingSessionId(null);
      await refreshSessions(sessionId);
      setNotice('Dars vaqti o\'zgartirildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dars vaqtini o\'zgartirib bo\'lmadi.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleCancel = async (session: ClassSession) => {
    setError(null);
    setNotice(null);
    try {
      await updateGroupSession(groupId, session.id, { cancelled: !session.cancelledAt });
      await refreshSessions(session.id);
      setNotice(session.cancelledAt ? 'Dars qayta tiklandi.' : 'Dars bekor qilindi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Darsni o\'zgartirib bo\'lmadi.');
    }
  };

  const handleSaveAttendance = async () => {
    if (!selectedSessionId) return;
    setIsSavingAttendance(true);
    setError(null);
    setNotice(null);
    try {
      await saveSessionAttendance(groupId, selectedSessionId, attendance);
      await refreshSessions(selectedSessionId);
      setNotice('Davomat saqlandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Davomatni saqlab bo\'lmadi.');
    } finally {
      setIsSavingAttendance(false);
    }
  };

  const selectedSession = sessions.find((s) => s.id === selectedSessionId) ?? null;
  const presentCount = students.filter((s) => attendance[s.id]).length;

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-base text-gray-800 dark:text-white/90">Dars jadvali va davomat</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">Dars vaqtini belgilang, keyin o'quvchilarni belgilab davomatni saqlang.</p>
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

      <form onSubmit={handleSchedule} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
        <label className="block text-xs font-bold text-gray-800 dark:text-white/90">Yangi dars qo'shish</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="datetime-local"
            value={newSessionTime}
            onChange={(e) => setNewSessionTime(e.target.value)}
            disabled={isScheduling}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm text-gray-800 dark:text-white/90 disabled:opacity-50 dark:bg-white/[0.03]"
          />
          <button
            type="submit"
            disabled={isScheduling || !newSessionTime}
            className="px-4 py-2 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            {isScheduling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Darsni rejaga qo'shish
          </button>
        </div>
      </form>

      {isLoading ? (
        <div className="py-8 text-center">
          <Loader2 className="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
        </div>
      ) : sessions.length === 0 ? (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">Hali dars rejalashtirilmagan.</p>
      ) : (
        <div className="space-y-2">
          {sessions.map((session) => {
            const isSelected = session.id === selectedSessionId;
            return (
              <div
                key={session.id}
                className={`rounded-2xl border p-3 ${
                  isSelected ? 'bg-white dark:bg-gray-900 border-brand-500 dark:border-brand-500' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-800'
                }`}
              >
                {editingSessionId === session.id ? (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="datetime-local"
                      value={editTime}
                      onChange={(e) => setEditTime(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
                    />
                    <button
                      onClick={() => handleSaveEdit(session.id)}
                      disabled={isSavingEdit}
                      className="px-3 py-2 rounded-xl bg-brand-500 dark:bg-brand-500 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Saqlash
                    </button>
                    <button
                      onClick={() => setEditingSessionId(null)}
                      className="px-3 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold"
                    >
                      Bekor qilish
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 justify-between">
                    <button onClick={() => setSelectedSessionId(session.id)} className="flex items-center gap-2 text-left">
                      <Calendar className="w-4 h-4 text-brand-500 dark:text-brand-400 shrink-0" />
                      <span className="text-sm font-bold text-gray-800 dark:text-white/90">{formatSessionDate(session.scheduledAt)}</span>
                      {session.cancelledAt && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">Bekor qilingan</span>
                      )}
                      {!session.cancelledAt && session.heldAt && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">O'tkazilgan</span>
                      )}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setEditingSessionId(session.id);
                          setEditTime(toLocalInputValue(session.scheduledAt));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 dark:border-gray-800 text-[11px] font-bold text-gray-800 dark:text-white/90 flex items-center gap-1 dark:bg-white/[0.03]"
                      >
                        <Pencil className="w-3 h-3" /> Vaqtni o'zgartirish
                      </button>
                      <button
                        onClick={() => handleToggleCancel(session)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-gray-200 dark:border-gray-800 text-[11px] font-bold text-gray-800 dark:text-white/90 flex items-center gap-1 dark:bg-white/[0.03]"
                      >
                        {session.cancelledAt ? (
                          <>
                            <CalendarCheck2 className="w-3 h-3" /> Qayta tiklash
                          </>
                        ) : (
                          <>
                            <CalendarX2 className="w-3 h-3" /> Bekor qilish
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedSession && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3">
            <div>
              <h4 className="font-bold text-sm text-gray-800 dark:text-white/90">Davomat</h4>
              <p className="text-xs text-gray-500 dark:text-gray-400">{formatSessionDate(selectedSession.scheduledAt)}</p>
            </div>
            <p className="text-xs font-bold text-brand-500 dark:text-brand-400">
              {presentCount} / {students.length} keldi
            </p>
          </div>

          {isLoadingAttendance ? (
            <div className="py-6 text-center">
              <Loader2 className="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
            </div>
          ) : students.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 italic">Bu guruhda o'quvchilar yo'q.</p>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {students.map((student) => {
                const present = Boolean(attendance[student.id]);
                return (
                  <button
                    key={student.id}
                    onClick={() => setAttendance((prev) => ({ ...prev, [student.id]: !prev[student.id] }))}
                    disabled={Boolean(selectedSession.cancelledAt) || isSavingAttendance}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                      present ? 'bg-emerald-50 border-emerald-200' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-800'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                        present ? 'bg-emerald-500 border-emerald-500' : 'border-gray-200 dark:border-gray-800 bg-white'
                      }`}
                    >
                      {present && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="text-sm font-semibold text-gray-800 dark:text-white/90 flex-1 text-left">{student.name}</span>
                    <span className={`text-[11px] font-bold ${present ? 'text-emerald-700' : 'text-gray-500 dark:text-gray-400'}`}>
                      {present ? 'Keldi' : 'Kelmadi'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            onClick={handleSaveAttendance}
            disabled={isSavingAttendance || students.length === 0 || Boolean(selectedSession.cancelledAt)}
            className="w-full px-4 py-2.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isSavingAttendance ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Davomatni saqlash
          </button>
          {selectedSession.cancelledAt && (
            <p className="text-xs font-semibold text-rose-700 text-center">Bekor qilingan dars uchun davomat belgilab bo'lmaydi. Avval darsni qayta tiklang.</p>
          )}
        </div>
      )}
    </div>
  );
};
