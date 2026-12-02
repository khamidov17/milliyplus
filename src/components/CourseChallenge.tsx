import React from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import {
  Calculator,
  Zap,
  FlaskConical,
  Microscope,
  BookMarked,
  Landmark,
  Globe,
  Cpu,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  Minus,
  X
} from 'lucide-react';
import { useApp } from '../context/useApp';
import { SubjectId } from '../types';

function getSubjectIcon(id: SubjectId) {
  switch (id) {
    case 'english':
      return <BookMarked className="w-6 h-6 text-brand-700 dark:text-brand-400" />;
    case 'mathematics':
      return <Calculator className="w-6 h-6 text-brand-500 dark:text-brand-400" />;
    case 'physics':
      return <Zap className="w-6 h-6 text-brand-700 dark:text-brand-400" />;
    case 'chemistry':
      return <FlaskConical className="w-6 h-6 text-success-600 dark:text-success-500" />;
    case 'biology':
      return <Microscope className="w-6 h-6 text-warning-600 dark:text-warning-500" />;
    case 'uzbek':
      return <BookMarked className="w-6 h-6 text-error-600 dark:text-error-500" />;
    case 'history':
      return <Landmark className="w-6 h-6 text-warning-700 dark:text-warning-500" />;
    case 'geography':
      return <Globe className="w-6 h-6 text-success-600 dark:text-success-500" />;
    case 'computer_science':
      return <Cpu className="w-6 h-6 text-brand-700 dark:text-brand-400" />;
    case 'russian':
      return <BookMarked className="w-6 h-6 text-error-600 dark:text-error-500" />;
    case 'uzbekistan_history':
      return <Landmark className="w-6 h-6 text-warning-700 dark:text-warning-500" />;
    default:
      return <Calculator className="w-6 h-6 text-brand-500 dark:text-brand-400" />;
  }
}

const QUESTION_COUNT = 30;

const SHEET_TILES = [
  'bg-success-500',
  'bg-success-500',
  'bg-success-100',
  'bg-brand-900',
  'bg-success-100',
  'neu-inset-sm',
  'neu-inset-sm border-2 border-success-500',
  'neu-inset-sm',
  'neu-inset-sm',
];

const ChallengeIllustration: React.FC = () => (
  <div aria-hidden="true" className="relative mx-auto h-[200px] w-[260px] sm:h-[240px] sm:w-[320px]">
    <span className="absolute left-[4%] top-[8%] h-7 w-7 rotate-45 rounded-md bg-warning-500 sm:h-9 sm:w-9" />
    <span className="absolute right-[6%] top-[12%] h-4 w-4 rotate-45 rounded-sm bg-success-400" />
    <span className="absolute bottom-[14%] left-[2%] hidden h-4 w-4 rounded-full border-[3px] border-brand-300 sm:block" />
    <div className="absolute left-1/2 top-1/2 h-[170px] w-[150px] -translate-x-[42%] -translate-y-[46%] -rotate-6 rounded-2xl bg-brand-800 sm:h-[200px] sm:w-[180px]" />
    <div className="absolute left-1/2 top-1/2 flex h-[170px] w-[150px] -translate-x-1/2 -translate-y-1/2 -rotate-6 flex-col gap-3 rounded-2xl neu-raised p-4 dark:bg-gray-800 sm:h-[200px] sm:w-[180px] sm:p-5">
      <div className="grid grid-cols-3 gap-2">
        {SHEET_TILES.map((tile, i) => (
          <span key={i} className={`aspect-square rounded-lg ${tile}`} />
        ))}
      </div>
      <span className="neu-inset-sm mt-auto h-1.5 w-full rounded-full" />
    </div>
    <span className="absolute right-[14%] top-[28%] h-[110px] w-2.5 rotate-[38deg] rounded-full bg-error-500 sm:h-[130px]" />
  </div>
);

/**
 * Course Challenge — a 30-question mixed-difficulty test drawn across every
 * topic in a subject. Only shows the student's enrolled subjects (see
 * userProfile.enrolledSubjects), same restriction as Question Bank and
 * Mock Tests.
 */
export interface CourseChallengeIntroProps {
  /** Estimated time range in minutes, shown next to the question count ("30 ta savol, 30–45 daqiqa"). Omitted → not shown. */
  estimatedMinutes?: { min: number; max: number };
}

export const CourseChallenge: React.FC<CourseChallengeIntroProps> = ({ estimatedMinutes }) => {
  const { subjects, userProfile, startPracticeSession, setActiveTab } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const enrolledIds = userProfile.enrolledSubjects && userProfile.enrolledSubjects.length > 0
    ? userProfile.enrolledSubjects
    : subjects.map((s) => s.id as SubjectId);
  const enrolledSubjects = subjects.filter((s) => enrolledIds.includes(s.id as SubjectId));

  const handleStart = (subjectId: SubjectId) => {
    startPracticeSession(subjectId, 'all', 'mixed', QUESTION_COUNT, 'practice');
  };

  // Back to wherever the student came from (Darslar, Bosh sahifa); a direct
  // load of /course-challenge has nowhere in-app to go back to, so Darslar.
  const handleClose = () => {
    if (location.key !== 'default') navigate(-1);
    else setActiveTab('lessons');
  };

  // A focused screen like the practice and mock sessions: it covers the app
  // shell, so the page behind it must not scroll.
  React.useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const onlySubject = enrolledSubjects.length === 1 ? enrolledSubjects[0] : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="course-challenge-title"
      className="fixed inset-0 z-50 flex flex-col neu-surface font-outfit text-gray-900 animate-fade-in dark:bg-gray-950 dark:text-white"
    >
      <header className="flex shrink-0 items-center gap-3 px-3 pt-3 sm:px-6 sm:pt-5">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Kurs sinovidan chiqish"
          className="neu-raised-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-gray-900 transition-colors hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
        <p className="truncate text-sm font-semibold text-gray-500 sm:text-[15px] dark:text-brand-200">
          Kurs sinovi{onlySubject ? ` · ${onlySubject.name}` : ''}
        </p>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1100px] flex-col items-center justify-center gap-8 px-5 py-8 text-center sm:gap-10 sm:px-10 sm:py-12">
          <div className="order-2 max-w-2xl space-y-4 sm:order-1">
            <h1 id="course-challenge-title" className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-brand-900 sm:text-[40px] lg:text-[56px] dark:text-white">
              Sinovga tayyormisiz?
            </h1>
            <p className="text-base leading-relaxed text-gray-600 sm:text-lg dark:text-brand-100">
              Fanning barcha mavzularidan tanlangan {QUESTION_COUNT} ta turli qiyinlikdagi savol — kursga tayyorligingizni tezda tekshirish uchun qulay usul.
            </p>
            <p className="pt-1 text-base font-semibold text-brand-900 sm:text-lg dark:text-white">
              {QUESTION_COUNT} ta savol
              {onlySubject ? `, ${onlySubject.topics.length} ta mavzu` : ''}
              {estimatedMinutes ? `, ${estimatedMinutes.min}–${estimatedMinutes.max} daqiqa` : ''}
            </p>
          </div>
          <div className="order-1 sm:order-2">
            <ChallengeIllustration />
          </div>

          {!onlySubject && enrolledSubjects.length > 0 && (
            <section className="order-3 w-full space-y-4 text-left">
              <h2 className="text-center text-xl font-semibold tracking-[-0.01em] text-brand-900 dark:text-white">Fanni tanlang</h2>
              <div className="flex flex-wrap justify-center gap-6">
                {enrolledSubjects.map((subject) => (
                  <div
                    key={subject.id}
                    className="neu-raised flex w-full flex-col justify-between gap-5 rounded-[24px] p-6 text-gray-900 sm:w-[calc(50%-0.75rem)] lg:w-[calc((100%-3rem)/3)] dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-white/90"
                  >
                    <div className="space-y-3">
                      <div className="neu-inset-sm flex h-12 w-12 items-center justify-center rounded-xl dark:bg-gray-800">
                        {getSubjectIcon(subject.id)}
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-semibold tracking-[-0.01em] text-brand-900 dark:text-white/90">{subject.name}</h3>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          {QUESTION_COUNT} ta savol · {subject.topics.length} ta mavzu
                        </p>
                      </div>
                      {subject.description && (
                        <p className="line-clamp-2 text-sm text-gray-500 dark:text-gray-400">{subject.description}</p>
                      )}
                    </div>

                    <button
                      onClick={() => handleStart(subject.id)}
                      className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
                    >
                      Boshladik <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {onlySubject && (
        <footer className="neu-raised-sm flex shrink-0 justify-end px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-4 sm:h-[104px] sm:items-center sm:px-10 sm:py-0 dark:border-t dark:border-gray-800 dark:bg-gray-900">
          <button
            onClick={() => handleStart(onlySubject.id)}
            className="h-[56px] w-full rounded-2xl bg-brand-500 px-8 font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:w-auto sm:rounded-xl"
          >
            Boshladik
          </button>
        </footer>
      )}
    </div>,
    document.body
  );
};

/** 0 boshlanmagan · 1 urinilgan · 2 tanish · 3 yaxshi · 4 mukammal */
export type CourseChallengeMasteryLevel = 0 | 1 | 2 | 3 | 4;

const MASTERY_LEVEL_LABELS: Record<CourseChallengeMasteryLevel, string> = {
  0: 'Boshlanmagan',
  1: 'Urinilgan',
  2: 'Tanish',
  3: 'Yaxshi',
  4: 'Mukammal',
};

const MASTERY_TILE_CLASSES: Record<CourseChallengeMasteryLevel, string> = {
  0: 'neu-inset-sm dark:border-2 dark:border-gray-600 dark:bg-gray-900',
  1: 'neu-inset-sm border-2 border-success-500 dark:bg-gray-900',
  2: 'bg-success-100',
  3: 'bg-success-500',
  4: 'bg-brand-900 dark:bg-brand-400',
};

export const MasteryTile: React.FC<{ level: CourseChallengeMasteryLevel; className?: string }> = ({ level, className = 'h-6 w-6' }) => (
  <span
    role="img"
    aria-label={MASTERY_LEVEL_LABELS[level]}
    title={MASTERY_LEVEL_LABELS[level]}
    className={`inline-block shrink-0 rounded-md ${MASTERY_TILE_CLASSES[level]} ${className}`}
  />
);

export interface CourseChallengeSkillResult {
  skillId: string;
  name: string;
  before: CourseChallengeMasteryLevel;
  after: CourseChallengeMasteryLevel;
}

export interface CourseChallengeUnitResult {
  unitId: string;
  name: string;
  skills: CourseChallengeSkillResult[];
}

export type CourseChallengeAnswerOutcome = 'correct' | 'wrong' | 'unanswered';

export interface CourseChallengeResultProps {
  subjectName: string;
  correct: number;
  total: number;
  /** One entry per question in order; drives the answer strip under the score. Omitted → strip hidden. */
  answers?: CourseChallengeAnswerOutcome[];
  /** Per-unit mastery changes. Omitted or empty → the summary line, filters and unit cards are hidden. */
  units?: CourseChallengeUnitResult[];
  onClose: () => void;
  onHome: () => void;
  onReview?: () => void;
}

type ResultFilter = 'all' | 'up' | 'down';

const STRIP_CLASSES: Record<CourseChallengeAnswerOutcome, string> = {
  correct: 'bg-success-500 text-white',
  wrong: 'bg-error-500 text-white',
  unanswered: 'neu-inset-sm text-gray-500 dark:bg-gray-700 dark:text-gray-300',
};

const STRIP_LABELS: Record<CourseChallengeAnswerOutcome, string> = {
  correct: "to'g'ri",
  wrong: "noto'g'ri",
  unanswered: 'javobsiz',
};

function skillChange(skill: CourseChallengeSkillResult): 'up' | 'down' | 'same' {
  if (skill.after > skill.before) return 'up';
  if (skill.after < skill.before) return 'down';
  return 'same';
}

const ChangeTag: React.FC<{ change: 'up' | 'down' | 'same' }> = ({ change }) => {
  if (change === 'up') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full neu-inset-sm px-2.5 py-0.5 text-[13px] font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">
        <ArrowUp className="h-3 w-3" /> ko'tarildi
      </span>
    );
  }
  if (change === 'down') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full neu-inset-sm px-2.5 py-0.5 text-[13px] font-semibold text-error-700 dark:bg-error-500/15 dark:text-error-400">
        <ArrowDown className="h-3 w-3" /> pasaydi
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full neu-inset-sm px-2.5 py-0.5 text-[13px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">
      <Minus className="h-3 w-3" /> o'zgarmadi
    </span>
  );
};

export const CourseChallengeResult: React.FC<CourseChallengeResultProps> = ({
  subjectName,
  correct,
  total,
  answers,
  units,
  onClose,
  onHome,
  onReview,
}) => {
  const [filter, setFilter] = React.useState<ResultFilter>('all');

  const allSkills = (units ?? []).flatMap((u) => u.skills);
  const upCount = allSkills.filter((s) => skillChange(s) === 'up').length;
  const downCount = allSkills.filter((s) => skillChange(s) === 'down').length;
  const hasUnits = allSkills.length > 0;

  const visibleUnits = (units ?? [])
    .map((u) => ({ ...u, skills: u.skills.filter((s) => filter === 'all' || skillChange(s) === filter) }))
    .filter((u) => u.skills.length > 0);

  const filters: { id: ResultFilter; label: string }[] = [
    { id: 'all', label: 'Hammasi' },
    { id: 'up', label: `Ko'tarilgan (${upCount})` },
    { id: 'down', label: `Pasaygan (${downCount})` },
  ];

  return (
    <div className="flex min-h-full flex-col neu-surface dark:bg-gray-950">
      <header className="neu-surface flex h-[72px] shrink-0 items-center justify-between gap-4 px-4 sm:px-10 dark:border-b dark:border-gray-800 dark:bg-gray-900">
        <p className="truncate text-base font-semibold text-gray-900 dark:text-white/90">{subjectName} kurs sinovi</p>
        <button
          onClick={onClose}
          aria-label="Yopish"
          className="neu-raised-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-gray-900 transition-colors hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-gray-800 dark:text-white/90"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <main className="flex flex-1 justify-center px-4 pb-10 pt-8 sm:px-10 sm:pt-10">
        <div className="flex w-full max-w-[1040px] flex-col gap-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex flex-wrap items-baseline justify-center gap-x-3.5 gap-y-1">
              <span className="font-display text-[52px] font-bold leading-none tracking-[-0.03em] text-brand-900 sm:text-[76px] dark:text-white">
                {correct} / {total}
              </span>
              <span className="text-lg text-gray-500 sm:text-xl dark:text-gray-400">to'g'ri javob</span>
            </div>

            {answers && answers.length > 0 && (
              <ol className="flex max-w-full flex-wrap justify-center gap-1.5" aria-label="Javoblar">
                {answers.map((outcome, i) => (
                  <li
                    key={i}
                    title={`${i + 1}-savol: ${STRIP_LABELS[outcome]}`}
                    aria-label={`${i + 1}-savol: ${STRIP_LABELS[outcome]}`}
                    className={`flex h-[22px] w-[22px] items-center justify-center rounded-[5px] ${STRIP_CLASSES[outcome]}`}
                  >
                    {outcome === 'correct' ? (
                      <Check className="h-3 w-3" strokeWidth={3} />
                    ) : outcome === 'wrong' ? (
                      <X className="h-3 w-3" strokeWidth={3} />
                    ) : (
                      <Minus className="h-3 w-3" strokeWidth={3} />
                    )}
                  </li>
                ))}
              </ol>
            )}

            {hasUnits && (
              <p className="text-[17px] text-gray-700 dark:text-gray-300">
                {upCount} ta ko'nikma ko'tarildi{downCount > 0 ? `, ${downCount} tasi pasaydi` : ''}
              </p>
            )}
          </div>

          {hasUnits && (
            <>
              <div className="flex flex-wrap justify-center gap-3">
                {filters.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFilter(f.id)}
                    aria-pressed={filter === f.id}
                    className={`h-10 rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                      filter === f.id
                        ? 'neu-inset-sm font-semibold text-brand-600 dark:bg-brand-500 dark:text-white'
                        : 'neu-raised-sm text-gray-900 hover:text-brand-600 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
                {visibleUnits.map((unit) => (
                  <section key={unit.unitId} className="neu-raised flex flex-col rounded-[24px] px-5 py-[18px] sm:px-[22px] dark:border dark:border-gray-800 dark:bg-gray-900">
                    <h3 className="font-display pb-1.5 text-base font-semibold text-brand-900 dark:text-white/90">{unit.name}</h3>
                    {unit.skills.map((skill) => (
                      <div key={skill.skillId} className="flex items-center gap-3 py-2.5 dark:border-t dark:border-gray-800">
                        <MasteryTile level={skill.before} />
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
                        <MasteryTile level={skill.after} />
                        <span className="min-w-0 flex-1 text-[15px] text-gray-900 dark:text-white/90">{skill.name}</span>
                        <ChangeTag change={skillChange(skill)} />
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      </main>

      <footer className="neu-raised-sm sticky bottom-0 flex shrink-0 flex-col-reverse gap-3 px-4 py-4 sm:h-24 sm:flex-row sm:items-center sm:justify-end sm:px-10 sm:py-0 dark:border-t dark:border-gray-800 dark:bg-gray-900">
        {onReview && (
          <button
            onClick={onReview}
            className="neu-raised-sm h-[52px] rounded-xl px-6 font-semibold text-gray-900 transition-colors hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            Javoblarni ko'rib chiqish
          </button>
        )}
        <button
          onClick={onHome}
          className="h-[52px] rounded-xl bg-brand-500 px-6 font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          Bosh sahifaga qaytish
        </button>
      </footer>
    </div>
  );
};
