import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Award, Sparkles, ArrowRight } from 'lucide-react';
import { useApp } from '../context/useApp';

/**
 * Full-screen "achievement unlocked" celebration — shown once per newly
 * unlocked achievement (queued in AppContext.achievementQueue, diffed by
 * isUnlocked right after a practice/mock finish). Deliberately waits for
 * the streak modal to clear first (see the pendingStreakCelebration guard)
 * so the two celebrations never overlap.
 */
export const AchievementUnlockedModal: React.FC = () => {
  const { achievementQueue, dismissNextAchievement, pendingStreakCelebration } = useApp();

  const current = pendingStreakCelebration === null ? achievementQueue[0] : undefined;

  useEffect(() => {
    if (!current) return;
    confetti({
      particleCount: 90,
      spread: 90,
      origin: { y: 0.5 },
      colors: ['#2563EB', '#D9C29C', '#2B5B84']
    });
  }, [current]);

  if (!current) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in px-6">
      <div className="relative text-center max-w-sm w-full neu-modal dark:bg-gray-900 rounded-[28px] dark:border dark:border-gray-700 p-8 animate-pop-in">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-500 dark:text-brand-400 text-xs font-bold uppercase tracking-wider mb-4">
          <Sparkles className="w-3.5 h-3.5" /> Yangi yutuq ochildi
        </div>

        <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-br from-gray-200 dark:from-gray-700 to-brand-500 dark:to-brand-500 shadow-xl flex items-center justify-center">
          <Award className="w-10 h-10 text-white" />
        </div>

        <h2 className="mt-5 text-xl font-black text-gray-800 dark:text-white/90">{current.title}</h2>
        <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">{current.description}</p>

        {achievementQueue.length > 1 && (
          <p className="mt-3 text-[11px] font-bold text-gray-500 dark:text-gray-500">+{achievementQueue.length - 1} ta ko'proq yutuq kutmoqda</p>
        )}

        <button
          onClick={dismissNextAchievement}
          className="mt-6 w-full py-3 rounded-2xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white font-extrabold text-sm neu-primary-shadow transition-all flex items-center justify-center gap-2"
        >
          {achievementQueue.length > 1 ? 'Keyingisi' : 'Ajoyib!'} <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
