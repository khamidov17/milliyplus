import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Upload, Trash2, Download, Loader2, AlertCircle, Check } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { GroupMaterial } from '../../types';

interface TeacherGroupMaterialsProps {
  groupId: string;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const TeacherGroupMaterials: React.FC<TeacherGroupMaterialsProps> = ({ groupId }) => {
  const { loadGroupMaterials, uploadGroupMaterial, deleteGroupMaterial, downloadMaterial } = useApp();

  const [items, setItems] = useState<GroupMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setItems(await loadGroupMaterials(groupId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Materiallarni yuklab bo\'lmadi.');
    } finally {
      setIsLoading(false);
    }
  }, [groupId, loadGroupMaterials]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !file) return;
    setIsUploading(true);
    setError(null);
    setNotice(null);
    try {
      const created = await uploadGroupMaterial(groupId, title.trim(), file);
      setItems((prev) => [created, ...prev]);
      setTitle('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setNotice('Material yuklandi — o\'quvchilarga xabar yuborildi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Materialni yuklab bo\'lmadi.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownload = async (materialId: string) => {
    setError(null);
    try {
      const url = await downloadMaterial(materialId);
      window.open(url, '_blank', 'noopener');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faylni ochib bo\'lmadi.');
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
      await deleteGroupMaterial(groupId, id);
      setItems((prev) => prev.filter((m) => m.id !== id));
      setPendingDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Materialni o\'chirib bo\'lmadi.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="font-bold text-base text-gray-800 dark:text-white/90">Materiallar</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Dars materiallarini yuklang — PDF yoki Word fayli, 15 MB gacha. O'quvchilar ularni "Kurslaringiz" bo'limidan
          yuklab oladi.
        </p>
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

      <form onSubmit={handleUpload} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 space-y-2">
        <label className="block text-xs font-bold text-gray-800 dark:text-white/90">
          Material nomi
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="masalan: 5-dars konspekti"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white text-sm text-gray-800 dark:text-white/90 dark:bg-white/[0.03]"
          />
        </label>
        <label className="block text-xs font-bold text-gray-800 dark:text-white/90">
          Fayl (PDF, DOC, DOCX)
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 w-full text-xs text-gray-800 dark:text-white/90"
          />
        </label>
        <button
          type="submit"
          disabled={isUploading || !title.trim() || !file}
          className="px-4 py-2 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5"
        >
          {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          Materialni yuklash
        </button>
      </form>

      {isLoading ? (
        <div className="py-8 text-center">
          <Loader2 className="w-5 h-5 animate-spin text-gray-500 dark:text-gray-400 mx-auto" />
        </div>
      ) : items.length === 0 ? (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">Hali material yuklanmagan.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 flex items-center gap-3">
              <FileText className="w-4 h-4 text-brand-500 dark:text-brand-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-800 dark:text-white/90 truncate">{item.title}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {item.uploadedByName ?? "O'qituvchi"} · {formatDate(item.createdAt)}
                </p>
              </div>
              <button
                onClick={() => handleDownload(item.id)}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 dark:border-gray-800 text-[11px] font-bold text-gray-800 dark:text-white/90 flex items-center gap-1.5 dark:bg-white/[0.03]"
              >
                <Download className="w-3.5 h-3.5" /> Yuklab olish
              </button>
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
          ))}
        </div>
      )}
    </div>
  );
};
