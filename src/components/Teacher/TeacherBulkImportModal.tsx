import React, { useRef, useState } from 'react';
import { Upload, Download, X, AlertCircle, CheckCircle } from 'lucide-react';
import { api, ApiError } from '../../lib/api';

interface BulkImportResult {
  successful: number;
  failed: number;
  errors: Array<{ row: number; reason: string; phone?: string }>;
}

interface TeacherBulkImportModalProps {
  groupId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const TeacherBulkImportModal: React.FC<TeacherBulkImportModalProps> = ({
  groupId,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<BulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const downloadTemplate = () => {
    const csv = 'phone_number,first_name,last_name\n900000001,Ali,Example\n900000002,Vali,Example';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'students_template.csv';
    link.click();
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('csv', file);

      const data = await api.post<BulkImportResult>(`/api/b2b/groups/${groupId}/students/bulk-import`, formData);
      setResult(data);
      if (onSuccess && data.successful > 0) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof ApiError ? getErrorMessage(err.code) : err instanceof Error ? err.message : 'Noma\'lum xato');
    } finally {
      setIsLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto dark:bg-white/[0.03]">
        <div className="sticky top-0 bg-white border-b border-gray-200 dark:border-gray-800 p-6 flex items-center justify-between dark:bg-white/[0.03]">
          <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">O'quvchilarni massiv import qilish</h2>
          <button disabled={isLoading} onClick={onClose} className="p-1 hover:bg-gray-50 rounded-lg transition-colors disabled:opacity-50">
            <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {!result ? (
            <>
              <div className="space-y-3">
                <p className="text-sm text-gray-500 dark:text-gray-400">CSV fayl orqali ko'plab o'quvchini tezda qo'shing.</p>
                <button
                  onClick={downloadTemplate}
                  className="w-full px-4 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-800 dark:text-white/90 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" /> CSV shablonini yuklab olish
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" /> {error}
                </div>
              )}

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl p-8 text-center cursor-pointer hover:bg-white transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileSelect}
                  disabled={isLoading}
                  className="hidden"
                />
                <Upload className="w-8 h-8 text-gray-500 dark:text-gray-400 mx-auto mb-3" />
                <p className="text-sm font-bold text-gray-800 dark:text-white/90">CSV faylni shu yerga tashlang</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">yoki bosib olib tanlang</p>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">
                <strong>Format:</strong> phone_number,first_name,last_name
                <br />
                <strong>Misol:</strong> 900000001,Ali,Example
              </p>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="font-bold text-emerald-900">{result.successful} ta o'quvchi qo'shildi</p>
                  {result.failed > 0 && <p className="text-sm text-emerald-800">{result.failed} ta xato</p>}
                </div>
              </div>

              {result.errors.length > 0 && (
                <div className="space-y-2">
                  <p className="font-bold text-gray-800 dark:text-white/90 text-sm">Xatolar:</p>
                  <div className="max-h-48 overflow-y-auto space-y-1 bg-rose-50 p-3 rounded-lg">
                    {result.errors.map((err, i) => (
                      <div key={i} className="text-xs text-rose-800">
                        <span className="font-bold">Satr {err.row}:</span> {getErrorMessage(err.reason)} {err.phone && `(${err.phone})`}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                onClick={onClose}
                className="w-full px-4 py-2.5 rounded-xl bg-brand-700 dark:bg-brand-700 hover:bg-gray-800 text-white text-sm font-bold transition-colors"
              >
                Yopish
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function getErrorMessage(reason: string): string {
  const messages: Record<string, string> = {
    missing_phone: 'Telefon raqami yo\'q',
    missing_phone_number: 'Telefon raqami yo\'q',
    invalid_phone_format: 'Noto\'g\'ri telefon formati',
    duplicate_in_csv: 'CSV fayldagi dublikat',
    already_in_group: 'O\'quvchi allaqachon guruhda',
    student_in_another_center: 'O\'quvchi boshqa markazga biriktirilgan',
    profile_is_not_student: 'Bu telefon o\'qituvchi yoki administrator profiliga tegishli',
    tier_limit_exceeded: 'Markazning o\'quvchi limiti tugagan',
    bulk_upload_not_available: 'Joriy paketda CSV import mavjud emas',
    insert_error: 'Qo\'shib bo\'lmadi',
  };
  return messages[reason] || reason;
}
