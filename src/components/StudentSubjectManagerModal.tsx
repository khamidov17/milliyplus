import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/useApp';
import { SubjectId } from '../types';
import {
  X,
  Check,
  BookOpen,
  Sparkles,
  ShieldCheck,
  Plus,
  AlertCircle,
  Loader2
} from 'lucide-react';

interface StudentSubjectManagerModalProps {
  isOpen: boolean;
  /** Receives the set that was just persisted, so the parent does not re-post a stale one. */
  onClose: (saved?: SubjectId[]) => void | Promise<void>;
  requiredSelection?: boolean;
}

export const StudentSubjectManagerModal: React.FC<StudentSubjectManagerModalProps> = ({
  isOpen,
  onClose,
  requiredSelection = false,
}) => {
  const { userProfile, completeSubjectOnboarding, subjects, telegramUser } = useApp();
  // First-run onboarding starts empty. `profiles.enrolled_subjects` still
  // defaults to all seven server-side (migration 20260920120000 is written but
  // not applied), so seeding from the profile would open the required step with
  // everything pre-checked and enrol a student in seven subjects for pressing
  // "save". Managing subjects later correctly seeds from what they have.
  const seedSelection = (): SubjectId[] => (requiredSelection ? [] : userProfile.enrolledSubjects ?? []);
  const [selection, setSelection] = useState<SubjectId[]>(seedSelection);
  const [error, setError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);

  // Picking is local so the student can freely check and uncheck; nothing is
  // written until they confirm, and then it is one request for the whole set.
  // Seed only on open — a profile refresh mid-edit must not wipe their picks.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) setSelection(seedSelection());
    wasOpen.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userProfile.enrolledSubjects, requiredSelection]);

  if (!isOpen) return null;

  const enrolled = selection;

  const allSubjectsList = subjects;

  const handleToggle = (subjectId: SubjectId) => {
    if (isCompleting) return;
    setError(null);
    setSelection((current) => current.includes(subjectId) ? current.filter((id) => id !== subjectId) : [...current, subjectId]);
  };

  const handleDone = async () => {
    if (isCompleting) return;
    if (selection.length === 0) {
      setError("Kamida bitta fanni tanlang.");
      return;
    }
    if (!telegramUser) {
      setError("Fan sozlamalaringizni saqlash uchun Telegram orqali kiring.");
      return;
    }
    setError(null);
    setIsCompleting(true);
    try {
      await completeSubjectOnboarding(selection);
      await onClose(selection);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fanlarni saqlab bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsCompleting(false);
    }
  };

  const handleDismiss = () => {
    if (isCompleting) return;
    setSelection(userProfile.enrolledSubjects ?? []);
    void onClose();
  };

  // Portal straight to <body> — when opened from Profile.tsx (whose root is
  // wrapped in `animate-fade-in`, a transform-bearing class), a `position:
  // fixed` descendant like this modal ends up positioned relative to that
  // ancestor's box instead of the real viewport (CSS containing-block
  // rules), showing up off-screen/low on the page instead of centered. See
  // the identical fix in PracticeSetup.tsx's start-practice popup.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-800 dark:bg-gray-700/50 backdrop-blur-xs p-4 animate-fade-in">
      <div className="neu-modal dark:bg-gray-900 dark:border dark:border-gray-800 w-full max-w-2xl rounded-[28px] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-6 dark:bg-gradient-to-r dark:from-gray-800 dark:to-gray-900 dark:border-b dark:border-gray-800">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center space-x-2 text-brand-500 dark:text-brand-400 text-xs font-bold uppercase tracking-wider mb-1">
                <Sparkles className="w-4 h-4" />
                <span>{requiredSelection ? "2/2 — Fanlarni tanlash" : "Fanlar sozlamasi"}</span>
              </div>
              <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">Mening faol fanlarim</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Faqat Milliy sertifikat uchun o'qiyotgan fanlaringizni tanlang. Fanlarni istalgan vaqtda, natijalaringizni yo'qotmasdan qo'shishingiz yoki olib tashlashingiz mumkin.
              </p>
            </div>
            {!requiredSelection && <button
              onClick={handleDismiss}
              className="p-2 rounded-xl neu-raised-sm active:neu-inset-sm dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-800 transition-shadow flex items-center gap-1 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>}
          </div>
        </div>

        {!telegramUser && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Fan sozlamalaringizni saqlash uchun Telegram orqali kiring — aks holda o'zgarishlar saqlanmaydi.
          </div>
        )}

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Subjects List Grid */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {allSubjectsList.map((subject) => {
              const isSelected = enrolled.includes(subject.id as SubjectId);

              return (
                <div
                  key={subject.id}
                  role="checkbox"
                  tabIndex={0}
                  aria-checked={isSelected}
                  onClick={() => handleToggle(subject.id as SubjectId)}
                  onKeyDown={(event) => {
                    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); handleToggle(subject.id as SubjectId); }
                  }}
                  className={`p-4 rounded-[20px] transition-all cursor-pointer select-none flex flex-col justify-between focus-visible:outline-2 focus-visible:outline-brand-500 focus-visible:outline-offset-2 ${
                    isSelected
                      ? 'neu-inset-sm dark:bg-gray-900 dark:border dark:border-brand-500 outline-2 outline-brand-500 outline-offset-[-2px] dark:outline-brand-500/20'
                      : 'neu-raised-sm dark:bg-gray-800/60 dark:border dark:border-gray-800 opacity-80 hover:opacity-100'
                  } ${isCompleting ? 'pointer-events-none opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-xs"
                        style={{ backgroundColor: subject.color }}
                      >
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-gray-800 dark:text-white/90">{subject.name}</h4>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{subject.uzName}</p>
                      </div>
                    </div>

                    <div
                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                        isSelected ? 'bg-brand-500 dark:bg-brand-500 text-white' : 'neu-inset-sm dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      {isSelected ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    </div>
                  </div>

                  <div className="mt-4 dark:pt-3 dark:border-t dark:border-gray-800/50 flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
                    <span>{subject.topics.length} ta asosiy mavzu</span>
                    <span className="font-semibold text-gray-800 dark:text-white/90">{subject.totalQuestions}+ savol</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Upcoming Subjects Teaser */}
          <div className="p-4 rounded-[20px] neu-inset dark:bg-gradient-to-r dark:from-gray-800 dark:to-gray-900 dark:border dark:border-brand-500/30 text-xs flex items-center justify-between mt-4">
            <div className="flex items-center space-x-3">
              <ShieldCheck className="w-5 h-5 text-brand-700 dark:text-brand-400" />
              <div>
                <p className="font-bold text-brand-700 dark:text-brand-400">Tez orada yangi Milliy sertifikat fanlari qo'shiladi</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">Fanni istalgan vaqtda qo'shib yoki olib tashlab turishingiz mumkin — natijalaringiz saqlanib qoladi.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 dark:bg-gray-800 dark:border-t dark:border-gray-800 flex items-center justify-between">
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {selection.length} ta fan tanlandi. Saqlaguningizcha hech narsa o'zgarmaydi.
          </span>
          <button
            onClick={() => void handleDone()}
            disabled={isCompleting || selection.length === 0}
            className="inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-700 text-white text-xs font-bold transition-colors neu-primary-shadow disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isCompleting && <Loader2 className="h-4 w-4 animate-spin" />}
            {requiredSelection ? "Tanlovni saqlash va boshlash" : "Sozlamalarni saqlash"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
