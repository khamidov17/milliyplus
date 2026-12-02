import { SupportRequests } from './SupportRequests';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  RotateCcw,
  Award,
  Settings,
  CheckCircle2,
  Flame,
  Target,
  Edit,
  Play,
  Lock,
  Loader2,
  AlertCircle,
  LogOut,
  Send
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import { useIsB2C } from '../../hooks/useProductMode';
import { Question, SubjectId } from '../../types';
import { Avatar } from '../Avatar';
import { api } from '../../lib/api';
import { QuestionStem } from '../QuestionStem';

async function loadQuestionsByIds(ids: string[]): Promise<Question[]> {
  const uniqueIds = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let index = 0; index < uniqueIds.length; index += 300) chunks.push(uniqueIds.slice(index, index + 300));
  const responses = await Promise.all(chunks.map((chunk) => api.post<{ items: Question[] }>('/api/questions/by-ids', { ids: chunk })));
  return responses.flatMap((response) => response.items);
}

function formatStudyTime(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  if (hours === 0) return `${minutes} daqiqa`;
  return minutes > 0 ? `${hours} soat ${minutes} daqiqa` : `${hours} soat`;
}

const GRADE_SCALE = ['C', 'C+', 'B', 'B+', 'A', 'A+'] as const;
export type CertificateGrade = (typeof GRADE_SCALE)[number];

/** Account-wide figures the profile can't derive from userProfile. Each one renders only when present. */
export interface ProfileStats {
  masteredSkills?: number | null;
  rank?: number | null;
}

export interface ProfileSubjectGrade {
  subjectId: SubjectId;
  grade: CertificateGrade;
}

export interface ProfileProps {
  stats?: ProfileStats;
  /** Current estimated certificate grade per subject. Omitted or empty → the card is hidden. */
  subjectGrades?: ProfileSubjectGrade[];
}

export const Profile: React.FC<ProfileProps> = ({ stats, subjectGrades }) => {
  const {
    userProfile,
    updateUserProfile,
    bookmarks,
    toggleBookmark,
    wrongQuestionIds,
    achievements,
    startPracticeSession,
    getSubjectInfo,
    logoutTelegram,
    setActiveTab
  } = useApp();
  const isB2C = useIsB2C();

  // The badge next to the name has to be earned: below 20 answered questions
  // there is nothing to claim, and above it the label is the student's real
  // accuracy band rather than their target grade.
  const performanceBadge =
    userProfile.totalQuestionsSolved < 20
      ? null
      : userProfile.overallAccuracy >= 90
        ? 'A+ daraja'
        : userProfile.overallAccuracy >= 80
          ? 'A daraja'
          : userProfile.overallAccuracy >= 70
            ? 'B+ daraja'
            : userProfile.overallAccuracy >= 60
              ? 'B daraja'
              : 'Rivojlanmoqda';

  const [activeTabSection, setActiveTabSection] = useState<'stats' | 'bookmarks' | 'achievements' | 'settings'>('stats');
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [editName, setEditName] = useState(userProfile.name);
  const [editGrade, setEditGrade] = useState(userProfile.targetGrade);
  const [examDateSaving, setExamDateSaving] = useState(false);
  const [examDateError, setExamDateError] = useState<string | null>(null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileSavePending, setProfileSavePending] = useState(false);
  const [bookmarkedQuestions, setBookmarkedQuestions] = useState<Question[]>([]);
  const [questionListsLoading, setQuestionListsLoading] = useState(false);
  const [questionListsError, setQuestionListsError] = useState<string | null>(null);

  // Keep the edit buffer in sync with the real profile: covers both the
  // profile loading asynchronously after this component already mounted
  // (useState's initial value only runs once, on first render) and
  // discarding unsaved edits — Cancel / reopening "Edit Profile" should
  // always show the actual saved name/grade, not whatever was last typed.
  useEffect(() => {
    if (!isEditingInfo) {
      setEditName(userProfile.name);
      setEditGrade(userProfile.targetGrade);
      setProfileSaveError(null);
    }
  }, [userProfile.name, userProfile.targetGrade, isEditingInfo]);

  const bookmarkIdsKey = bookmarks.join('|');
  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set(bookmarks)];
    if (ids.length === 0) {
      setBookmarkedQuestions([]);
      setQuestionListsError(null);
      return;
    }
    setQuestionListsLoading(true);
    setQuestionListsError(null);
    loadQuestionsByIds(ids)
      .then((items) => {
        if (cancelled) return;
        const byId = new Map(items.map((question) => [question.id, question]));
        setBookmarkedQuestions(bookmarks.map((id) => byId.get(id)).filter((question): question is Question => Boolean(question)));
      })
      .catch((err) => {
        console.error('Failed to load saved question lists', err);
        if (!cancelled) setQuestionListsError("Savollarni yuklab bo'lmadi. Qayta urinib ko'ring.");
      })
      .finally(() => {
        if (!cancelled) setQuestionListsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Keys intentionally represent the ID sets; the arrays themselves are
    // replaced optimistically by bookmark/mistake actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookmarkIdsKey]);

  const handleSaveInfo = async () => {
    setProfileSaveError(null);
    setProfileSavePending(true);
    try {
      await updateUserProfile({
        name: editName,
        targetGrade: editGrade
      });
      setIsEditingInfo(false);
    } catch (err) {
      setProfileSaveError(err instanceof Error ? err.message : 'Profile saqlashda xato yuz berdi. Qaytadan urinib ko\'ring.');
    } finally {
      setProfileSavePending(false);
    }
  };

  const handleCancelEditInfo = () => {
    setEditName(userProfile.name);
    setEditGrade(userProfile.targetGrade);
    setIsEditingInfo(false);
  };

  const handleExamDateChange = async (value: string) => {
    setExamDateError(null);
    setExamDateSaving(true);
    try {
      await updateUserProfile({ targetExamDate: value || null });
    } catch (err) {
      setExamDateError(err instanceof Error ? err.message : "Imtihon sanasini saqlash muvaffaq bo'lmadi. Qayta urinib ko'ring.");
    } finally {
      setExamDateSaving(false);
    }
  };

  const handleStartBookmarkPractice = () => {
    if (bookmarks.length > 0) {
      startPracticeSession(userProfile.targetSubject, 'all', 'mixed', Math.min(10, bookmarks.length), 'bookmarks');
    }
  };

  const card = 'neu-raised rounded-[24px] dark:border dark:border-gray-800 dark:bg-gray-900';
  const well = 'neu-inset rounded-[24px] dark:border dark:border-gray-800 dark:bg-gray-900';
  const secondaryBtn = 'neu-raised-sm transition-colors active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900';
  const primaryBtn = 'flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';
  const inputCls = 'neu-inset h-12 w-full rounded-xl px-3.5 text-[15px] font-medium text-gray-900 outline-none focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900 dark:text-white/90';
  const labelCls = 'mb-1.5 block text-sm font-semibold text-gray-500 dark:text-gray-400';

  const statTiles: { value: string; label: string }[] = [
    { value: userProfile.totalQuestionsSolved.toLocaleString('uz-UZ'), label: 'yechilgan savol' },
    { value: `${userProfile.overallAccuracy}%`, label: "to'g'ri javoblar" },
    { value: formatStudyTime(userProfile.totalTimeSpentSeconds), label: "jami mashg'ulot vaqti" },
    { value: String(userProfile.totalMocksCompleted), label: 'bajarilgan sinov testlari' },
  ];
  if (stats?.masteredSkills != null) statTiles.push({ value: String(stats.masteredSkills), label: "mukammal ko'nikma" });
  if (stats?.rank != null) statTiles.push({ value: String(stats.rank), label: "reytingdagi o'rin" });

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6 animate-fade-in pb-16">
      {/* Profile Header Hero */}
      <div className={`${card} flex flex-col items-center justify-between gap-6 p-6 sm:p-8 md:flex-row`}>
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          <Avatar
            src={userProfile.avatar}
            emoji={userProfile.avatarEmoji}
            name={userProfile.name}
            className="h-24 w-24 rounded-2xl object-cover text-3xl"
          />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-brand-900 sm:text-[28px] dark:text-white/90">{userProfile.name}</h1>
              {performanceBadge && (
                <span className="neu-inset-sm rounded-full px-2.5 py-0.5 text-[13px] font-semibold text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
                  {performanceBadge}
                </span>
              )}
            </div>
            <p className="text-[15px] text-gray-500 dark:text-gray-400">
              Maqsad: <span className="font-display font-bold text-brand-500 dark:text-brand-400">{userProfile.targetGrade}</span> — {getSubjectInfo(userProfile.targetSubject).name} fanidan
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1.5 sm:justify-start">
              <span className="flex items-center gap-1 rounded-full neu-inset-sm px-2.5 py-1 text-[13px] font-semibold text-warning-700 dark:bg-warning-500/15 dark:text-warning-400">
                <Flame className="h-3.5 w-3.5" /> {userProfile.streakDays} kunlik ketma-ketlik
              </span>
              <span className="flex items-center gap-1 rounded-full neu-inset-sm px-2.5 py-1 text-[13px] font-semibold text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
                <Award className="h-3.5 w-3.5" /> {userProfile.xp} Ballar
              </span>
            </div>
          </div>
        </div>

        <button
          onClick={() => setIsEditingInfo(true)}
          className={`${secondaryBtn} flex h-[52px] shrink-0 items-center gap-2 rounded-xl px-6 font-semibold text-gray-900 hover:text-brand-600 dark:text-white/90`}
        >
          <Edit className="h-4 w-4" /> Profilni tahrirlash
        </button>
      </div>

      {/* Phone-on-file prompt — the Telegram bot's "Get code" button (the
          default/expected way to log in) never asks for a phone number,
          only the separate "Share phone" button does, so a real chunk of
          accounts have none. Without one, a learning-center admin can never
          find or add this person (the whole B2B invite system matches by
          phone) — nudging toward the bot's real contact-share button here
          instead of a free-text field, since typing a number in a form
          doesn't prove anyone actually owns it. B2C has no centers at all,
          so there the prompt asks for a number nothing will ever use. */}
      {!isB2C && !userProfile.phoneNumber && (
        <div className="flex items-center gap-3 rounded-[20px] border border-warning-200 bg-warning-50 p-4 dark:border-warning-500/30 dark:bg-warning-500/10">
          <div className="shrink-0 rounded-xl bg-warning-100 p-2 text-warning-700 dark:bg-warning-500/20 dark:text-warning-400">
            <Send className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-warning-900 dark:text-warning-300">Telefon raqamingiz kiritilmagan</p>
            <p className="mt-0.5 text-[13px] text-warning-800 dark:text-warning-400">
              O'quv markaziga qo'shilishingiz uchun Telegram botda "📱 Telefon raqamni ulashish" tugmasini bosing.
            </p>
          </div>
        </div>
      )}

      {/* Profile Tabs Navigation */}
      <div className="no-scrollbar -mx-3 flex items-center gap-3 overflow-x-auto px-3 py-3">
        {[
          { id: 'stats', label: 'Statistika', icon: Target },
          { id: 'bookmarks', label: `Saqlangan (${bookmarks.length})`, icon: Bookmark },
          { id: 'mistakes', label: `Xatolarni ko'rib chiqish (${wrongQuestionIds.length})`, icon: RotateCcw },
          { id: 'achievements', label: 'Yutuqlar', icon: Award },
          { id: 'settings', label: 'Sozlamalar', icon: Settings }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTabSection === tab.id;
          return (
            <button
              key={tab.id}
              // Mistakes live in their own "Xatolarim" view now; the chip stays as a shortcut there.
              onClick={() => (tab.id === 'mistakes' ? setActiveTab('mistakes') : setActiveTabSection(tab.id as typeof activeTabSection))}
              className={`flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                isActive
                  ? 'neu-inset-sm font-semibold text-brand-900 [&_svg]:text-brand-500 dark:bg-brand-500 dark:text-white dark:[&_svg]:text-white'
                  : `${secondaryBtn} text-gray-900 hover:text-brand-600 dark:text-white/90`
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Statistics */}
      {activeTabSection === 'stats' && (
        <div className="grid grid-cols-1 gap-5 animate-fade-in lg:grid-cols-12">
          <section className={`${card} p-6 lg:col-span-4`}>
            <p className="text-[15px] text-gray-500 dark:text-gray-400">Ketma-ket kunlar</p>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-[44px] font-bold leading-none tracking-[-0.03em] text-brand-900 dark:text-white">{userProfile.streakDays}</span>
              <span className="text-base text-gray-900 dark:text-white/90">kun</span>
            </div>
            <p className="mt-4 text-[13px] text-gray-500 dark:text-gray-400">
              Bugun: {userProfile.todayQuestionsSolved} / {userProfile.dailyGoal} savol
            </p>
            <div className="neu-inset-sm mt-2 h-2.5 rounded-full dark:bg-gray-800">
              <div
                className="h-2.5 rounded-full bg-success-500"
                style={{ width: `${userProfile.dailyGoal > 0 ? Math.min(100, (userProfile.todayQuestionsSolved / userProfile.dailyGoal) * 100) : 0}%` }}
              />
            </div>
          </section>

          <section className={`${card} p-6 lg:col-span-8`}>
            <p className="text-[15px] text-gray-500 dark:text-gray-400">Umumiy statistika</p>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {statTiles.map((tile) => (
                <div key={tile.label} className="neu-inset rounded-2xl p-4 dark:bg-white/5">
                  <p className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-brand-900 dark:text-white">{tile.value}</p>
                  <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400">{tile.label}</p>
                </div>
              ))}
            </div>
          </section>

          {subjectGrades && subjectGrades.length > 0 && (
            <section className={`${card} p-6 lg:col-span-12`}>
              <p className="text-[15px] text-gray-500 dark:text-gray-400">Fanlar bo'yicha daraja</p>
              <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
                {subjectGrades.map((sg) => {
                  const filled = GRADE_SCALE.indexOf(sg.grade) + 1;
                  const strong = filled >= GRADE_SCALE.indexOf('B') + 1;
                  return (
                    <div key={sg.subjectId} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-base font-semibold text-gray-900 dark:text-white/90">{getSubjectInfo(sg.subjectId).name}</span>
                        <span className={`font-display text-[22px] font-bold ${strong ? 'text-brand-500 dark:text-brand-400' : 'text-gray-500 dark:text-gray-400'}`}>{sg.grade}</span>
                      </div>
                      <div className="grid grid-cols-6 gap-[3px]" aria-hidden="true">
                        {GRADE_SCALE.map((g, i) => (
                          <span
                            key={g}
                            className={`h-2 rounded-[2px] ${i < filled ? (strong ? 'bg-brand-500' : 'bg-gray-500') : 'neu-inset-sm dark:bg-gray-800'}`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-[13px] text-gray-500 dark:text-gray-400">{GRADE_SCALE.join(', ')} shkalasi</p>
            </section>
          )}
        </div>
      )}

      {/* Tab 2: Bookmarks */}
      {activeTabSection === 'bookmarks' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-[-0.01em] text-brand-900 dark:text-white/90">Saqlangan savollar</h2>
            {bookmarks.length > 0 && (
              <button onClick={handleStartBookmarkPractice} className={primaryBtn}>
                <Play className="h-4 w-4 fill-current" /> Saqlanganlarni yechish
              </button>
            )}
          </div>

          {questionListsLoading && bookmarks.length > 0 ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-brand-500" /></div>
          ) : questionListsError && bookmarks.length > 0 ? (
            <div className="rounded-[24px] border border-error-200 bg-error-50 p-4 text-sm text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">{questionListsError}</div>
          ) : bookmarkedQuestions.length === 0 ? (
            <div className={`${well} p-8 text-center text-gray-500 dark:text-gray-400`}>
              <Bookmark className="mx-auto mb-2 h-8 w-8 text-gray-500" />
              <p className="text-[15px] font-semibold">Hozircha saqlangan savollar yo'q.</p>
              <p className="mt-1 text-sm">Mashq paytida qiyin savollarni saqlab, keyin shu yerda ko'rib chiqing.</p>
            </div>
          ) : (
            <ul className={`${card} px-5 sm:px-6`}>
              {bookmarkedQuestions.map((q) => (
                <li key={q.id} className="space-y-2 py-5 dark:border-t dark:border-gray-800 dark:first:border-t-0">
                  <div className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="font-semibold text-brand-500 dark:text-brand-400">{q.subjectId} • {q.subtopic || q.topicId}</span>
                    <button onClick={() => toggleBookmark(q.id)} className="shrink-0 font-semibold text-error-700 hover:underline dark:text-error-400">
                      Saqlashni bekor qilish
                    </button>
                  </div>
                  <QuestionStem text={q.questionText} className="text-[15px] font-medium leading-relaxed text-gray-900 dark:text-white/90" />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Tab 4: Achievements */}
      {activeTabSection === 'achievements' && (
        <div className="space-y-4 animate-fade-in">
          <h2 className="text-lg font-semibold tracking-[-0.01em] text-brand-900 dark:text-white/90">Yutuq nishonlari</h2>
          {achievements.length === 0 ? (
            <div className={`${well} p-8 text-center text-gray-500 dark:text-gray-400`}>
              <Award className="mx-auto mb-2 h-8 w-8 text-gray-500" />
              <p className="text-[15px] font-semibold">Hozircha yutuqlar yo'q.</p>
              <p className="mt-1 text-sm">Nishonlarni ochish uchun tizimga kiring va mashq qilishni boshlang.</p>
            </div>
          ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {achievements.map((ach) => (
              <div
                key={ach.id}
                className={`flex items-start gap-4 rounded-[24px] p-5 dark:border dark:border-gray-800 ${
                  ach.isUnlocked
                    ? 'neu-raised-sm dark:bg-gray-900'
                    : 'neu-inset dark:bg-gray-900/60'
                }`}
              >
                <div className={`shrink-0 rounded-xl p-3 ${
                  ach.isUnlocked ? 'bg-brand-900 text-white dark:bg-brand-500' : 'text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                }`}>
                  {ach.isUnlocked ? <Award className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">{ach.title}</h4>
                    {ach.isUnlocked && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full neu-inset-sm px-2 py-0.5 text-xs font-semibold text-success-700 dark:bg-success-500/15 dark:text-success-400">
                        <CheckCircle2 className="h-3 w-3" /> Ochilgan
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-500 dark:text-gray-400">{ach.description}</p>
                  {!ach.isUnlocked && (
                    <div className="pt-2">
                      <div className="mb-1 flex justify-between text-xs font-semibold text-gray-500 dark:text-gray-400">
                        <span>Jarayon</span>
                        <span>{ach.currentValue} / {ach.targetValue}</span>
                      </div>
                      <div className="neu-inset-sm h-2 w-full overflow-hidden rounded-full dark:bg-gray-800">
                        <div
                          className="h-full rounded-full bg-success-500"
                          style={{ width: `${ach.targetValue > 0 ? Math.min(100, (ach.currentValue / ach.targetValue) * 100) : 0}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* Tab 5: Settings */}
      {activeTabSection === 'settings' && (
        <div className="space-y-6 animate-fade-in">
        <div className={`${card} space-y-6 p-6 sm:p-8`}>
          <h2 className="text-lg font-semibold tracking-[-0.01em] text-brand-900 dark:text-white/90">Hisob va maqsad sozlamalari</h2>

          <div className="max-w-lg space-y-5">
            <div>
              <label className={labelCls}>To'liq ism</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Maqsadli sertifikat bahosi</label>
              <select
                value={editGrade}
                onChange={(e) => setEditGrade(e.target.value)}
                className={inputCls}
              >
                <option value="A+ (90+ Pts)">A+ Baho (90+ Ball)</option>
                <option value="A (80+ Pts)">A Baho (80+ Ball)</option>
                <option value="B+ (70+ Pts)">B+ Baho (70+ Ball)</option>
                <option value="B (60+ Pts)">B Baho (60+ Ball)</option>
              </select>
            </div>

            <div>
              <label className={labelCls}>Imtihon sanasi</label>
              <input
                type="date"
                value={userProfile.targetExamDate ?? ''}
                onChange={(e) => handleExamDateChange(e.target.value)}
                disabled={examDateSaving}
                className={`${inputCls} disabled:opacity-60`}
              />
              {examDateError ? (
                <p className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-error-700 dark:text-error-400">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {examDateError}
                </p>
              ) : (
                <p className="mt-1.5 text-[13px] text-gray-500 dark:text-gray-400">
                  {examDateSaving ? 'Saqlanmoqda…' : 'Sarlavhada ko\'rsatiladigan imtihongacha sanoqni belgilaydi.'}
                </p>
              )}
            </div>

            <div>
              <label className={labelCls}>Kunlik maqsad (savollar)</label>
              <div className="grid grid-cols-4 gap-2">
                {[10, 20, 30, 50].map((goal) => (
                  <button
                    key={goal}
                    onClick={() => updateUserProfile({ dailyGoal: goal }).catch((err) => {
                      setProfileSaveError(err instanceof Error ? err.message : 'Kunlik maqsad saqlashda xato yuz berdi.');
                    })}
                    aria-pressed={userProfile.dailyGoal === goal}
                    className={`h-11 rounded-xl text-sm font-semibold transition-colors ${
                      userProfile.dailyGoal === goal
                        ? 'neu-inset-sm text-brand-600 outline-2 outline-offset-[-2px] outline-brand-500 dark:bg-brand-500/15 dark:text-brand-400'
                        : `${secondaryBtn} text-gray-900 hover:text-brand-600 dark:text-white/90`
                    }`}
                  >
                    {goal} ta/kun
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleSaveInfo}
              className="h-[52px] w-full rounded-xl bg-brand-500 px-6 font-semibold text-white neu-primary-shadow transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
            >
              O'zgarishlarni saqlash
            </button>

            <div className="pt-3 dark:border-t dark:border-gray-800 dark:pt-5">
              <button
                onClick={logoutTelegram}
                className={`${secondaryBtn} flex h-[52px] w-full items-center justify-center gap-2 rounded-xl px-6 font-semibold text-error-700 hover:text-error-800 dark:text-error-400 dark:hover:bg-error-500/10`}
              >
                <LogOut className="h-4 w-4" />
                Hisobdan chiqish
              </button>
            </div>
          </div>
        </div>

        {/* Support and account requests: a secondary, occasional task — it used
            to be the first thing on the page, above the student's own name. */}
        <SupportRequests />
        </div>
      )}

      {/* Edit Profile Modal */}
      {/* Portal to <body>: this page's root has animate-fade-in (a
          transform), which breaks position:fixed descendants' viewport
          anchoring (see PracticeSetup.tsx's identical fix for the full
          explanation). */}
      {isEditingInfo && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="neu-modal w-full max-w-md space-y-4 rounded-[24px] p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
            <h4 className="font-display text-lg font-semibold text-brand-900 dark:text-white/90">Profil ma'lumotlarini tahrirlash</h4>
            {profileSaveError && (
              <div className="flex items-center gap-2 rounded-xl border border-error-200 bg-error-50 p-3 text-sm font-semibold text-error-800 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {profileSaveError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-500 dark:text-gray-400">Ismingiz</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={profileSavePending}
                  className={`${inputCls} disabled:opacity-60`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-500 dark:text-gray-400">Maqsadli sertifikat bahosi</label>
                <select
                  value={editGrade}
                  onChange={(e) => setEditGrade(e.target.value)}
                  disabled={profileSavePending}
                  className={`${inputCls} disabled:opacity-60`}
                >
                  <option value="A+ (90+ Pts)">A+ Baho (90+ Ball)</option>
                  <option value="A (80+ Pts)">A Baho (80+ Ball)</option>
                  <option value="B+ (70+ Pts)">B+ Baho (70+ Ball)</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={handleCancelEditInfo}
                disabled={profileSavePending}
                className="h-11 rounded-xl px-4 text-sm font-semibold text-brand-500 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-60 dark:text-brand-400"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleSaveInfo}
                disabled={profileSavePending}
                className="flex h-11 items-center gap-1.5 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white neu-primary-shadow hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60"
              >
                {profileSavePending ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" /> Saqlanmoqda...
                  </>
                ) : (
                  'Saqlash'
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
