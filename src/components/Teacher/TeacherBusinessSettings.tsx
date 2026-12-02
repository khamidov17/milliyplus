import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/useApp';
import { UserPlus, AlertCircle, Loader2, Trash2, Lock, X } from 'lucide-react';
import { UserPhoneSearch } from '../UserPhoneSearch';

/**
 * center_admin-only team management (invite/promote/demote/revoke teachers).
 * Renders as a locked block for a plain teacher — same visual pattern as
 * B2C's Classroom/Lessons lock. A teacher's subject is display-only here;
 * it's assigned by the platform superadmin (SuperadminDashboard), never by
 * a center_admin.
 */
export const TeacherBusinessSettings: React.FC = () => {
  const { userRole, teachers, telegramUser, inviteTeacher, updateTeacherRole, removeTeacher, getSubjectInfo } = useApp();
  const isCenterAdmin = userRole === 'center_admin';

  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [telegramHandle, setTelegramHandle] = useState('');
  const [role, setRole] = useState<"teacher" | "center_admin">("teacher");
  const [isInviting, setIsInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pendingRoleChangeId, setPendingRoleChangeId] = useState<string | null>(null);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setError(null);
    setIsInviting(true);
    try {
      await inviteTeacher({ phoneNumber: phone.trim(), name: name.trim() || undefined, telegramUsername: telegramHandle.trim() || undefined, role });
      setPhone('');
      setName('');
      setTelegramHandle('');
      setRole('teacher');
      setIsInviteOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : `O'qituvchini taklif qilib bo'lmadi.`);
    } finally {
      setIsInviting(false);
    }
  };

  const handleToggleRole = async (id: string, currentRole: "teacher" | "center_admin") => {
    if (pendingRoleChangeId !== id) {
      setPendingRoleChangeId(id);
      return;
    }
    setError(null);
    setPendingId(id);
    try {
      await updateTeacherRole(id, currentRole === 'center_admin' ? 'teacher' : 'center_admin');
      setPendingRoleChangeId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `O'qituvchini yangilab bo'lmadi.`);
    } finally {
      setPendingId(null);
    }
  };

  const handleRemove = async (id: string) => {
    if (pendingRemoveId !== id) {
      setPendingRemoveId(id);
      setPendingRoleChangeId(null);
      return;
    }
    setError(null);
    setPendingId(id);
    try {
      await removeTeacher(id);
      setPendingRemoveId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `O'qituvchini o'chirib bo'lmadi.`);
    } finally {
      setPendingId(null);
    }
  };

  if (!isCenterAdmin) {
    return (
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-10 text-center space-y-2">
        <Lock className="w-8 h-8 text-gray-400 dark:text-gray-500 mx-auto" />
        <p className="text-sm font-bold text-gray-800 dark:text-white/90">Biznes sozlamalarini markaz administratori boshqaradi</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
          O'qituvchilarni taklif qilish uchun markazingiz administratoridan so'rang yoki buni o'zingiz boshqarishingiz kerak bo'lsa, sizni markaz administratoriga ko'tarishini so'rang.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div>
          <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">Biznes sozlamalari</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">O'qituvchilarni taklif qiling, markaz administratorlarini tayinlang/bekor qiling va ruxsatni bekor qiling.</p>
        </div>
        <button
          onClick={() => setIsInviteOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-brand-700 dark:bg-brand-700 hover:bg-gray-800 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs"
        >
          <UserPlus className="w-4 h-4" />
          <span>O'qituvchini taklif qilish</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl bg-blue-50 border border-blue-200">
        <div>
          <p className="text-xs font-bold text-blue-900 mb-1">Markaz administratori</p>
          <p className="text-[11px] text-blue-800">Barcha o'qituvchilar, guruhlar va o'quvchilarni boshqaradi. Raporti va o'rganuvchi kuzatuvini ko'radi.</p>
        </div>
        <div>
          <p className="text-xs font-bold text-blue-900 mb-1">O'qituvchi</p>
          <p className="text-[11px] text-blue-800">Faqat o'z guruhlarini boshqaradi va o'quvchi natijalarini ko'radi.</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 font-semibold bg-gray-50 dark:bg-gray-800">
              <th className="p-3 rounded-l-xl">Ism</th>
              <th className="p-3">Telefon / Telegram</th>
              <th className="p-3">Fan</th>
              <th className="p-3">Rol</th>
              <th className="p-3 rounded-r-xl text-right">Amallar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800/60">
            {teachers.map((t) => {
              const isSelf = Boolean(telegramUser?.phoneNumber) && t.phoneNumber === telegramUser?.phoneNumber;
              const isPending = pendingId === t.id;
              return (
                <tr key={t.id} className="hover:bg-gray-50/40 transition-colors">
                  <td className="p-3 font-bold text-gray-800 dark:text-white/90">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-brand-700 dark:bg-brand-700/10 text-brand-700 dark:text-brand-400 font-bold flex items-center justify-center text-xs">
                        {t.name[0]?.toUpperCase() ?? '?'}
                      </div>
                      <span>{t.name}</span>
                    </div>
                  </td>
                  <td className="p-3 text-gray-500 dark:text-gray-400">
                    <div className="font-mono text-[11px] text-gray-800 dark:text-white/90">{t.phoneNumber}</div>
                    <div className="text-[10px] text-[#0088cc] font-semibold">{t.telegramUsername}</div>
                  </td>
                  <td className="p-3 text-gray-800 dark:text-white/90">
                    {t.teachingSubject ? getSubjectInfo(t.teachingSubject).name : <span className="text-gray-400 dark:text-gray-500 italic">Belgilanmagan</span>}
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        t.role === 'center_admin' ? 'bg-indigo-100 text-indigo-900' : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {t.role === 'center_admin' ? 'Markaz administratori' : `O'qituvchi`}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => { setPendingRemoveId(null); handleToggleRole(t.id, t.role); }}
                      disabled={isPending || isSelf}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                        pendingRoleChangeId === t.id
                          ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                          : 'bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 hover:bg-gray-100 text-gray-800 dark:text-white/90'
                      } disabled:opacity-50`}
                      title={isSelf ? `O'z rolingizni o'zgartira olmaysiz` : pendingRoleChangeId === t.id ? 'Tasdiqlash uchun qayta bosing' : undefined}
                    >
                      {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin inline" /> : pendingRoleChangeId === t.id ? 'Tasdiqlash?' : `${t.role === 'center_admin' ? `O'qituvchi` : 'Administrator'} qilish`}
                    </button>
                    <button
                      onClick={() => handleRemove(t.id)}
                      disabled={isPending || isSelf}
                      className={`px-2 py-1 rounded-lg transition-colors disabled:opacity-50 ${
                        pendingRemoveId === t.id ? 'bg-rose-600 text-white hover:bg-rose-700' : 'text-rose-600 hover:bg-rose-50'
                      }`}
                      title={isSelf ? `O'zingizni o'chira olmaysiz` : pendingRemoveId === t.id ? 'Ruxsatni bekor qilishni tasdiqlang' : 'Ruxsatni bekor qilish'}
                    >
                      {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin inline" /> : pendingRemoveId === t.id ? <span className="text-[11px] font-bold">Tasdiqlash?</span> : <Trash2 className="w-4 h-4 inline" />}
                    </button>
                  </td>
                </tr>
              );
            })}
            {teachers.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-gray-400 dark:text-gray-500 italic">
                  Hozircha o'qituvchilar yo'q — yuqoridagi tugma orqali birinchisini taklif qiling.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isInviteOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[2px] dark:bg-slate-950/40">
          <div role="dialog" aria-modal="true" aria-labelledby="invite-teacher-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xl dark:border-gray-700 dark:bg-gray-900 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-4 border-b border-gray-200 pb-4 dark:border-gray-700">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-400/10 dark:text-brand-200"><UserPlus className="h-5 w-5" /></span>
                <div><h3 id="invite-teacher-title" className="font-serif text-lg font-bold text-gray-800 dark:text-white/90">O'qituvchini taklif qilish</h3><p className="mt-1 text-xs leading-5 text-gray-500 dark:text-gray-300">Mavjud hisob markazga bog'lanadi; yangi dublikat yaratilmaydi.</p></div>
              </div>
              <button type="button" onClick={() => setIsInviteOpen(false)} aria-label="Yopish" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"><X className="h-4 w-4" /></button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleInvite} className="space-y-4 text-xs">
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Telefon raqami (Majburiy)</label>
                <UserPhoneSearch
                  value={phone}
                  onChange={setPhone}
                  placeholder="+998 90 000 00 00 yoki ism bo'yicha qidiring"
                  onSelect={(user) => {
                    setPhone(user.phoneNumber ?? '');
                    if (user.name && user.name !== '.') setName(user.name);
                    if (user.telegramUsername) setTelegramHandle(user.telegramUsername);
                  }}
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">To'liq ism</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="masalan, Ustoz Feruzbek"
                  className="w-full rounded-xl border border-gray-300 bg-gray-50 p-2.5 text-gray-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-600 dark:bg-gray-800/70 dark:text-white/90"
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Telegram foydalanuvchi nomi (Ixtiyoriy)</label>
                <input
                  type="text"
                  value={telegramHandle}
                  onChange={(e) => setTelegramHandle(e.target.value)}
                  placeholder="@feruzbek_teacher"
                  className="w-full rounded-xl border border-gray-300 bg-gray-50 p-2.5 text-gray-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-600 dark:bg-gray-800/70 dark:text-white/90"
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Rol</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as "teacher" | "center_admin")}
                  className="w-full rounded-xl border border-gray-300 bg-gray-50 p-2.5 font-bold text-gray-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-600 dark:bg-gray-800/70 dark:text-white/90"
                >
                  <option value="teacher">O'qituvchi</option>
                  <option value="center_admin">Markaz administratori</option>
                </select>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-gray-200 pt-4 dark:border-gray-700 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setIsInviteOpen(false)} className="min-h-10 rounded-xl border border-gray-300 bg-white px-4 py-2 font-bold text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800/60 dark:text-gray-200">
                  Bekor qilish
                </button>
                <button type="submit" disabled={isInviting} className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2 font-bold text-white hover:bg-brand-700 disabled:opacity-60">
                  {isInviting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Taklif yuborish
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
