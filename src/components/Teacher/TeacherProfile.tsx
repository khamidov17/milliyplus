import React, { useState } from 'react';
import { useApp } from '../../context/useApp';
import { Avatar } from '../Avatar';
import { Edit, LogOut, Phone, Send, Building2, ShieldCheck, AlertCircle } from 'lucide-react';

/**
 * Teacher/center_admin account page — the B2B side had no destination at
 * all for the sidebar's profile card (clicking it set activeTab='profile',
 * which no B2B component ever rendered, so the click looked like it did
 * nothing). Deliberately compact: just the account info a teacher actually
 * needs to see/edit, not a port of the B2C Profile page's stats/bookmarks/
 * achievements tabs, none of which apply here.
 */
export const TeacherProfile: React.FC = () => {
  const { telegramUser, updateUserProfile, logoutTelegram, userRole } = useApp();

  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(telegramUser?.name ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!telegramUser) return null;

  const handleStartEdit = () => {
    setEditName(telegramUser.name);
    setSaveError(null);
    setIsEditingName(true);
  };

  const handleSaveName = async () => {
    if (!editName.trim()) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await updateUserProfile({ name: editName.trim() });
      setIsEditingName(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Ismni saqlab bo'lmadi.");
    } finally {
      setIsSaving(false);
    }
  };

  const roleLabel = userRole === 'superadmin' ? 'Superadmin' : userRole === 'center_admin' ? 'Markaz administratori' : "O'qituvchi";

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in pb-16">
      <div className="bg-white dark:bg-gray-900 rounded-3xl p-6 sm:p-8 border border-gray-200 dark:border-gray-800 shadow-md flex flex-col sm:flex-row items-center gap-5">
        <Avatar
          src={telegramUser.avatar}
          emoji={telegramUser.avatarEmoji}
          name={telegramUser.name}
          className="w-20 h-20 rounded-3xl object-cover border-4 border-brand-500 dark:border-brand-500 shadow-lg text-xl shrink-0"
        />
        <div className="flex-1 text-center sm:text-left space-y-1">
          {isEditingName ? (
            <div className="space-y-2">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                autoFocus
                className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-sm font-bold text-gray-800 dark:text-white/90 outline-none focus:border-brand-500"
              />
              {saveError && (
                <p className="text-[11px] text-rose-700 font-semibold flex items-center gap-1 justify-center sm:justify-start">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {saveError}
                </p>
              )}
              <div className="flex items-center gap-2 justify-center sm:justify-start">
                <button
                  onClick={handleSaveName}
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-brand-500 dark:bg-brand-500 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSaving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
                <button
                  onClick={() => setIsEditingName(false)}
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-xs font-bold disabled:opacity-50"
                >
                  Bekor qilish
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <h2 className="text-2xl font-black text-gray-800 dark:text-white/90">{telegramUser.name}</h2>
              <button
                onClick={handleStartEdit}
                className="p-1.5 rounded-lg text-gray-500 dark:text-gray-400 hover:text-brand-500 hover:bg-gray-50 transition-colors"
                title="Ismni tahrirlash"
              >
                <Edit className="w-4 h-4" />
              </button>
            </div>
          )}
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-500 dark:text-brand-400 text-xs font-bold uppercase">
            {roleLabel}
          </span>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
        <h3 className="text-sm font-extrabold text-gray-800 dark:text-white/90">Hisob ma'lumotlari</h3>

        <div className="flex items-center gap-3 text-sm">
          <Phone className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />
          <span className="text-gray-800 dark:text-white/90 font-mono">{telegramUser.phoneNumber || '—'}</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Send className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />
          <span className="text-gray-800 dark:text-white/90">{telegramUser.telegramUsername || 'Telegram nomi o\'rnatilmagan'}</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <Building2 className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />
          <span className="text-gray-800 dark:text-white/90">{telegramUser.centerName || '—'}</span>
        </div>
        {telegramUser.teachingSubject && (
          <div className="flex items-center gap-3 text-sm">
            <ShieldCheck className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />
            <span className="text-gray-800 dark:text-white/90 capitalize">{telegramUser.teachingSubject.replace(/_/g, ' ')}</span>
          </div>
        )}
      </div>

      <button
        onClick={logoutTelegram}
        className="w-full py-3 px-6 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-error-700 dark:text-error-500 font-bold text-sm hover:bg-rose-50 hover:border-rose-200 transition-colors flex items-center justify-center gap-2"
      >
        <LogOut className="w-4 h-4" />
        Hisobdan chiqish
      </button>
    </div>
  );
};
