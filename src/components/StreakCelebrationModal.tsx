import React, { useEffect, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { Flame, X } from 'lucide-react';
import { useApp } from '../context/useApp';

/**
 * Full-screen "streak day" celebration — fires once per day, the moment
 * `streakDays` actually increments (see celebrateAfterFinish in
 * AppContext, which only sets pendingStreakCelebration when the fresh
 * profile's streak is higher than what it was before this finish).
 */
export const StreakCelebrationModal: React.FC = () => {
  const { pendingStreakCelebration, dismissStreakCelebration } = useApp();

  const flames = useMemo(
    () =>
      Array.from({ length: 14 }, () => ({
        left: 4 + Math.random() * 92,
        delay: Math.random() * 1.8,
        size: 18 + Math.random() * 22,
        rot: Math.round(Math.random() * 40 - 20)
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately re-rolls the flame layout for each new celebration
    [pendingStreakCelebration]
  );

  useEffect(() => {
    if (pendingStreakCelebration === null) return;
    const colors = ['#F97316', '#EF4444', '#FBBF24'];
    confetti({ particleCount: 100, spread: 100, origin: { y: 0.5 }, colors, startVelocity: 45 });
    const t1 = setTimeout(() => confetti({ particleCount: 60, spread: 120, origin: { y: 0.4 }, colors }), 300);
    return () => clearTimeout(t1);
  }, [pendingStreakCelebration]);

  if (pendingStreakCelebration === null) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gradient-to-b from-gray-800 dark:from-gray-700/85 to-brand-500 dark:to-brand-500/70 backdrop-blur-sm animate-fade-in overflow-hidden">
      {/* Rising flame particles across the whole screen */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {flames.map((f, i) => (
          <span
            key={i}
            className="absolute bottom-0 animate-fire-rise"
            style={{
              left: `${f.left}%`,
              fontSize: `${f.size}px`,
              animationDelay: `${f.delay}s`,
              ['--fire-rot' as string]: `${f.rot}deg`
            } as React.CSSProperties}
          >
            🔥
          </span>
        ))}
      </div>

      <button
        onClick={dismissStreakCelebration}
        className="absolute top-5 right-5 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
      >
        <X className="w-5 h-5" />
      </button>

      <div className="relative z-10 text-center px-6 animate-pop-in">
        <div className="w-24 h-24 mx-auto rounded-full bg-gradient-to-br from-amber-400 to-brand-500 dark:to-brand-500 shadow-2xl flex items-center justify-center animate-fire-flicker">
          <Flame className="w-12 h-12 text-white fill-amber-300" />
        </div>

        <p className="mt-6 text-sm font-extrabold uppercase tracking-widest text-amber-200">Kunlik ketma-ketlik</p>
        <h1 className="mt-1 text-7xl font-black text-white drop-shadow-lg">{pendingStreakCelebration}</h1>
        <p className="text-lg font-bold text-white/90">kunlik seriya! 🔥</p>
        <p className="mt-2 text-sm text-white/70 max-w-xs mx-auto">
          Har kuni mashq qilishni davom eting va seriyangizni saqlab qoling!
        </p>

        <button
          onClick={dismissStreakCelebration}
          className="mt-7 px-8 py-3 rounded-2xl bg-white text-brand-500 dark:text-brand-400 font-extrabold text-sm shadow-xl hover:scale-105 transition-transform dark:bg-white/[0.03]"
        >
          Davom etish
        </button>
      </div>
    </div>
  );
};
