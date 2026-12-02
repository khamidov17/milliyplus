import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, Send, Trash2, Loader2, AlertCircle, Check } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { GroupAnnouncement } from '../../types';

interface TeacherGroupAnnouncementsProps {
  groupId: string;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('uz-UZ', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

export const TeacherGroupAnnouncements: React.FC<TeacherGroupAnnouncementsProps> = ({ groupId }) => {
  const { loadGroupAnnouncements, postGroupAnnouncement, deleteGroupAnnouncement } = useApp();

  const [items, setItems] = useState<GroupAnnouncement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setItems(await loadGroupAnnouncements(groupId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E\'lonlarni yuklab bo\'lmadi.');
    } finally {
      setIsLoading(false);
    }
  }, [groupId, loadGroupAnnouncements]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setIsPosting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await postGroupAnnouncement(groupId, body.trim());
      setItems((prev) => [created, ...prev]);
      setBody('');
      setNotice('E\'lon yuborildi — o\'quvchilarga bildirishnoma va Telegram xabari ketdi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E\'lonni yuborib bo\'lmadi.');
    } finally {
      setIsPosting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deleteGroupAnnouncement(groupId, id);
      setItems((prev) => prev.filter((a) => a.id !== id));
      setPendingDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'E\'lonni o\'chirib bo\'lmadi.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-base text-gray-800 dark:text-white/90">E'lonlar</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">Guruhdagi barcha o'quvchilarga xabar yuboring. Ular ilovada va Telegramda ko'radi.</p>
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

      <form onSubmit={handlePost} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
        <label className="block text-xs font-bold text-gray-800 dark:text-white/90">Yangi e'lon matni</label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="masalan: Ertangi dars soat 15:00 da bo'ladi, daftaringizni olib keling."
          className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-gray-500 dark:text-gray-400">{body.length} / 2000</span>
          <button
            type="submit"
            disabled={isPosting || !body.trim()}
            className="px-4 py-2 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
          >
            {isPosting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            E'lonni yuborish
          </button>
        </div>
      </form>

      {isLoading ? (
        <div className="py-8 text-center">
          <Loader2 className="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
        </div>
      ) : items.length === 0 ? (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">Hali e'lon yo'q.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3">
              <div className="flex items-start gap-2">
                <Megaphone className="w-4 h-4 text-brand-500 dark:text-brand-400 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm text-gray-800 dark:text-white/90 whitespace-pre-wrap">{item.body}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                    {item.authorName ?? "O'qituvchi"} · {formatDateTime(item.createdAt)}
                  </p>
                </div>
                <button
                  onClick={() => handleDelete(item.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                    pendingDeleteId === item.id ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  {pendingDeleteId === item.id ? 'Tasdiqlang' : "O'chirish"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
