import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, Loader2, AlertCircle, X } from 'lucide-react';
import { useApp } from '../context/useApp';
import { Avatar } from './Avatar';

interface AvatarOnboardingModalProps {
  isOpen: boolean;
  onDone: () => void;
}

const MALE_AVATARS = ['🐯', '🦁', '🐺', '🦅', '🦈', '🐻', '🐲', '🦍'];
const FEMALE_AVATARS = ['🐱', '🐰', '🦋', '🐼', '🦉', '🦄', '🦢', '🐨'];

/**
 * First-login gender + cartoon-avatar picker, shown before the subject
 * picker (see App.tsx's onboarding sequencing). Gender only curates which
 * emoji set is offered — it isn't shown or used anywhere else. A student
 * can instead keep their real Telegram photo (if they have one) or upload
 * their own image.
 */
export const AvatarOnboardingModal: React.FC<AvatarOnboardingModalProps> = ({ isOpen, onDone }) => {
  const { telegramUser, completeAvatarOnboarding, uploadAvatarOnboarding } = useApp();
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handlePickEmoji = async (emoji: string) => {
    if (!gender || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await completeAvatarOnboarding(gender, emoji);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlab bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeepTelegramPhoto = async () => {
    if (!gender || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await completeAvatarOnboarding(gender, null);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saqlab bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpload = async (file: File) => {
    if (!gender || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await uploadAvatarOnboarding(gender, file);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Yuklab bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsSaving(false);
    }
  };

  const avatarOptions = gender === 'male' ? MALE_AVATARS : gender === 'female' ? FEMALE_AVATARS : [];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-800 dark:bg-gray-700/50 backdrop-blur-xs p-4 animate-fade-in">
      <div className="neu-modal dark:bg-gray-900 dark:border dark:border-gray-800 w-full max-w-lg rounded-[28px] overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-6 dark:bg-gradient-to-r dark:from-gray-800 dark:to-gray-900 dark:border-b dark:border-gray-800 flex items-start justify-between">
          <div className="flex-1">
            <div className="text-xs font-bold text-brand-500 dark:text-brand-400 uppercase tracking-wider mb-2">1/2 — Avatar tanlash</div>
            <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">Profilingiz uchun avatar tanlang</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Bu keyinroq Profil sozlamalaridan o'zgartirilishi mumkin.</p>
          </div>
          <button
            onClick={onDone}
            className="ml-4 p-2 rounded-xl neu-raised-sm active:neu-inset-sm dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-800 transition-shadow flex items-center gap-1"
            title="Keyinroq"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {!gender ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setGender('male')}
                className="p-6 rounded-[24px] neu-raised-sm active:neu-inset-sm hover:outline-2 hover:outline-brand-500/50 hover:outline-offset-[-2px] dark:border-2 dark:border-gray-800 dark:hover:border-brand-500 dark:bg-gray-800/60 transition-all text-center font-bold text-gray-800 dark:text-white/90"
              >
                <span className="text-3xl block mb-2">🙋‍♂️</span>
                O'g'il bola
              </button>
              <button
                onClick={() => setGender('female')}
                className="p-6 rounded-[24px] neu-raised-sm active:neu-inset-sm hover:outline-2 hover:outline-brand-500/50 hover:outline-offset-[-2px] dark:border-2 dark:border-gray-800 dark:hover:border-brand-500 dark:bg-gray-800/60 transition-all text-center font-bold text-gray-800 dark:text-white/90"
              >
                <span className="text-3xl block mb-2">🙋‍♀️</span>
                Qiz bola
              </button>
            </div>
          ) : (
            <>
              <button onClick={() => setGender(null)} className="text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-gray-800">
                ← Orqaga
              </button>

              <div className="grid grid-cols-4 gap-3">
                {avatarOptions.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => handlePickEmoji(emoji)}
                    disabled={isSaving}
                    className="aspect-square rounded-[18px] neu-raised-sm active:neu-inset-sm hover:outline-2 hover:outline-brand-500/50 hover:outline-offset-[-2px] dark:border-2 dark:border-gray-800 dark:hover:border-brand-500 dark:bg-gray-800/60 transition-all flex items-center justify-center text-3xl disabled:opacity-50"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <div className="pt-3 dark:border-t dark:border-gray-800 space-y-3">
                {telegramUser?.avatar && (
                  <button
                    onClick={handleKeepTelegramPhoto}
                    disabled={isSaving}
                    className="w-full flex items-center gap-3 p-3 rounded-[16px] neu-raised-sm active:neu-inset-sm hover:outline-2 hover:outline-brand-500/50 hover:outline-offset-[-2px] dark:border dark:border-gray-800 dark:hover:border-brand-500 dark:bg-gray-800/60 transition-all disabled:opacity-50"
                  >
                    <Avatar src={telegramUser.avatar} name={telegramUser.name} className="w-9 h-9 rounded-xl object-cover shrink-0" />
                    <span className="text-sm font-bold text-gray-800 dark:text-white/90">Telegram rasmimni ishlataman</span>
                  </button>
                )}

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSaving}
                  className="w-full flex items-center gap-3 p-3 rounded-[16px] neu-raised-sm active:neu-inset-sm hover:outline-2 hover:outline-brand-500/50 hover:outline-offset-[-2px] dark:border dark:border-gray-800 dark:hover:border-brand-500 dark:bg-gray-800/60 transition-all disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-9 h-9 p-2 text-brand-500 dark:text-brand-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-500/15 text-brand-500 dark:text-brand-400 flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </span>
                  )}
                  <span className="text-sm font-bold text-gray-800 dark:text-white/90">O'z rasmimni yuklayman</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUpload(file);
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
