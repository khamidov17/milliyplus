import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppContext } from './useApp';
import {
  UserProfile,
  SubjectId,
  UserRole,
  PracticeSessionState,
  UnfinishedPracticeSession,
  PracticeResultSummary,
  MockExamResult,
  MockExamDefinition,
  NotificationItem,
  Achievement,
  Difficulty,
  Question,
  B2BGroup,
  B2BGroupStudent,
  B2BCenter,
  B2BTeacher,
  TelegramAuthUser,
  SubjectInfo,
  HomeworkAssignment,
  StudentPerformance,
  TeacherPerformance,
  GroupAnalytics,
  StudentGroup,
  ClassSession,
  GroupAnnouncement,
  GroupMaterial,
  GroupSubscription,
  StudentGroupDetail,
} from '../types';
import { api, ApiError, initSession, setAccessToken, setApiPreviewReadOnly } from '../lib/api';
import { TAB_TO_PATH } from '../hooks/useTabRoute';
import { clearMockSessionDrafts } from '../lib/sessionDrafts';
import { invalidateRegistonData, primeMasteryChange } from '../lib/registonApi';
import { clearCurriculumDrafts } from '../lib/curriculumAdmin';
import { SUBJECTS_DATA } from '../data/subjects';

export interface AppContextType {
  activeTab: string;
  setActiveTab: (tab: string) => void;

  userRole: UserRole;
  setUserRole: (role: UserRole) => void;

  /** Groups this student actually belongs to (GET /api/my-groups). Drives the B2B nav gate — membership, not profile.center_id, is what unlocks Kurslaringiz/Uy vazifa. */
  myGroups: StudentGroup[];
  /** False until the current student's membership request settles. Prevents entitlement UI from briefly appearing/disappearing while the shell hydrates. */
  hasLoadedMyGroups: boolean;
  loadMyGroups: () => Promise<void>;

  /** True only for the account's real, server-verified role — use this (not userRole) to gate anything that must stay accurate during a dashboard preview. */
  realUserRole: UserRole;
  /** True while a superadmin is previewing another role's dashboard UI (see enterDashboardPreview). Several context fields are masked to empty/null while this is true — see the provider. */
  isDashboardPreview: boolean;
  /** Superadmin-only — switches which dashboard UI renders without ever changing the server-side role or exposing another user's data. */
  enterDashboardPreview: (role: UserRole) => void;
  exitDashboardPreview: () => void;

  userProfile: UserProfile;
  updateUserProfile: (updates: Partial<UserProfile>) => Promise<void>;
  /** Rejects on failure (e.g. not logged in, min-one-subject) so callers can show real feedback instead of a silent no-op. */
  toggleEnrolledSubject: (subjectId: SubjectId) => Promise<void>;
  /** null while GET /api/subject-onboarding/status is still loading — see AppContext's mount effect. */
  hasCompletedSubjectOnboarding: boolean | null;
  completeSubjectOnboarding: (subjects: SubjectId[]) => Promise<void>;
  /** null while GET /api/avatar-onboarding/status is still loading. */
  hasCompletedAvatarOnboarding: boolean | null;
  completeAvatarOnboarding: (gender: 'male' | 'female', avatarEmoji: string | null) => Promise<void>;
  uploadAvatarOnboarding: (gender: 'male' | 'female', file: File) => Promise<void>;

  // Bookmarks
  bookmarks: string[]; // array of question IDs
  toggleBookmark: (questionId: string) => void;
  isBookmarked: (questionId: string) => boolean;
  reportQuestion: (questionId: string, comment: string) => Promise<void>;

  // Mistakes / Wrong Questions
  wrongQuestionIds: string[];
  addWrongQuestion: (questionId: string) => void;
  removeWrongQuestion: (questionId: string) => void;

  // Practice Sessions & History
  activePracticeSession: PracticeSessionState | null;
  /** True from the moment startPracticeSession is called until the real session lands (or fails) — lets the UI show a real loading state instead of falling through to Question Bank for that gap. */
  isStartingPracticeSession: boolean;
  startPracticeSessionError: string | null;
  startPracticeSession: (subjectId: SubjectId, topicId: string, difficulty: Difficulty, totalQuestions: number, mode?: 'practice' | 'wrong_questions' | 'bookmarks', sequential?: boolean) => void;
  /** `options.dontKnow` = Bilmayman: recorded server-side as answered-wrong with no option/text; the response reveals the key like a wrong pick. */
  updateActiveSessionAnswer: (questionId: string, selectedOptionId: 'A' | 'B' | 'C' | 'D' | null, isCorrect: boolean, timeSpentSeconds: number, answerText?: string, subPartAnswers?: Record<string, string>, options?: { dontKnow?: boolean }) => Promise<void>;
  finishActivePracticeSession: () => Promise<PracticeResultSummary | null>;
  cancelActivePracticeSession: () => void;
  resumePracticeSession: () => void;
  /** Every abandoned session (not just the latest) — see GET /api/practice-sessions/unfinished. */
  unfinishedSessions: UnfinishedPracticeSession[];
  resumePracticeSessionById: (sessionId: string) => Promise<void>;
  /** Drops one abandoned session (POST /api/practice-sessions/:id/cancel) so the 10-session cap can be cleared. */
  discardUnfinishedSession: (sessionId: string) => Promise<void>;
  practiceHistory: PracticeResultSummary[];

  // Practice Setup Preset (when clicked from subject card or weak topic)
  practicePreset: { subjectId?: SubjectId; topicId?: string; mode?: 'practice' | 'wrong_questions' | 'bookmarks' } | null;

  /** Set by startHomeworkMock; MockExamsContainer consumes it once (auto-launches, then clears it) and threads homeworkAssignmentId through to the result. */
  pendingMockDef: { mockDef: MockExamDefinition; homeworkAssignmentId?: string } | null;
  setPendingMockDef: (value: { mockDef: MockExamDefinition; homeworkAssignmentId?: string } | null) => void;
  startHomeworkMock: (homework: HomeworkAssignment) => void;
  setPracticePreset: (preset: { subjectId?: SubjectId; topicId?: string; mode?: 'practice' | 'wrong_questions' | 'bookmarks' } | null) => void;

  // Mock Exams
  allMockExams: MockExamDefinition[];
  mockResults: MockExamResult[];
  /** Resolves to the server's authoritative recomputed result — callers displaying the result immediately must use the resolved value, not the client-built object they passed in (see implementation comment). */
  addMockResult: (result: MockExamResult) => Promise<MockExamResult>;
  createCustomMockExam: (def: Omit<MockExamDefinition, 'id'>) => Promise<MockExamDefinition>;

  // B2B Teacher & Admin Features
  b2bGroups: B2BGroup[];
  createB2BGroup: (name: string, subjectId: SubjectId) => Promise<void>;
  updateB2BGroup: (groupId: string, name: string) => Promise<void>;
  deleteB2BGroup: (groupId: string) => Promise<void>;
  addStudentToGroup: (groupId: string, phoneNumber: string, name: string, telegramUsername?: string) => Promise<void>;
  removeStudentFromGroup: (groupId: string, studentId: string) => Promise<void>;
  reassignStudentToGroup: (groupId: string, studentId: string, newGroupId: string) => Promise<void>;

  b2bCenters: B2BCenter[];
  addB2BCenter: (params: {
    centerName: string;
    city: string;
    contactPhone?: string;
    telegramAdmin?: string;
    tier?: 'starter' | 'professional' | 'enterprise';
    customPlan?: Record<string, unknown>;
  }) => Promise<void>;
  updateB2BCenter: (id: string, updates: { centerName?: string; city?: string; contactPhone?: string; telegramAdmin?: string; status?: 'active' | 'pending' | 'suspended' }) => Promise<void>;
  deleteB2BCenter: (id: string) => Promise<void>;

  /** Own-center roster — populated for center_admin/superadmin. */
  teachers: B2BTeacher[];
  /** Cross-tenant roster — populated for platform superadmin only. */
  allTeachers: B2BTeacher[];
  inviteTeacher: (params: { phoneNumber: string; name?: string; telegramUsername?: string; role?: 'teacher' | 'center_admin'; centerId?: string; teachingSubject?: SubjectId | null }) => Promise<void>;
  updateTeacherRole: (id: string, role: 'teacher' | 'center_admin') => Promise<void>;
  removeTeacher: (id: string) => Promise<void>;
  /** Superadmin-only — a teacher's subject is assigned centrally, never self-picked. */
  updateTeacherSubject: (id: string, subjectId: SubjectId | null) => Promise<void>;

  uploadGroupCover: (groupId: string, file: File) => Promise<void>;

  // --- Classroom (schedule / attendance / payments / announcements / materials).
  // All thin wrappers over the b2b routes; every one is tenant-scoped server
  // side, so a foreign group id rejects with 404 rather than returning data.
  loadGroupSessions: (groupId: string) => Promise<ClassSession[]>;
  createGroupSession: (groupId: string, scheduledAt: string) => Promise<ClassSession>;
  updateGroupSession: (groupId: string, sessionId: string, updates: { scheduledAt?: string; cancelled?: boolean }) => Promise<ClassSession>;
  loadSessionAttendance: (groupId: string, sessionId: string) => Promise<Record<string, boolean>>;
  saveSessionAttendance: (groupId: string, sessionId: string, attendance: Record<string, boolean>) => Promise<void>;
  loadGroupSubscriptions: (groupId: string) => Promise<GroupSubscription[]>;
  recordGroupPayment: (groupId: string, payload: { studentId: string; amountPaid?: number | null; expiresAt?: string | null; notes?: string | null }) => Promise<GroupSubscription>;
  updateGroupSubscription: (studentId: string, subscriptionId: string, updates: { status?: 'active' | 'expired' | 'cancelled'; amountPaid?: number | null; expiresAt?: string | null; notes?: string | null }) => Promise<GroupSubscription>;
  loadGroupAnnouncements: (groupId: string) => Promise<GroupAnnouncement[]>;
  postGroupAnnouncement: (groupId: string, body: string) => Promise<GroupAnnouncement>;
  deleteGroupAnnouncement: (groupId: string, announcementId: string) => Promise<void>;
  loadGroupMaterials: (groupId: string) => Promise<GroupMaterial[]>;
  uploadGroupMaterial: (groupId: string, title: string, file: File) => Promise<GroupMaterial>;
  deleteGroupMaterial: (groupId: string, materialId: string) => Promise<void>;
  /** Mints a short-lived signed URL for a material. Works for teachers and enrolled students alike. */
  downloadMaterial: (materialId: string) => Promise<string>;
  /** Student-side group detail page payload. 404s for a group the caller isn't enrolled in. */
  loadStudentGroupDetail: (groupId: string) => Promise<StudentGroupDetail>;

  /** Staff (teacher/center_admin/superadmin): every homework in the center. Student: only their own currently-visible homework. */
  homework: HomeworkAssignment[];
  loadHomework: () => Promise<void>;
  createHomework: (formData: FormData) => Promise<void>;
  updateHomework: (id: string, updates: { title?: string; description?: string; visibleFrom?: string; visibleUntil?: string | null; groupIds?: string[]; groupDurationMinutes?: Record<string, number | null> }) => Promise<void>;
  deleteHomework: (id: string) => Promise<void>;
  startHomeworkPractice: (homework: HomeworkAssignment) => Promise<void>;

  studentPerformance: StudentPerformance | null;
  loadStudentPerformance: (studentId: string) => Promise<void>;
  teacherPerformance: TeacherPerformance | null;
  loadTeacherPerformance: () => Promise<void>;
  groupAnalytics: GroupAnalytics | null;
  loadGroupAnalytics: (groupId: string) => Promise<void>;

  // Question Bank Management
  allQuestions: Question[];
  addCustomQuestion: (question: Omit<Question, 'id'>) => Promise<void>;
  updateQuestion: (questionId: string, updates: Omit<Question, 'id'>) => Promise<void>;
  deleteQuestion: (questionId: string) => Promise<void>;

  // Subjects — live from GET /api/subjects: topics + totalQuestions are
  // server-computed real counts, NOT the old hardcoded src/data/subjects.ts
  // numbers. Falls back to the static SUBJECTS_DATA (imported as a last
  // resort) before the first successful fetch / on fetch failure, so
  // components never render with an undefined subject.
  subjects: SubjectInfo[];
  getSubjectInfo: (subjectId: SubjectId) => SubjectInfo;
  getTopicName: (topicId: string) => string;

  // Telegram Auth
  telegramUser: TelegramAuthUser | null;
  loginWithTelegram: (code: string) => Promise<void>;
  logoutTelegram: () => void;

  // Achievements
  achievements: Achievement[];
  /** Queue of achievements unlocked by the most recent practice/mock finish — consumed one at a time by AchievementUnlockedModal. */
  achievementQueue: Achievement[];
  dismissNextAchievement: () => void;

  /** New streak count to celebrate (full-screen fire animation), or null when there's nothing to show. Set right after a practice/mock finish bumps streakDays. */
  pendingStreakCelebration: number | null;
  dismissStreakCelebration: () => void;

  // Notifications
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;

  // Search Modal
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;

  /** True until the initial refresh-cookie session-restore attempt finishes. App.tsx shows a loading screen (not the login gate) while this is true, to avoid a login-screen flash for an already-logged-in visitor. */
  isAuthLoading: boolean;

  // Global Helper
  getQuestionById: (id: string) => Question | undefined;
}

const EMPTY_USER_PROFILE: UserProfile = {
  name: '',
  targetSubject: 'mathematics',
  targetGrade: '',
  avatar: null,
  xp: 0,
  streakDays: 0,
  lastActiveDate: new Date().toISOString().split('T')[0],
  dailyGoal: 30,
  todayQuestionsSolved: 0,
  totalQuestionsSolved: 0,
  totalTimeSpentSeconds: 0,
  totalMocksCompleted: 0,
  overallAccuracy: 0,
  enrolledSubjects: ['mathematics']
};

/** Friendly copy for the auth error codes routes/auth.ts's telegram/code endpoint returns. */
function loginErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'invalid_code_format':
        return "Kod 6 ta raqamdan iborat bo'lishi kerak.";
      case 'rate_limited':
        return "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring.";
      case 'invalid_or_expired_code':
        return "Kod noto'g'ri yoki muddati o'tgan.";
      default:
        return err.message || "Kirishda xatolik yuz berdi.";
    }
  }
  return err instanceof Error ? err.message : "Kirishda xatolik yuz berdi.";
}

function genericErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'missing_token' || err.code === 'invalid_or_expired_token') {
      return 'Your session expired — please log in again.';
    }
    return err.message || 'Something went wrong. Please try again.';
  }
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

// Persists the current top-level tab across a page refresh (see App.tsx —
// previously a reload always dumped every role back onto its default tab,
// losing whatever screen the user was on). Keyed per-role so a stale tab
// from a different role (e.g. superadmin dashboard preview, see below)
// never gets restored somewhere it doesn't exist.
const ACTIVE_TAB_STORAGE_KEY = 'dtm_active_tab';

// sessionStorage (not localStorage): survives a page refresh but not
// closing the tab/starting a fresh visit — exactly the "was I mid-solve a
// second ago" window this needs. Holds the id of the session it's safe to
// auto-resume straight into; cleared the moment the student intentionally
// navigates away from the practice tab (see the wrapped setActiveTab
// below), so coming back later shows the "continue solving" picker instead
// of silently dropping them back into whatever they last had open.
export const PRACTICE_RESUME_INTENT_KEY = 'dtm_practice_resume_intent';

const VALID_TABS_BY_ROLE: Record<UserRole, string[]> = {
  student: ['dashboard', 'lessons', 'exams', 'leaderboard', 'course_challenge', 'practice', 'mock_exams', 'history', 'courses', 'student_homework', 'english', 'profile', 'mistakes'],
  teacher: ['teacher_dashboard', 'teacher_groups', 'teacher_homework', 'teacher_performance', 'teacher_questions', 'business_settings', 'profile'],
  center_admin: ['teacher_dashboard', 'teacher_groups', 'teacher_homework', 'teacher_performance', 'teacher_questions', 'business_settings', 'profile'],
  superadmin: ['b2b_overview', 'b2b_centers', 'admin_questions', 'admin_access', 'admin_moderation', 'profile'],
};
const DEFAULT_TAB_BY_ROLE: Record<UserRole, string> = {
  student: 'dashboard',
  teacher: 'teacher_dashboard',
  center_admin: 'teacher_dashboard',
  superadmin: 'b2b_overview',
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTabRaw] = useState<string>(() => localStorage.getItem(ACTIVE_TAB_STORAGE_KEY) || 'dashboard');
  // Every setActiveTab call in this file and every consumer component goes
  // through this wrapper (not the raw setState above) — leaving the
  // practice tab for anything else clears the resume-intent flag so a later
  // return shows the "continue solving" picker instead of auto-resuming.
  const setActiveTab = useCallback((tab: string) => {
    if (tab !== 'practice') {
      sessionStorage.removeItem(PRACTICE_RESUME_INTENT_KEY);
    }
    setActiveTabRaw(tab);
  }, []);
  const [userRole, setUserRole] = useState<UserRole>('student');
  // The account's REAL server-verified role — never changed by
  // enterDashboardPreview/exitDashboardPreview below. Used to gate who can
  // see the preview switcher and what exitDashboardPreview restores to.
  const [realUserRole, setRealUserRole] = useState<UserRole>('student');
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile>(EMPTY_USER_PROFILE);
  // null = not loaded yet (don't show/hide the onboarding popup based on a
  // guess); true/false once GET /api/subject-onboarding/status answers.
  const [hasCompletedSubjectOnboarding, setHasCompletedSubjectOnboarding] = useState<boolean | null>(null);
  const [hasCompletedAvatarOnboarding, setHasCompletedAvatarOnboarding] = useState<boolean | null>(null);
  const [b2bGroups, setB2bGroups] = useState<B2BGroup[]>([]);
  const [b2bCenters, setB2bCenters] = useState<B2BCenter[]>([]);
  const [teachers, setTeachers] = useState<B2BTeacher[]>([]);
  const [allTeachers, setAllTeachers] = useState<B2BTeacher[]>([]);
  const [homework, setHomework] = useState<HomeworkAssignment[]>([]);
  const [studentPerformance, setStudentPerformance] = useState<StudentPerformance | null>(null);
  const [teacherPerformance, setTeacherPerformance] = useState<TeacherPerformance | null>(null);
  const [groupAnalytics, setGroupAnalytics] = useState<GroupAnalytics | null>(null);
  const studentPerformanceRequestRef = useRef(0);
  const groupAnalyticsRequestRef = useRef(0);
  const [questions, setQuestions] = useState<Question[]>([]);
  // The question bank can contain answer keys and other staff-only material.
  // Every account boundary advances this epoch so a response started by the
  // previous account cannot repopulate the cache after logout/account switch.
  const questionCacheEpochRef = useRef(0);
  const invalidatePrivilegedQuestionCache = useCallback(() => {
    questionCacheEpochRef.current += 1;
    setQuestions([]);
  }, []);
  const [mockExams, setMockExams] = useState<MockExamDefinition[]>([]);
  const [subjects, setSubjects] = useState<SubjectInfo[]>(() => Object.values(SUBJECTS_DATA));
  const [telegramUser, setTelegramUser] = useState<TelegramAuthUser | null>(null);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [wrongQuestionIds, setWrongQuestionIds] = useState<string[]>([]);
  const [practiceHistory, setPracticeHistory] = useState<PracticeResultSummary[]>([]);
  const [mockResults, setMockResults] = useState<MockExamResult[]>([]);
  const [activePracticeSession, setActivePracticeSession] = useState<PracticeSessionState | null>(null);
  const [unfinishedSessions, setUnfinishedSessions] = useState<UnfinishedPracticeSession[]>([]);
  const [isStartingPracticeSession, setIsStartingPracticeSession] = useState(false);
  const [startPracticeSessionError, setStartPracticeSessionError] = useState<string | null>(null);
  // Tracks in-flight PATCH .../answer requests so finishActivePracticeSession
  // can wait for all of them to land before asking the server to grade and
  // close out the session — otherwise a student answering the last question
  // and immediately hitting "Finish" can race the server, which computes the
  // result from whatever's already in practice_session_answers at that
  // instant and would silently score that last answer as unanswered/wrong.
  const pendingAnswerRequestsRef = useRef<Set<Promise<unknown>>>(new Set());
  // The server updates the session's aggregate time from its current row.
  // Serialize answer writes so two fast navigations cannot both read the same
  // base total and have the later response erase the earlier question's time.
  const answerPersistenceChainRef = useRef<Promise<void>>(Promise.resolve());
  // Per-question request counter guarding against out-of-order PATCH
  // responses — see updateActiveSessionAnswer.
  const answerRequestSeqRef = useRef<Map<string, number>>(new Map());
  const [practicePreset, setPracticePreset] = useState<{ subjectId?: SubjectId; topicId?: string; mode?: 'practice' | 'wrong_questions' | 'bookmarks' } | null>(null);
  const [pendingMockDef, setPendingMockDef] = useState<{ mockDef: MockExamDefinition; homeworkAssignmentId?: string } | null>(null);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [myGroups, setMyGroups] = useState<StudentGroup[]>([]);
  const [hasLoadedMyGroups, setHasLoadedMyGroups] = useState(false);
  const [achievementQueue, setAchievementQueue] = useState<Achievement[]>([]);
  const [pendingStreakCelebration, setPendingStreakCelebration] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  // ==========================================================================
  // Loaders — each is best-effort: a failed background fetch logs to console
  // and leaves the relevant state at its empty default rather than throwing.
  // ==========================================================================

  const loadBookmarks = useCallback(async () => {
    try {
      const res = await api.get<{ bookmarks: string[] }>('/api/bookmarks');
      setBookmarks(res.bookmarks);
    } catch (err) {
      console.error('Failed to load bookmarks', err);
    }
  }, []);

  const loadWrongQuestions = useCallback(async () => {
    try {
      const res = await api.get<{ wrongQuestionIds: string[] }>('/api/wrong-questions');
      setWrongQuestionIds(res.wrongQuestionIds);
    } catch (err) {
      console.error('Failed to load wrong questions', err);
    }
  }, []);

  const loadPracticeHistory = useCallback(async () => {
    try {
      const res = await api.get<{ items: PracticeResultSummary[]; total: number }>('/api/practice-history?limit=100');
      setPracticeHistory(res.items);
    } catch (err) {
      console.error('Failed to load practice history', err);
    }
  }, []);

  const loadActiveSession = useCallback(async () => {
    try {
      const res = await api.get<{ session: PracticeSessionState | null }>('/api/practice-sessions/active');
      setActivePracticeSession(res.session);
    } catch (err) {
      console.error('Failed to load active practice session', err);
    }
  }, []);

  const loadUnfinishedSessions = useCallback(async () => {
    try {
      const res = await api.get<{ items: UnfinishedPracticeSession[] }>('/api/practice-sessions/unfinished');
      setUnfinishedSessions(res.items);
    } catch (err) {
      console.error('Failed to load unfinished practice sessions', err);
    }
  }, []);

  const loadMockResults = useCallback(async () => {
    try {
      const res = await api.get<{ items: MockExamResult[]; total: number }>('/api/mock-results?limit=100');
      setMockResults(res.items);
    } catch (err) {
      console.error('Failed to load mock results', err);
    }
  }, []);

  const loadMockExams = useCallback(async () => {
    try {
      const res = await api.get<{ items: MockExamDefinition[] }>('/api/mock-exams');
      setMockExams(res.items);
    } catch (err) {
      console.error('Failed to load mock exams', err);
    }
  }, []);

  const loadQuestions = useCallback(async () => {
    const cacheEpoch = questionCacheEpochRef.current;
    try {
      const all: Question[] = [];
      let offset = 0;
      const limit = 100;
      // Cap the number of pages fetched so a runaway bank can't hang app
      // start; 10 pages * 100 = 1000 questions is comfortably above the
      // current syllabus size.
      for (let i = 0; i < 10; i++) {
        const res = await api.get<{ items: Question[]; total: number }>(`/api/questions?limit=${limit}&offset=${offset}`);
        if (cacheEpoch !== questionCacheEpochRef.current) return;
        all.push(...res.items);
        offset += limit;
        if (res.items.length === 0 || all.length >= res.total) break;
      }
      if (cacheEpoch === questionCacheEpochRef.current) setQuestions(all);
    } catch (err) {
      if (cacheEpoch !== questionCacheEpochRef.current) return;
      // Entering the safe dashboard preview can intentionally block an
      // in-flight background page from the real account. That is expected,
      // not a product error worth surfacing in the console.
      if (err instanceof Error && err.message.includes('Preview mode is read-only')) return;
      console.error('Failed to load questions', err);
    }
  }, []);

  const loadMyGroups = useCallback(async (): Promise<void> => {
    setHasLoadedMyGroups(false);
    try {
      const res = await api.get<{ items: StudentGroup[] }>('/api/my-groups');
      setMyGroups(res.items);
    } catch (err) {
      console.error('Failed to load my groups', err);
      setMyGroups([]);
    } finally {
      setHasLoadedMyGroups(true);
    }
  }, []);

  const loadStudentOnboardingState = useCallback(async (): Promise<void> => {
    const [subjectsResult, avatarResult] = await Promise.allSettled([
      api.get<{ completed: boolean }>('/api/subject-onboarding/status'),
      api.get<{ completed: boolean }>('/api/avatar-onboarding/status'),
    ]);
    if (subjectsResult.status === 'fulfilled') {
      setHasCompletedSubjectOnboarding(subjectsResult.value.completed);
    } else {
      console.error('Failed to load subject onboarding status', subjectsResult.reason);
    }
    if (avatarResult.status === 'fulfilled') {
      setHasCompletedAvatarOnboarding(avatarResult.value.completed);
    } else {
      console.error('Failed to load avatar onboarding status', avatarResult.reason);
    }
  }, []);

  const loadAchievements = useCallback(async (): Promise<Achievement[]> => {
    try {
      const res = await api.get<{ items: Achievement[] }>('/api/achievements');
      setAchievements(res.items);
      return res.items;
    } catch (err) {
      console.error('Failed to load achievements', err);
      return [];
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ items: NotificationItem[]; total: number; unreadCount: number }>('/api/notifications?limit=100');
      setNotifications(res.items);
    } catch (err) {
      console.error('Failed to load notifications', err);
    }
  }, []);

  const loadB2BGroups = useCallback(async () => {
    try {
      const res = await api.get<{ items: B2BGroup[] }>('/api/b2b/groups');
      setB2bGroups(res.items);
    } catch (err) {
      console.error('Failed to load B2B groups', err);
    }
  }, []);

  const loadB2BCenters = useCallback(async () => {
    try {
      const res = await api.get<{ items: B2BCenter[] }>('/api/b2b/centers');
      setB2bCenters(res.items);
    } catch (err) {
      console.error('Failed to load B2B centers', err);
    }
  }, []);

  // Own-center roster (center_admin's "Center Team" panel).
  const loadTeachers = useCallback(async () => {
    try {
      const res = await api.get<{ items: B2BTeacher[] }>('/api/b2b/teachers');
      setTeachers(res.items);
    } catch (err) {
      console.error('Failed to load teachers', err);
    }
  }, []);

  // Cross-tenant roster (platform superadmin's "Access & Permissions" tab).
  const loadAllTeachers = useCallback(async () => {
    try {
      const res = await api.get<{ items: B2BTeacher[] }>('/api/b2b/teachers/all');
      setAllTeachers(res.items);
    } catch (err) {
      console.error('Failed to load all teachers', err);
    }
  }, []);

  // Staff get the center-wide list, a student gets only their own
  // currently-visible homework — same endpoint choice logic as the
  // student/staff GET split throughout this file.
  const loadHomework = useCallback(async (roleOverride?: UserRole) => {
    try {
      const effectiveRole = roleOverride ?? userRole;
      const isStaff = effectiveRole === 'teacher' || effectiveRole === 'center_admin' || effectiveRole === 'superadmin';
      const res = await api.get<{ items: HomeworkAssignment[] }>(isStaff ? '/api/b2b/homework' : '/api/homework');
      setHomework(res.items);
    } catch (err) {
      console.error('Failed to load homework', err);
    }
  }, [userRole]);

  // Public catalog — no auth required, and loaded regardless of login state
  // so a logged-out visitor still sees real subject/topic data. Real
  // per-topic/per-subject `questionCount`/`totalQuestions` come from here;
  // falls back to the static SUBJECTS_DATA import (already the initial
  // state) on failure rather than leaving subjects empty.
  const loadSubjects = useCallback(async () => {
    try {
      const res = await api.get<{ items: SubjectInfo[] }>('/api/subjects');
      setSubjects(res.items);
    } catch (err) {
      console.error('Failed to load subjects', err);
    }
  }, []);

  const loadUserScopedData = useCallback(
    async (role: UserRole) => {
      // Hydrate only the data the signed-in role can actually use. The old
      // common batch made every teacher/admin wait on the full student history
      // and a 1,000-question cache before their dashboard became useful.
      const tasks: Promise<unknown>[] = [loadNotifications()];
      if (role === 'student') {
        // Do not hydrate the arbitrary 1,000-question cache at login. Student
        // review/bookmark/mock screens fetch their exact IDs, and topic search
        // uses the lightweight subject catalog. This keeps first paint fast.
        tasks.push(
          loadBookmarks(),
          loadWrongQuestions(),
          loadPracticeHistory(),
          loadActiveSession(),
          loadUnfinishedSessions(),
          loadMockResults(),
          loadMockExams(),
          loadAchievements(),
          loadHomework(role),
          loadMyGroups()
        );
      }
      if (role === 'teacher' || role === 'center_admin' || role === 'superadmin') {
        tasks.push(loadB2BGroups());
      }
      if (role === 'center_admin') {
        tasks.push(loadTeachers());
      }
      if (role === 'superadmin') {
        void loadQuestions();
        tasks.push(loadB2BCenters());
        tasks.push(loadAllTeachers());
      }
      await Promise.allSettled(tasks);
    },
    [
      loadBookmarks,
      loadWrongQuestions,
      loadPracticeHistory,
      loadActiveSession,
      loadUnfinishedSessions,
      loadMockResults,
      loadMockExams,
      loadQuestions,
      loadAchievements,
      loadNotifications,
      loadHomework,
      loadMyGroups,
      loadB2BGroups,
      loadB2BCenters,
      loadTeachers,
      loadAllTeachers,
    ]
  );

  // Persist the tab across refreshes (see ACTIVE_TAB_STORAGE_KEY above).
  useEffect(() => {
    localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
  }, [activeTab]);

  // Called once role is known (mount session-restore, and switchRole) — the
  // tab persisted from localStorage might belong to a different role
  // (different account on the same browser, or a stale value from before
  // logout), so it's only kept if valid for THIS role.
  const restoreActiveTabForRole = (role: UserRole) => {
    // The address bar wins over the tab remembered in localStorage: this runs
    // after /auth/me, i.e. after useTabRoute may already have applied the URL,
    // and restoring the stored tab here painted a deep link (/profile,
    // /history...) with the previous visit's view under the right nav item.
    const valid = VALID_TABS_BY_ROLE[role];
    const fromUrl = window.location.pathname === '/'
      ? DEFAULT_TAB_BY_ROLE[role]
      : Object.entries(TAB_TO_PATH).find(([tab, path]) => path === window.location.pathname && valid.includes(tab))?.[0];
    setActiveTab(fromUrl ?? (valid.includes(activeTab) ? activeTab : DEFAULT_TAB_BY_ROLE[role]));
  };

  // ==========================================================================
  // Mount: recover session via the refresh cookie, then hydrate state.
  // ==========================================================================

  useEffect(() => {
    loadSubjects();

    (async () => {
      try {
        const restored = await initSession();
        if (!restored) return;

        const me = await api.get<{ telegramUser: TelegramAuthUser; userProfile: UserProfile }>('/api/auth/me');
        invalidatePrivilegedQuestionCache();
        setTelegramUser(me.telegramUser);
        setUserProfile(me.userProfile);
        setUserRole(me.telegramUser.role);
        setRealUserRole(me.telegramUser.role);
        restoreActiveTabForRole(me.telegramUser.role);

        if (me.telegramUser.role === 'student') void loadStudentOnboardingState();

        // The authenticated shell and role dashboard can render as soon as
        // /auth/me resolves. Secondary history, homework, achievements and
        // roster requests hydrate in the background instead of holding the
        // entire app behind a blank full-screen spinner.
        void loadUserScopedData(me.telegramUser.role);
      } catch (err) {
        console.error('Failed to restore session', err);
      } finally {
        setIsAuthLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dashboard preview — lets a real superadmin look at what the Student /
  // Teacher / Center Admin dashboard UIs look like, without exposing any
  // other person's real data. Deliberately does NOT call POST /api/auth/role
  // (that's the now-disabled dev role switcher above, and re-enabling
  // self-role-escalation would undo the privilege-escalation fix from
  // earlier this session) — the server-side JWT role never changes, so
  // every API call made during a preview still authenticates as the real
  // superadmin. Because a superadmin's own real B2B queries intentionally
  // return cross-tenant data (their whole job is platform oversight), the
  // b2bGroups/teachers/allTeachers/homework/studentPerformance/
  // teacherPerformance fields exposed through this context are masked to
  // empty/null while previewing (see the context value below) — so the
  // previewed dashboards render their normal "nothing yet" empty states
  // instead of real other-students'-data.
  const isDashboardPreview = previewRole !== null;

  const enterDashboardPreview = (role: UserRole) => {
    // Preview is deliberately restricted to a real, server-verified
    // superadmin. The target is also allow-listed so this helper cannot be
    // used as a back door to replace the real superadmin view. This remains a
    // client-only UI preview: the authenticated server role and JWT never
    // change.
    const previewableRoles: UserRole[] = ['student', 'teacher', 'center_admin'];
    if (realUserRole !== 'superadmin' || !previewableRoles.includes(role)) return;
    setApiPreviewReadOnly(true);
    setPreviewRole(role);
    setUserRole(role);
    restoreActiveTabForRole(role);
  };

  const exitDashboardPreview = () => {
    setApiPreviewReadOnly(false);
    setPreviewRole(null);
    setUserRole(realUserRole);
    restoreActiveTabForRole(realUserRole);
  };

  // Student Enrolled Subjects toggle
  const toggleEnrolledSubject = async (subjectId: SubjectId): Promise<void> => {
    if (!telegramUser) {
      throw new Error("Log in with Telegram to save your subject preferences.");
    }

    const current = userProfile.enrolledSubjects || [];
    const exists = current.includes(subjectId);
    if (exists && current.length <= 1) {
      throw new Error('Keep at least one subject enrolled.');
    }

    const optimistic = exists ? current.filter((s) => s !== subjectId) : [...current, subjectId];
    setUserProfile((prev) => ({ ...prev, enrolledSubjects: optimistic }));

    try {
      const res = await api.post<{ enrolledSubjects: SubjectId[] }>('/api/profile/enrolled-subjects/toggle', { subjectId });
      setUserProfile((prev) => ({ ...prev, enrolledSubjects: res.enrolledSubjects }));
    } catch (err) {
      console.error('Failed to toggle enrolled subject', err);
      setUserProfile((prev) => ({ ...prev, enrolledSubjects: current }));
      throw new Error(genericErrorMessage(err));
    }
  };

  const completeAvatarOnboarding = async (gender: 'male' | 'female', avatarEmoji: string | null): Promise<void> => {
    const profile = await api.post<UserProfile>('/api/avatar-onboarding/complete', { gender, avatarEmoji });
    setUserProfile(profile);
    setHasCompletedAvatarOnboarding(true);
  };

  const uploadAvatarOnboarding = async (gender: 'male' | 'female', file: File): Promise<void> => {
    const formData = new FormData();
    formData.append('avatar', file);
    formData.append('gender', gender);
    const profile = await api.post<UserProfile>('/api/avatar-onboarding/upload', formData);
    setUserProfile(profile);
    setHasCompletedAvatarOnboarding(true);
  };

  const completeSubjectOnboarding = async (subjects: SubjectId[]): Promise<void> => {
    const response = await api.post<{ enrolledSubjects: SubjectId[] }>('/api/subject-onboarding/complete', { subjects });
    setUserProfile((profile) => ({ ...profile, enrolledSubjects: response.enrolledSubjects }));
    setHasCompletedSubjectOnboarding(true);
  };

  // Profile functions
  // Rejects on failure (and reverts the optimistic update) so callers that
  // care — e.g. the exam-date picker — can show the user a real error
  // instead of the change silently reverting on next reload with no
  // explanation (the same class of bug toggleEnrolledSubject had).
  const updateUserProfile = async (updates: Partial<UserProfile>): Promise<void> => {
    const previous = userProfile;
    setUserProfile((prev) => ({ ...prev, ...updates }));
    try {
      const res = await api.patch<UserProfile>('/api/profile', updates);
      setUserProfile(res);
    } catch (err) {
      console.error('Failed to update profile', err);
      setUserProfile(previous);
      throw new Error(genericErrorMessage(err));
    }
  };

  // B2B Group creation
  const createB2BGroup = async (name: string, subjectId: SubjectId): Promise<void> => {
    try {
      const group = await api.post<B2BGroup>('/api/b2b/groups', { name, subjectId });
      setB2bGroups((prev) => [group, ...prev]);
    } catch (err) {
      console.error('Failed to create B2B group', err);
      throw new Error(genericErrorMessage(err));
    }
  };

  const updateB2BGroup = async (groupId: string, name: string): Promise<void> => {
    try {
      const group = await api.patch<B2BGroup>(`/api/b2b/groups/${groupId}`, { name });
      setB2bGroups((prev) => prev.map((g) => (g.id === groupId ? group : g)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const deleteB2BGroup = async (groupId: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/groups/${groupId}`);
      setB2bGroups((prev) => prev.filter((g) => g.id !== groupId));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Add student to B2B Group by Phone / Telegram
  const addStudentToGroup = async (groupId: string, phoneNumber: string, name: string, telegramUsername?: string): Promise<void> => {
    try {
      const student = await api.post<B2BGroupStudent>(`/api/b2b/groups/${groupId}/students`, {
        phoneNumber,
        name,
        telegramUsername
      });
      setB2bGroups((prev) =>
        prev.map((group) =>
          group.id === groupId
            ? {
                ...group,
                studentPhoneNumbers: [...group.studentPhoneNumbers, student.phoneNumber],
                students: [...group.students, student]
              }
            : group
        )
      );
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // studentId here is the B2BGroupStudent.id (group_students row id), not
  // the underlying profile id — matches what the roster UI already holds.
  const removeStudentFromGroup = async (groupId: string, studentId: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/groups/${groupId}/students/${studentId}`);
      setB2bGroups((prev) =>
        prev.map((group) =>
          group.id === groupId ? { ...group, students: group.students.filter((s) => s.id !== studentId) } : group
        )
      );
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const reassignStudentToGroup = async (groupId: string, studentId: string, newGroupId: string): Promise<void> => {
    try {
      const result = await api.patch<B2BGroupStudent>(`/api/b2b/groups/${groupId}/students/${studentId}/reassign`, { newGroupId });
      setB2bGroups((prev) =>
        prev.map((group) => {
          if (group.id === groupId) {
            return { ...group, students: group.students.filter((s) => s.id !== studentId) };
          }
          if (group.id === newGroupId) {
            return { ...group, students: [...group.students, result] };
          }
          return group;
        })
      );
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Add B2B Center
  // Throw-on-failure, same as updateB2BCenter/deleteB2BCenter right below —
  // this one used to be fire-and-forget with the error only logged to the
  // console, so a failed create (bad input, network blip, anything) looked
  // identical to a successful one from the superadmin's point of view: the
  // modal just closed with no center actually created and no explanation.
  const addB2BCenter = async (params: {
    centerName: string;
    city: string;
    contactPhone?: string;
    telegramAdmin?: string;
    tier?: 'starter' | 'professional' | 'enterprise';
    customPlan?: {
      maxStudents?: number;
      maxTeachers?: number;
      storageLimitGb?: number;
      apiRpsLimit?: number;
      concurrentLimit?: number;
      maxApiTokens?: number;
    };
  }): Promise<void> => {
    try {
      const center = await api.post<B2BCenter>('/api/b2b/centers', {
        centerName: params.centerName,
        city: params.city,
        contactPhone: params.contactPhone,
        telegramAdmin: params.telegramAdmin,
        tier: params.tier || 'starter',
        customPlan: params.customPlan,
      });
      setB2bCenters((prev) => [center, ...prev]);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Update/Delete B2B Center — real Suspend/Activate/Delete actions for the
  // superadmin's B2B Centers tab (previously mutated a local-only array that
  // never touched the backend). Throw-on-failure so the UI can show a real
  // error instead of silently pretending the action worked.
  const updateB2BCenter = async (
    id: string,
    updates: { centerName?: string; city?: string; contactPhone?: string; telegramAdmin?: string; status?: 'active' | 'pending' | 'suspended' }
  ): Promise<void> => {
    try {
      const center = await api.patch<B2BCenter>(`/api/b2b/centers/${id}`, updates);
      setB2bCenters((prev) => prev.map((c) => (c.id === id ? center : c)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const deleteB2BCenter = async (id: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/centers/${id}`);
      setB2bCenters((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Invite/promote/demote/revoke a teacher — real actions backing the
  // "Center Team" panel (center_admin) and the superadmin's "Access &
  // Permissions" tab (previously entirely hardcoded fake data).
  const inviteTeacher = async (params: {
    phoneNumber: string;
    name?: string;
    telegramUsername?: string;
    role?: 'teacher' | 'center_admin';
    centerId?: string;
    teachingSubject?: SubjectId | null;
  }): Promise<void> => {
    try {
      const teacher = await api.post<B2BTeacher>('/api/b2b/teachers', params);
      setTeachers((prev) => [...prev, teacher]);
      if (userRole === 'superadmin') setAllTeachers((prev) => [teacher, ...prev]);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const updateTeacherRole = async (id: string, role: 'teacher' | 'center_admin'): Promise<void> => {
    try {
      const teacher = await api.patch<B2BTeacher>(`/api/b2b/teachers/${id}/role`, { role });
      setTeachers((prev) => prev.map((t) => (t.id === id ? teacher : t)));
      setAllTeachers((prev) => prev.map((t) => (t.id === id ? teacher : t)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const removeTeacher = async (id: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/teachers/${id}`);
      setTeachers((prev) => prev.filter((t) => t.id !== id));
      setAllTeachers((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Superadmin-only — a teacher does not pick their own subject.
  const updateTeacherSubject = async (id: string, subjectId: SubjectId | null): Promise<void> => {
    try {
      const teacher = await api.patch<B2BTeacher>(`/api/b2b/teachers/${id}/subject`, { teachingSubject: subjectId });
      setTeachers((prev) => prev.map((t) => (t.id === id ? teacher : t)));
      setAllTeachers((prev) => prev.map((t) => (t.id === id ? teacher : t)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const uploadGroupCover = async (groupId: string, file: File): Promise<void> => {
    try {
      const formData = new FormData();
      formData.append('cover', file);
      const res = await api.post<{ coverImageUrl: string }>(`/api/b2b/groups/${groupId}/cover`, formData);
      setB2bGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, coverImageUrl: res.coverImageUrl } : g)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // --- Classroom -----------------------------------------------------------
  // Deliberately NOT cached in context state: these are per-group panels the
  // teacher opens one at a time, and stale schedule/payment data is worse
  // than a refetch. Each call returns its data to the caller, which owns the
  // local state — same shape as loadGroupAnalytics, just without the cache.

  const loadGroupSessions = async (groupId: string): Promise<ClassSession[]> => {
    try {
      const res = await api.get<{ items: ClassSession[] }>(`/api/b2b/groups/${groupId}/sessions`);
      return res.items;
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const createGroupSession = async (groupId: string, scheduledAt: string): Promise<ClassSession> => {
    try {
      return await api.post<ClassSession>(`/api/b2b/groups/${groupId}/sessions`, { scheduledAt });
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const updateGroupSession = async (
    groupId: string,
    sessionId: string,
    updates: { scheduledAt?: string; cancelled?: boolean }
  ): Promise<ClassSession> => {
    try {
      return await api.patch<ClassSession>(`/api/b2b/groups/${groupId}/sessions/${sessionId}`, updates);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const loadSessionAttendance = async (groupId: string, sessionId: string): Promise<Record<string, boolean>> => {
    try {
      const res = await api.get<{ attendance: Record<string, boolean> }>(
        `/api/b2b/groups/${groupId}/sessions/${sessionId}/attendance`
      );
      return res.attendance ?? {};
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const saveSessionAttendance = async (
    groupId: string,
    sessionId: string,
    attendance: Record<string, boolean>
  ): Promise<void> => {
    try {
      await api.patch(`/api/b2b/groups/${groupId}/sessions/${sessionId}/attendance`, { attendance });
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const loadGroupSubscriptions = async (groupId: string): Promise<GroupSubscription[]> => {
    try {
      const res = await api.get<{ items: GroupSubscription[] }>(`/api/b2b/groups/${groupId}/subscriptions`);
      return res.items;
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const recordGroupPayment = async (
    groupId: string,
    payload: { studentId: string; amountPaid?: number | null; expiresAt?: string | null; notes?: string | null }
  ): Promise<GroupSubscription> => {
    try {
      return await api.post<GroupSubscription>(`/api/b2b/groups/${groupId}/subscriptions`, payload);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const updateGroupSubscription = async (
    studentId: string,
    subscriptionId: string,
    updates: { status?: 'active' | 'expired' | 'cancelled'; amountPaid?: number | null; expiresAt?: string | null; notes?: string | null }
  ): Promise<GroupSubscription> => {
    try {
      return await api.patch<GroupSubscription>(`/api/b2b/students/${studentId}/subscriptions/${subscriptionId}`, updates);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const loadGroupAnnouncements = async (groupId: string): Promise<GroupAnnouncement[]> => {
    try {
      const res = await api.get<{ items: GroupAnnouncement[] }>(`/api/b2b/groups/${groupId}/announcements`);
      return res.items;
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const postGroupAnnouncement = async (groupId: string, body: string): Promise<GroupAnnouncement> => {
    try {
      return await api.post<GroupAnnouncement>(`/api/b2b/groups/${groupId}/announcements`, { body });
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const deleteGroupAnnouncement = async (groupId: string, announcementId: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/groups/${groupId}/announcements/${announcementId}`);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const loadGroupMaterials = async (groupId: string): Promise<GroupMaterial[]> => {
    try {
      const res = await api.get<{ items: GroupMaterial[] }>(`/api/b2b/groups/${groupId}/materials`);
      return res.items;
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const uploadGroupMaterial = async (groupId: string, title: string, file: File): Promise<GroupMaterial> => {
    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('file', file);
      return await api.post<GroupMaterial>(`/api/b2b/groups/${groupId}/materials`, formData);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const deleteGroupMaterial = async (groupId: string, materialId: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/groups/${groupId}/materials/${materialId}`);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const downloadMaterial = async (materialId: string): Promise<string> => {
    try {
      const res = await api.get<{ url: string }>(`/api/b2b/materials/${materialId}/download`);
      return res.url;
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const loadStudentGroupDetail = async (groupId: string): Promise<StudentGroupDetail> => {
    try {
      return await api.get<StudentGroupDetail>(`/api/my-groups/${groupId}`);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Homework — staff (teacher/center_admin/superadmin) get the center-wide
  // list from /api/b2b/homework; a student gets only their own
  // currently-visible homework from /api/homework. Same shape either way
  // (HomeworkAssignment), just different optional fields populated.
  const createHomework = async (formData: FormData): Promise<void> => {
    try {
      const created = await api.post<HomeworkAssignment>('/api/b2b/homework', formData);
      setHomework((prev) => [created, ...prev]);
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const updateHomework = async (
    id: string,
    updates: { title?: string; description?: string; visibleFrom?: string; visibleUntil?: string | null; groupIds?: string[]; groupDurationMinutes?: Record<string, number | null> }
  ): Promise<void> => {
    try {
      const updated = await api.patch<HomeworkAssignment>(`/api/b2b/homework/${id}`, updates);
      setHomework((prev) => prev.map((h) => (h.id === id ? updated : h)));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  const deleteHomework = async (id: string): Promise<void> => {
    try {
      await api.delete(`/api/b2b/homework/${id}`);
      setHomework((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      throw new Error(genericErrorMessage(err));
    }
  };

  // Topic-practice homework only — the exact question set was fixed at
  // creation time server-side, so this is a thin wrapper around the normal
  // practice-session start that just also passes homeworkAssignmentId
  // through (see POST /api/practice-sessions's homework branch).
  const startHomeworkPractice = async (hw: HomeworkAssignment): Promise<void> => {
    try {
      const session = await api.post<PracticeSessionState>('/api/practice-sessions', {
        subjectId: hw.subjectId,
        topicId: 'all',
        difficulty: 'mixed',
        totalQuestions: hw.questionIds.length || 1,
        mode: 'practice',
        homeworkAssignmentId: hw.id
      });
      setActivePracticeSession(session);
      sessionStorage.setItem(PRACTICE_RESUME_INTENT_KEY, session.id);
      setActiveTab('practice');
    } catch (err) {
      console.error('Failed to start homework practice session', err);
      throw new Error(genericErrorMessage(err));
    }
  };

  // Mock-kind homework: find the real mock definition and hand it to
  // MockExamsContainer via pendingMockDef — the container consumes it once
  // (auto-starts, clears it) and threads homeworkAssignmentId through to
  // MockExamSession so the eventual result gets tagged.
  const startHomeworkMock = (hw: HomeworkAssignment) => {
    const mockDef = mockExams.find((m) => m.id === hw.mockExamId);
    if (!mockDef) {
      console.error('Homework references a mock exam that is not visible to this student', hw.mockExamId);
      return;
    }
    setPendingMockDef({
      mockDef: hw.durationMinutesOverride ? { ...mockDef, durationMinutes: hw.durationMinutesOverride } : mockDef,
      homeworkAssignmentId: hw.id,
    });
    setActiveTab('mock_exams');
  };

  const loadStudentPerformance = async (studentId: string): Promise<void> => {
    const requestId = ++studentPerformanceRequestRef.current;
    setStudentPerformance(null);
    try {
      const res = await api.get<StudentPerformance>(`/api/b2b/students/${studentId}/performance`);
      if (requestId === studentPerformanceRequestRef.current) setStudentPerformance(res);
    } catch (err) {
      console.error('Failed to load student performance', err);
      if (requestId === studentPerformanceRequestRef.current) setStudentPerformance(null);
    }
  };

  const loadTeacherPerformance = useCallback(async () => {
    try {
      const res = await api.get<TeacherPerformance>('/api/b2b/teachers/me/performance');
      setTeacherPerformance(res);
    } catch (err) {
      console.error('Failed to load teacher performance', err);
    }
  }, []);

  const loadGroupAnalytics = async (groupId: string): Promise<void> => {
    const requestId = ++groupAnalyticsRequestRef.current;
    setGroupAnalytics(null);
    try {
      const res = await api.get<GroupAnalytics>(`/api/b2b/groups/${groupId}/analytics`);
      if (requestId === groupAnalyticsRequestRef.current) setGroupAnalytics(res);
    } catch (err) {
      console.error('Failed to load group analytics', err);
      if (requestId === groupAnalyticsRequestRef.current) setGroupAnalytics(null);
    }
  };

  // Custom Question creation
  const addCustomQuestion = async (questionData: Omit<Question, 'id'>): Promise<void> => {
    const cacheEpoch = questionCacheEpochRef.current;
    const question = await api.post<Question>('/api/questions', questionData);
    if (cacheEpoch === questionCacheEpochRef.current) {
      setQuestions((prev) => [question, ...prev]);
    }
  };

  const updateQuestion = async (questionId: string, updates: Omit<Question, 'id'>): Promise<void> => {
    const cacheEpoch = questionCacheEpochRef.current;
    const updated = await api.patch<Question>(`/api/questions/${questionId}`, updates);
    if (cacheEpoch === questionCacheEpochRef.current) {
      setQuestions((prev) => prev.map((q) => (q.id === questionId ? updated : q)));
    }
  };

  const deleteQuestion = async (questionId: string): Promise<void> => {
    const cacheEpoch = questionCacheEpochRef.current;
    const prevQuestions = questions;
    setQuestions((prev) => prev.filter((q) => q.id !== questionId));
    try {
      await api.delete(`/api/questions/${questionId}`);
    } catch (err) {
      if (cacheEpoch === questionCacheEpochRef.current) setQuestions(prevQuestions);
      throw err;
    }
  };

  // Custom Mock Exam creation
  const createCustomMockExam = async (def: Omit<MockExamDefinition, 'id'>): Promise<MockExamDefinition> => {
    const mock = await api.post<MockExamDefinition>('/api/mock-exams', def);
    setMockExams((prev) => [mock, ...prev]);
    return mock;
  };

  // Telegram Auth
  const loginWithTelegram = async (code: string): Promise<void> => {
    try {
      const res = await api.post<{
        accessToken: string;
        expiresIn: number;
        created: boolean;
        telegramUser: TelegramAuthUser;
        userProfile: UserProfile;
      }>('/api/auth/telegram/code', { code });

      invalidatePrivilegedQuestionCache();
      setAccessToken(res.accessToken);
      setTelegramUser(res.telegramUser);
      setUserProfile(res.userProfile);
      setUserRole(res.telegramUser.role);
      setRealUserRole(res.telegramUser.role);
      restoreActiveTabForRole(res.telegramUser.role);

      if (res.telegramUser.role === 'student') {
        setHasCompletedSubjectOnboarding(null);
        setHasCompletedAvatarOnboarding(null);
        await loadStudentOnboardingState();
      }

      await loadUserScopedData(res.telegramUser.role);
    } catch (err) {
      throw new Error(loginErrorMessage(err));
    }
  };

  const logoutTelegram = () => {
    setApiPreviewReadOnly(false);
    api.post('/api/auth/logout').catch((err) => console.error('Failed to log out', err));
    setAccessToken(null);
    invalidatePrivilegedQuestionCache();
    clearMockSessionDrafts();
    clearCurriculumDrafts();
    sessionStorage.removeItem(PRACTICE_RESUME_INTENT_KEY);
    localStorage.removeItem(ACTIVE_TAB_STORAGE_KEY);
    setActiveTab('dashboard');
    setPreviewRole(null);

    setTelegramUser(null);
    setUserRole('student');
    setRealUserRole('student');
    setUserProfile(EMPTY_USER_PROFILE);
    setHasCompletedSubjectOnboarding(null);
    setHasCompletedAvatarOnboarding(null);
    setBookmarks([]);
    setMyGroups([]);
    setHasLoadedMyGroups(false);
    setWrongQuestionIds([]);
    setPracticeHistory([]);
    setActivePracticeSession(null);
    setMockResults([]);
    setAchievements([]);
    setNotifications([]);
    setB2bGroups([]);
    setB2bCenters([]);
    setTeachers([]);
    setAllTeachers([]);
    setHomework([]);
    setStudentPerformance(null);
    setTeacherPerformance(null);
    setGroupAnalytics(null);
    setPendingMockDef(null);
  };

  // Bookmark functions
  const toggleBookmark = (questionId: string) => {
    const wasBookmarked = bookmarks.includes(questionId);
    setBookmarks((prev) => (wasBookmarked ? prev.filter((id) => id !== questionId) : [...prev, questionId]));

    (async () => {
      try {
        const res = await api.post<{ bookmarks: string[]; isBookmarked: boolean }>('/api/bookmarks/toggle', { questionId });
        setBookmarks(res.bookmarks);
      } catch (err) {
        console.error('Failed to toggle bookmark', err);
        setBookmarks((prev) => (wasBookmarked ? [...prev, questionId] : prev.filter((id) => id !== questionId)));
      }
    })();
  };

  const isBookmarked = (questionId: string) => bookmarks.includes(questionId);

  const reportQuestion = async (questionId: string, comment: string) => {
    await api.post('/api/question-reports', { questionId, comment });
  };

  // Wrong question functions
  const addWrongQuestion = (questionId: string) => {
    setWrongQuestionIds((prev) => (prev.includes(questionId) ? prev : [...prev, questionId]));
    (async () => {
      try {
        const res = await api.post<{ wrongQuestionIds: string[] }>('/api/wrong-questions', { questionId });
        setWrongQuestionIds(res.wrongQuestionIds);
      } catch (err) {
        console.error('Failed to add wrong question', err);
      }
    })();
  };

  const removeWrongQuestion = (questionId: string) => {
    setWrongQuestionIds((prev) => prev.filter((id) => id !== questionId));
    (async () => {
      try {
        const res = await api.delete<{ wrongQuestionIds: string[] }>(`/api/wrong-questions/${questionId}`);
        setWrongQuestionIds(res.wrongQuestionIds);
      } catch (err) {
        console.error('Failed to remove wrong question', err);
      }
    })();
  };

  // Helper to retrieve question from the loaded bank
  const getQuestionById = (id: string) => questions.find((q) => q.id === id);

  // Helper to resolve topic IDs to human-readable names by looking up in the
  // subject catalog, falling back to the slug-cleaned version if not found.
  const getTopicName = (topicId: string): string => {
    if (topicId === 'all') return 'Barcha mavzular';
    // Try to find the topic in all subjects
    for (const subject of subjects) {
      const topic = subject.topics.find((t) => t.id === topicId);
      if (topic) return topic.name;
    }
    // Fallback: clean the slug (remove subject prefix and uppercase)
    return topicId.replace(/^[^_]+_/, '').split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  };

  // Start a new practice session — selection logic (candidate filtering,
  // shuffling, visibility) lives server-side (see routes/student.ts), so this
  // awaits the created session rather than guessing at it locally.
  const startPracticeSession = (
    subjectId: SubjectId,
    topicId: string,
    difficulty: Difficulty,
    totalQuestions: number,
    mode: 'practice' | 'wrong_questions' | 'bookmarks' = 'practice',
    sequential = false
  ) => {
    setActiveTab('practice');
    if (userRole === 'student' && !userProfile.enrolledSubjects.includes(subjectId)) {
      setStartPracticeSessionError("Bu fan faol fanlaringizga kirmaydi. Profil orqali fanni qo'shing.");
      setIsStartingPracticeSession(false);
      return;
    }
    // Course Challenge's diverse selection can take a second or two (real
    // queries against ~2-8k questions per subject) — without a loading
    // flag, activeTab flips to 'practice' immediately while
    // activePracticeSession is still null, and PracticeContainer falls
    // through to rendering Question Bank for that whole gap. That's not a
    // redirect bug, it just looks exactly like one — the request was
    // always succeeding, just slowly, and starting Course Challenge twice
    // in a row (misreading each fresh Question Bank flash as "it didn't
    // start") looked identical to "randomly fails, works the 3rd time."
    setIsStartingPracticeSession(true);
    setStartPracticeSessionError(null);
    (async () => {
      try {
        const session = await api.post<PracticeSessionState>('/api/practice-sessions', {
          subjectId,
          topicId,
          difficulty,
          totalQuestions,
          mode,
          sequential
        });
        setActivePracticeSession(session);
        sessionStorage.setItem(PRACTICE_RESUME_INTENT_KEY, session.id);
      } catch (err) {
        console.error('Failed to start practice session', err);
        if (err instanceof ApiError && err.code === 'too_many_unfinished_sessions') {
          const limit = typeof err.body?.limit === 'number' ? err.body.limit : 10;
          setStartPracticeSessionError(`Tugallanmagan mashqlaringiz soni chegaraga yetdi (${limit} ta). Yangi mashq boshlashdan oldin yuqoridagi “Davom ettirish” ro‘yxatidan bittasini davom ettiring yoki o‘chiring.`);
          void loadUnfinishedSessions();
        } else {
          setStartPracticeSessionError(err instanceof Error ? err.message : "Mashqni boshlab bo'lmadi. Qaytadan urinib ko'ring.");
        }
      } finally {
        setIsStartingPracticeSession(false);
      }
    })();
  };

  // Called when a student picks a specific card off the "continue solving"
  // list (see loadUnfinishedSessions) instead of auto-resuming whichever was
  // most recent — fetches that one session in full and marks it safe to
  // auto-resume on a subsequent refresh, same as a freshly-started one.
  const resumePracticeSessionById = async (sessionId: string) => {
    setActiveTab('practice');
    setIsStartingPracticeSession(true);
    setStartPracticeSessionError(null);
    try {
      const res = await api.get<{ session: PracticeSessionState }>(`/api/practice-sessions/${sessionId}`);
      setActivePracticeSession(res.session);
      sessionStorage.setItem(PRACTICE_RESUME_INTENT_KEY, res.session.id);
    } catch (err) {
      console.error('Failed to resume practice session', err);
      setStartPracticeSessionError(err instanceof Error ? err.message : "Mashqni davom ettirib bo'lmadi. Qaytadan urinib ko'ring.");
    } finally {
      setIsStartingPracticeSession(false);
    }
  };

  const updateActiveSessionAnswer = async (
    questionId: string,
    selectedOptionId: 'A' | 'B' | 'C' | 'D' | null,
    isCorrect: boolean,
    timeSpentSeconds: number,
    answerText?: string,
    subPartAnswers?: Record<string, string>,
    options?: { dontKnow?: boolean }
  ) => {
    if (!activePracticeSession) return;
    const sessionId = activePracticeSession.id;
    const mode = activePracticeSession.mode;

    // Course Challenge lets a student change their pick before moving on —
    // every click fires its own PATCH, and network responses are not
    // guaranteed to land in the order they were sent. Without this guard, a
    // slower response for an earlier pick could arrive AFTER a faster
    // response for the student's actual latest pick and silently overwrite
    // it — the exact "I picked C and it changed back to B" bug. Each
    // question tracks its own request counter; a response is only applied
    // if it's still the most recent request issued for that question.
    const mySeq = (answerRequestSeqRef.current.get(questionId) ?? 0) + 1;
    answerRequestSeqRef.current.set(questionId, mySeq);

    const request = answerPersistenceChainRef.current.catch(() => undefined).then(async () => {
      const session = await api.patch<PracticeSessionState>(`/api/practice-sessions/${sessionId}/answer`, {
        questionId,
        selectedOptionId,
        answerText,
        subPartAnswers,
        isCorrect,
        timeSpentSeconds,
        ...(options?.dontKnow ? { dontKnow: true } : {})
      });
      if (answerRequestSeqRef.current.get(questionId) !== mySeq) return; // superseded by a newer pick — discard
      // Merge only this question's slice instead of replacing the whole
      // session — a second in-flight answer for a DIFFERENT question could
      // otherwise have its own (newer) state clobbered by this response
      // the moment it lands, regardless of arrival order.
      const updatedQuestion = session.questions.find((q) => q.id === questionId);
      const updatedAnswer = session.answers[questionId];
      if (updatedAnswer?.gradingStatus !== 'ungraded') {
        if (updatedAnswer && !updatedAnswer.isCorrect) setWrongQuestionIds((prev) => prev.includes(questionId) ? prev : [...prev, questionId]);
        else if (mode === 'wrong_questions') setWrongQuestionIds((prev) => prev.filter((id) => id !== questionId));
      }
      setActivePracticeSession((prev) => {
        if (!prev || prev.id !== session.id) return prev;
        return {
          ...prev,
          answers: updatedAnswer ? { ...prev.answers, [questionId]: updatedAnswer } : prev.answers,
          questions: updatedQuestion
            ? prev.questions.map((q) => (q.id === questionId ? updatedQuestion : q))
            : prev.questions,
          // Monotonically increasing server-side — max() means an
          // out-of-order response can never drag it backward.
          timeSpentSeconds: Math.max(prev.timeSpentSeconds, session.timeSpentSeconds)
        };
      });
    });
    answerPersistenceChainRef.current = request.then(() => undefined, () => undefined);
    pendingAnswerRequestsRef.current.add(request);
    void request.then(() => pendingAnswerRequestsRef.current.delete(request), () => pendingAnswerRequestsRef.current.delete(request));
    return request;
  };

  /**
   * Called right after a practice/mock finish refreshes the real profile —
   * `prevStreak`/`prevAchievements` must be captured BEFORE that refresh so
   * the comparison is against the pre-finish state, not the just-updated one.
   * Streak only ever changes once per day (see server/lib/streak.ts), so a
   * `streakDays` bump here always means "today's first activity" — that's
   * the fire-animation trigger. Achievements are diffed by `isUnlocked`
   * rather than trusting `unlockedAt` (server resyncs unlocked_at on every
   * call, so it can't be used to detect newness — see the TODO on
   * syncAchievementProgress in student.ts).
   */
  const celebrateAfterFinish = (prevStreak: number, prevAchievements: Achievement[], freshProfile: UserProfile) => {
    if (freshProfile.streakDays > prevStreak) {
      setPendingStreakCelebration(freshProfile.streakDays);
    }
    const prevUnlockedIds = new Set(prevAchievements.filter((a) => a.isUnlocked).map((a) => a.id));
    loadAchievements().then((newAchievements) => {
      const newlyUnlocked = newAchievements.filter((a) => a.isUnlocked && !prevUnlockedIds.has(a.id));
      if (newlyUnlocked.length > 0) {
        setAchievementQueue((prev) => [...prev, ...newlyUnlocked]);
      }
    });
  };

  const dismissNextAchievement = () => {
    setAchievementQueue((prev) => prev.slice(1));
  };

  const dismissStreakCelebration = () => {
    setPendingStreakCelebration(null);
  };

  const finishActivePracticeSession = async (): Promise<PracticeResultSummary | null> => {
    if (!activePracticeSession) return null;
    const sessionId = activePracticeSession.id;
    const prevStreak = userProfile.streakDays;
    const prevAchievements = achievements;
    await Promise.all(Array.from(pendingAnswerRequestsRef.current));
    const result = await api.post<PracticeResultSummary & { session: PracticeSessionState | null }>(
      `/api/practice-sessions/${sessionId}/finish`
    );
    setPracticeHistory((prev) => [result, ...prev.filter((r) => r.sessionId !== sessionId)]);
    if (result.masteryChange) primeMasteryChange(sessionId, result.masteryChange);
    invalidateRegistonData();
    setActivePracticeSession((prev) => prev?.id === sessionId ? (result.session ?? { ...prev, isCompleted: true }) : prev);
    // Result persistence has succeeded. A secondary dashboard refresh must not
    // turn that success into a failed submission or invite another XP award.
    void (async () => {
      try {
        const profile = await api.get<UserProfile>('/api/profile');
        setUserProfile(profile);
        await Promise.all([loadWrongQuestions(), loadUnfinishedSessions()]);
        celebrateAfterFinish(prevStreak, prevAchievements, profile);
      } catch (error) { console.error('Failed to refresh progress after saved result', error); }
    })();
    return result;
  };

  const cancelActivePracticeSession = () => {
    const sessionId = activePracticeSession?.id;
    setActivePracticeSession(null);
    sessionStorage.removeItem(PRACTICE_RESUME_INTENT_KEY);
    if (sessionId) {
      api
        .post(`/api/practice-sessions/${sessionId}/cancel`)
        .then(() => loadUnfinishedSessions())
        .catch((err) => console.error('Failed to cancel practice session', err));
    }
  };

  const discardUnfinishedSession = async (sessionId: string) => {
    setUnfinishedSessions((prev) => prev.filter((session) => session.id !== sessionId));
    try {
      await api.post(`/api/practice-sessions/${sessionId}/cancel`);
    } catch (err) {
      console.error('Failed to discard unfinished practice session', err);
    }
    await loadUnfinishedSessions();
  };

  const resumePracticeSession = () => {
    if (activePracticeSession) {
      sessionStorage.setItem(PRACTICE_RESUME_INTENT_KEY, activePracticeSession.id);
      setActiveTab('practice');
    }
  };

  // Returns the server's authoritative recomputed result — callers that
  // show the result immediately (MockExamSession) MUST use this return
  // value rather than the client-built `result` they passed in. The
  // client-side score in `result` is only ever a rough local estimate: the
  // server has always recomputed it for real from the actual answer key
  // (POST /api/mock-results), and since GET /api/questions now redacts
  // correctOptionId for a student on questions they haven't already
  // answered (see the question-bank scraping fix), a freshly-sampled mock
  // exam's `correctOptionId`s are usually absent client-side entirely —
  // `result.correctAnswers` here can be wildly wrong (often 0), and must
  // never be trusted for display.
  const addMockResult = async (result: MockExamResult): Promise<MockExamResult> => {
    const prevStreak = userProfile.streakDays;
    const prevAchievements = achievements;

    try {
      const saved = await api.post<MockExamResult>('/api/mock-results', {
        resultId: result.id,
        mockId: result.mockId,
        mockTitle: result.mockTitle,
        subjectId: result.subjectId,
        type: result.type,
        timeSpentSeconds: result.timeSpentSeconds,
        userAnswers: result.userAnswers,
        questionIds: result.questionIds,
        homeworkAssignmentId: result.homeworkAssignmentId,
        attemptId: result.attemptId
      });
      // Only publish the result after the server has persisted and graded it.
      // This prevents a failed request from briefly appearing as a completed
      // exam (and removes the rollback race from repeated retries).
      setMockResults((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
      invalidateRegistonData();
      try {
        const profile = await api.get<UserProfile>('/api/profile');
        setUserProfile(profile);
        celebrateAfterFinish(prevStreak, prevAchievements, profile);
      } catch (error) { console.error('Progress refresh deferred after saved mock', error); }
      return saved;
    } catch (err) {
      console.error('Failed to persist mock result', err);
      throw err;
    }
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    api.post(`/api/notifications/${id}/read`).catch((err) => console.error('Failed to mark notification as read', err));
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    api.post('/api/notifications/read-all').catch((err) => console.error('Failed to mark all notifications as read', err));
  };

  const unreadNotificationCount = notifications.filter((n) => !n.isRead).length;
  const previewUserProfile: UserProfile = isDashboardPreview
    ? {
        ...EMPTY_USER_PROFILE,
        name: 'Preview user',
        dailyGoal: 30,
        // Preview must model a real student's deliberately narrow study
        // selection; showing every subject here was teaching the wrong
        // product rule and made the mock-test picker look unrestricted.
        enrolledSubjects: ['mathematics'],
      }
    : userProfile;
  const previewTelegramUser: TelegramAuthUser | null = isDashboardPreview
    ? {
        id: 'preview-user',
        phoneNumber: '',
        name: 'Preview user',
        role: userRole,
        telegramUsername: '',
        avatar: null,
        avatarEmoji: '🧪',
      }
    : telegramUser;
  const previewSubjects = isDashboardPreview
    ? subjects.map((subject) => ({
        ...subject,
        topics: subject.topics.map((topic) => ({
          ...topic,
          attemptsCount: 0,
          avgAccuracy: 0,
        })),
      }))
    : subjects;

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        userRole,
        setUserRole,
        myGroups: isDashboardPreview ? [] : myGroups,
        hasLoadedMyGroups: isDashboardPreview ? true : hasLoadedMyGroups,
        loadMyGroups,
        realUserRole,
        isDashboardPreview,
        enterDashboardPreview,
        exitDashboardPreview,
        userProfile: previewUserProfile,
        updateUserProfile,
        toggleEnrolledSubject,
        hasCompletedSubjectOnboarding: isDashboardPreview ? true : hasCompletedSubjectOnboarding,
        completeSubjectOnboarding,
        hasCompletedAvatarOnboarding: isDashboardPreview ? true : hasCompletedAvatarOnboarding,
        completeAvatarOnboarding,
        uploadAvatarOnboarding,
        bookmarks: isDashboardPreview ? [] : bookmarks,
        toggleBookmark,
        isBookmarked,
        reportQuestion,
        wrongQuestionIds: isDashboardPreview ? [] : wrongQuestionIds,
        addWrongQuestion,
        removeWrongQuestion,
        activePracticeSession: isDashboardPreview ? null : activePracticeSession,
        isStartingPracticeSession,
        startPracticeSessionError,
        startPracticeSession,
        updateActiveSessionAnswer,
        finishActivePracticeSession,
        cancelActivePracticeSession,
        resumePracticeSession,
        unfinishedSessions: isDashboardPreview ? [] : unfinishedSessions,
        resumePracticeSessionById,
        discardUnfinishedSession,
        practiceHistory: isDashboardPreview ? [] : practiceHistory,
        practicePreset: isDashboardPreview ? null : practicePreset,
        setPracticePreset,
        pendingMockDef: isDashboardPreview ? null : pendingMockDef,
        setPendingMockDef,
        startHomeworkMock,
        allMockExams: isDashboardPreview ? mockExams.filter((mock) => mock.type !== 'b2b_custom') : mockExams,
        mockResults: isDashboardPreview ? [] : mockResults,
        addMockResult,
        createCustomMockExam,
        // Masked to empty/null while previewing — see enterDashboardPreview's
        // comment above for why (a real superadmin's own queries for these
        // are intentionally cross-tenant).
        b2bGroups: isDashboardPreview ? [] : b2bGroups,
        createB2BGroup,
        updateB2BGroup,
        deleteB2BGroup,
        addStudentToGroup,
        removeStudentFromGroup,
        reassignStudentToGroup,
        b2bCenters: isDashboardPreview ? [] : b2bCenters,
        addB2BCenter,
        updateB2BCenter,
        deleteB2BCenter,
        teachers: isDashboardPreview ? [] : teachers,
        allTeachers: isDashboardPreview ? [] : allTeachers,
        inviteTeacher,
        updateTeacherRole,
        removeTeacher,
        updateTeacherSubject,
        uploadGroupCover,
        loadGroupSessions,
        createGroupSession,
        updateGroupSession,
        loadSessionAttendance,
        saveSessionAttendance,
        loadGroupSubscriptions,
        recordGroupPayment,
        updateGroupSubscription,
        loadGroupAnnouncements,
        postGroupAnnouncement,
        deleteGroupAnnouncement,
        loadGroupMaterials,
        uploadGroupMaterial,
        deleteGroupMaterial,
        downloadMaterial,
        loadStudentGroupDetail,
        homework: isDashboardPreview ? [] : homework,
        loadHomework,
        createHomework,
        updateHomework,
        deleteHomework,
        startHomeworkPractice,
        studentPerformance: isDashboardPreview ? null : studentPerformance,
        loadStudentPerformance,
        teacherPerformance: isDashboardPreview ? null : teacherPerformance,
        loadTeacherPerformance,
        groupAnalytics: isDashboardPreview ? null : groupAnalytics,
        loadGroupAnalytics,
        allQuestions: isDashboardPreview ? questions.filter((question) => !question.isB2BCustom) : questions,
        addCustomQuestion,
        updateQuestion,
        deleteQuestion,
        subjects: previewSubjects,
        getSubjectInfo: (subjectId) => previewSubjects.find((subject) => subject.id === subjectId) ?? SUBJECTS_DATA[subjectId],
        getTopicName,
        telegramUser: previewTelegramUser,
        loginWithTelegram,
        logoutTelegram,
        achievements: isDashboardPreview ? [] : achievements,
        achievementQueue: isDashboardPreview ? [] : achievementQueue,
        dismissNextAchievement,
        pendingStreakCelebration: isDashboardPreview ? null : pendingStreakCelebration,
        dismissStreakCelebration,
        notifications: isDashboardPreview ? [] : notifications,
        unreadNotificationCount: isDashboardPreview ? 0 : unreadNotificationCount,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        isSearchOpen,
        setIsSearchOpen,
        isAuthLoading,
        getQuestionById
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

