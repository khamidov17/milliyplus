import React, { useState, useRef } from 'react';
import { Upload, X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; questionsCount?: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      const validTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
      if (validTypes.includes(selectedFile.type)) {
        setFile(selectedFile);
        setResult(null);
      } else {
        setResult({
          success: false,
          message: 'Faqat PDF va Word fayllar qabul qilinadi'
        });
      }
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append('document', file);

      // Shared API client attaches the in-memory bearer token and safely
      // refreshes it. Tokens are deliberately never read from localStorage.
      const res = await api.post<{ message: string; questionsCount: number }>('/api/upload-document', formData);

      setResult({
        success: true,
        message: res.message,
        questionsCount: res.questionsCount
      });
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1500);
    } catch (err: unknown) {
      setResult({
        success: false,
        message: (err as { message?: string } | null)?.message || 'Faylni yuklashda xato yuz berdi'
      });
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-900 rounded-3xl p-8 max-w-md w-full mx-4 border border-gray-200 dark:border-gray-800 shadow-xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-black text-gray-800 dark:text-white/90">Savollarni yuklash</h2>
          <button onClick={onClose} className="text-gray-500 dark:text-gray-400 hover:text-gray-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!result ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              PDF yoki Word fayldan savollarni avtomatik ravishda chiqarib olish
            </p>

            <div
              className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-8 text-center cursor-pointer hover:bg-gray-50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-8 h-8 text-brand-500 dark:text-brand-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-gray-800 dark:text-white/90">
                {file ? file.name : 'Faylni tanlash'}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">PDF yoki Word</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <button
              onClick={handleUpload}
              disabled={!file || isUploading}
              className="w-full py-3 px-4 rounded-2xl bg-brand-500 dark:bg-brand-500 text-white font-bold text-sm disabled:opacity-60 disabled:cursor-not-allowed hover:bg-brand-600 transition-colors flex items-center justify-center gap-2"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Yuklanimoqda...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" /> Yuklash
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-2xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800">
              {result.success ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-gray-800 dark:text-white/90 text-sm">{result.message}</p>
                    {result.questionsCount && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        {result.questionsCount} ta savol qo'shildi
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-gray-800 dark:text-white/90 text-sm">{result.message}</p>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={onClose}
              className="w-full py-3 px-4 rounded-2xl bg-brand-500 dark:bg-brand-500 text-white font-bold text-sm hover:bg-brand-600"
            >
              Yopish
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
