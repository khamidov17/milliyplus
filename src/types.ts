export type SubjectId =
  | 'mathematics'
  | 'english'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'uzbek'
  | 'history'
  | 'geography'
  | 'computer_science'
  | 'russian'
  | 'uzbekistan_history';

export type UserRole = 'student' | 'teacher' | 'center_admin' | 'superadmin';

/**
 * A single question's difficulty. 'mixed' is deliberately absent: it is a
 * *selection* option for a practice run, never a property a stored question
 * can have (the DB enum has only these three).
 */
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';

/** What a practice run can be set to — the three real levels plus 'mixed'. */
export type Difficulty = QuestionDifficulty | 'mixed';

export interface Topic {
  id: string;
  subjectId: SubjectId;
  name: string;
  subtopics: string[];
  description: string;
  iconName?: string;
  /** Live count of questions in the bank for this topic (server-computed — NOT static syllabus copy). Used for accurate "X done / Y left" progress instead of the old hardcoded per-subject totalQuestions guess. */
  questionCount?: number;
  /** Platform-wide (every student, aggregated) total answers ever given for this topic — real, not per-current-user. */
  attemptsCount?: number;
  /** Platform-wide average accuracy (0-100) for this topic — the basis for the star rating shown on topic cards. */
  avgAccuracy?: number;
}

export interface SubjectInfo {
  id: SubjectId;
  name: string;
  uzName: string;
  color: string;
  bgColor: string;
  borderColor: string;
  icon: string;
  description: string;
  topics: Topic[];
  totalQuestions: number;
}

export interface QuestionSubPart {
  id: string;
  label: string;
  questionText: string;
  correctAnswers: string[];
  explanation?: string;
  /** Marks this sub-part is worth. The paper prints one `[N,N ball]` marker per sub-part; the question's own `points` is their sum. */
  points?: number;
}

export type EnglishQuestionModule = 'reading' | 'listening' | 'writing';
export type AuthoredQuestionType = 'multiple_choice' | 'short_answer' | 'essay';

export interface QuestionAuthoringContext {
  module?: EnglishQuestionModule;
  questionType?: AuthoredQuestionType;
  title?: string;
  instructions?: string;
  passageText?: string;
  /** Private Supabase Storage object path. Never an author-supplied URL. */
  audioStoragePath?: string;
  /** @deprecated Legacy external URLs are read-only; new authoring rejects them. */
  audioUrl?: string;
  transcript?: string;
  taskType?: string;
  minWords?: number;
  maxWords?: number;
  rubric?: string;
  acceptedAnswers?: string[];
}

export interface Question {
  id: string;
  subjectId: SubjectId;
  topicId: string;
  subtopic?: string;
  difficulty: QuestionDifficulty;
  questionText: string;
  questionUzText?: string;
  imageUrl?: string;
  svgDiagramType?: 'geometry_triangle' | 'physics_circuit' | 'chemistry_molecule' | 'biology_cell' | 'math_function' | 'physics_vectors';
  options: {
    id: 'A' | 'B' | 'C' | 'D';
    text: string;
  }[];
  /** Absent for a student caller on a question they haven't answered yet — see mapQuestionRow's revealAnswer param. Never absent for staff roles or already-answered questions. */
  correctOptionId?: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
  formulaHint?: string;
  createdById?: string;
  isB2BCustom?: boolean;
  /** Teacher-authored sharing boundary. `private` is visible only to its author/admins until explicitly assigned. */
  visibility?: 'private' | 'center';
  isOpenQuestion?: boolean;
  openAnswerType?: 'number' | 'text' | 'subparts';
  subParts?: QuestionSubPart[];
  /** Structured material used by English reading/listening/writing workspaces. */
  authoringContext?: QuestionAuthoringContext;
}

export interface UserAnswer {
  questionId: string;
  selectedOptionId: 'A' | 'B' | 'C' | 'D' | null;
  answerText?: string | null;
  gradingStatus?: 'graded' | 'ungraded';
  isCorrect: boolean;
  timeSpentSeconds: number;
  /** True when the student pressed Bilmayman: graded as answered-wrong, no option/text. */
  dontKnow?: boolean;
}

export interface PracticeSessionState {
  id: string;
  subjectId: SubjectId;
  topicId: string; // 'all' or topic id
  difficulty: Difficulty;
  totalQuestions: number;
  questions: Question[];
  currentIndex: number;
  answers: Record<string, UserAnswer>; // questionId -> UserAnswer
  isCompleted: boolean;
  startedAt: string;
  completedAt?: string;
  timeSpentSeconds: number;
  mode: 'practice' | 'wrong_questions' | 'bookmarks';
}

/** Lightweight card for the "continue solving" picker — no question rows, just enough to label and pick one (see GET /api/practice-sessions/unfinished). */
export interface UnfinishedPracticeSession {
  id: string;
  subjectId: SubjectId;
  topicId: string;
  difficulty: Difficulty;
  mode: 'practice' | 'wrong_questions' | 'bookmarks';
  totalQuestions: number;
  answeredCount: number;
  startedAt: string;
}

export interface PracticeResultSummary {
  ungradedCount?: number;
  sessionId: string;
  subjectId: SubjectId;
  topicName: string;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  accuracy: number;
  timeSpentSeconds: number;
  xpEarned: number;
  recommendedTopicId?: string;
  completedAt: string;
  /** From the underlying practice_sessions row — absent only if that row was ever hard-deleted. Used to tell a real Course Challenge run (topicId 'all' + difficulty 'mixed' + mode 'practice') apart from everything else, e.g. on the History page. */
  topicId?: string;
  mode?: 'practice' | 'wrong_questions' | 'bookmarks';
  difficulty?: Difficulty;
  /** Only on the POST .../finish response: per-topic and per-unit mastery before/after. null if it could not be computed. */
  masteryChange?: PracticeMasteryChange | null;
}

export interface MockExamDefinition {
  id: string;
  title: string;
  subjectId: SubjectId | 'all';
  type: 'mini' | 'full' | 'b2b_custom';
  questionCount: number;
  durationMinutes: number;
  description: string;
  passingScore: number;
  assignedGroupId?: string;
  createdByName?: string;
  /** Only meaningful for type='b2b_custom'. true = also visible to every same-subject teacher in the center, not just its creator/center_admin. */
  isPublic?: boolean;
  /** Ordered teacher-selected questions. Empty/absent keeps the standard random-sampling behavior. */
  fixedQuestionIds?: string[];
}

/** Open-answer submission in a mock. `subParts` is keyed by QuestionSubPart.id. */
export interface MockOpenAnswer {
  text?: string;
  subParts?: Record<string, string>;
}

/** An MCQ option id (the only shape papers imported before open-answer support ever used), or an open response. */
export type MockAnswerValue = 'A' | 'B' | 'C' | 'D' | null | MockOpenAnswer;

export interface MockExamResult {
  id: string;
  mockId: string;
  mockTitle: string;
  subjectId: SubjectId | 'all';
  type: 'mini' | 'full' | 'b2b_custom';
  score: number; // e.g. 88
  maxScore: number; // e.g. 100
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
  percentage: number;
  correctAnswers: number;
  wrongAnswers: number;
  unanswered: number;
  timeSpentSeconds: number;
  completedAt: string;
  topicBreakdown: Record<string, { correct: number; total: number }>;
  userAnswers: Record<string, MockAnswerValue>;
  questionIds: string[];
  /** Marks earned / available, summed server-side from questions.points. Undefined when no question in the paper was points-weighted. */
  pointsEarned?: number;
  pointsMax?: number;
  studentName?: string;
  /** Set when this mock was started from a homework card — tags the server-side result row so completion is a real join, not a guess. */
  homeworkAssignmentId?: string;
  /** Server-issued immutable exam attempt. Used only while submitting. */
  attemptId?: string;
}

export interface LeaderboardUser {
  id: string;
  name: string;
  avatar: string | null;
  /** Chosen cartoon-avatar emoji; takes visual precedence over `avatar`. Null when unset (the server sends null, not undefined). */
  avatarEmoji?: string | null;
  xp: number;
  streak: number;
  rank: number;
  badge: string;
  subject: SubjectId;
  isCurrentUser?: boolean;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** DB-driven — see achievement_category enum (0019_expand_achievements_schema.sql) for the live set. */
  category: string;
  targetValue: number;
  currentValue: number;
  isUnlocked: boolean;
  unlockedAt?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  type: 'exam' | 'goal' | 'streak' | 'mock' | 'achievement' | 'b2b';
  linkTo?: 'dashboard' | 'practice' | 'mock_exams' | 'leaderboard' | 'profile';
}

export interface UserProfile {
  name: string;
  targetSubject: SubjectId;
  targetGrade: string;
  avatar: string | null;
  /** A chosen cartoon-avatar emoji (e.g. "🐯") — takes visual precedence over `avatar` (a real photo URL) when set. See Avatar.tsx. */
  avatarEmoji?: string;
  xp: number;
  streakDays: number;
  lastActiveDate: string;
  dailyGoal: number; // e.g. 30 questions
  todayQuestionsSolved: number;
  totalQuestionsSolved: number;
  totalTimeSpentSeconds: number;
  totalMocksCompleted: number;
  overallAccuracy: number;
  phoneNumber?: string;
  telegramUsername?: string;
  enrolledSubjects: SubjectId[]; // Subjects student wants to see & practice
  /** Student-selected exam date (YYYY-MM-DD), null/undefined until they set one. Drives the Dashboard's real exam countdown. */
  targetExamDate?: string | null;
}

// B2B Group & Student interfaces
export interface B2BGroupStudent {
  id: string;
  name: string;
  phoneNumber: string;
  telegramUsername: string;
  joinedAt: string;
  totalSolved: number;
  accuracy: number;
  lastActive: string;
  mockScore?: number;
}

export interface B2BGroup {
  id: string;
  name: string;
  subjectId: SubjectId;
  centerName: string;
  teacherName: string;
  studentPhoneNumbers: string[];
  students: B2BGroupStudent[];
  createdAt: string;
  coverImageUrl?: string;
}

export interface B2BCenter {
  id: string;
  name: string;
  city: string;
  teacherCount: number;
  studentCount: number;
  status: 'active' | 'pending' | 'suspended';
  contactPhone: string;
  telegramAdmin: string;
  createdAt: string;
}

/** Subscription tier info: limits and resource tracking for a B2B center */
export interface B2BCenterTier {
  id: string;
  centerId: string;
  tier: 'starter' | 'professional' | 'enterprise';
  maxStudentsAllowed: number;
  maxTeachersAllowed: number;
  maxStorageGb: number;
  storageUsedGb: number;
  apiRpsLimit: number;
  concurrentRequestLimit: number;
  canBulkUpload: boolean;
  canScheduleReports: boolean;
  canApiAccess: boolean;
  maxApiTokens: number;
  /** Overage counters (migration 0041) — how far past the plan limit this center already is. */
  studentsOverageUsed: number;
  teachersOverageUsed: number;
  maxStudentsOverage: number;
  maxTeachersOverage: number;
  tierStartedAt: string;
  tierExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Dashboard view: tier + usage stats for superadmin */
export interface B2BCenterDashboard {
  center: B2BCenter;
  tier: B2BCenterTier;
  usage: {
    students: number;
    teachers: number;
    groups: number;
    storageGb: number;
  };
  percentages: {
    studentUsage: number; // 0-100
    teacherUsage: number; // 0-100
    storageUsage: number; // 0-100
  };
}

/** A teacher or center_admin's own team-management view of a peer in the same center (or, for the platform superadmin's cross-tenant view, any center). */
export interface B2BTeacher {
  id: string;
  name: string;
  phoneNumber: string;
  telegramUsername: string;
  role: 'teacher' | 'center_admin';
  teachingSubject: SubjectId | null;
  centerName?: string;
  createdAt: string;
}

export interface TelegramAuthUser {
  /** The caller's own profile id — needed to tell their own rows from others'. */
  id: string;
  phoneNumber: string;
  name: string;
  role: UserRole;
  telegramUsername: string;
  avatar: string | null;
  avatarEmoji?: string;
  centerName?: string;
  /** Only meaningful for teacher/center_admin roles — null until a superadmin assigns one. Never self-settable. */
  teachingSubject?: SubjectId | null;
  /** Center status: 'active', 'pending', or 'suspended'. Shows in UI if suspended. */
  centerStatus?: 'active' | 'pending' | 'suspended';
  /** Timestamp when this user account was suspended, null if active. */
  suspendedAt?: string | null;
}

export interface HomeworkGroupRef {
  groupId: string;
  groupName: string;
  /** Optional mock duration for this group; otherwise the test duration applies. */
  durationMinutesOverride?: number | null;
}

export interface HomeworkAssignment {
  id: string;
  title: string;
  description: string;
  kind: 'topic_practice' | 'mock_exam';
  subjectId: SubjectId;
  questionIds: string[];
  mockExamId: string | null;
  sourceFileUrl: string | null;
  visibleFrom: string;
  /** Null means there is no closing deadline. */
  visibleUntil: string | null;
  /** Resolved for the current student when their assigned group has an override. */
  durationMinutesOverride?: number | null;
  createdAt: string;
  createdByName?: string;
  groups: HomeworkGroupRef[];
  /** Present on the staff-facing list (GET /api/b2b/homework), absent on the student-facing one. */
  assignedCount?: number;
  completedCount?: number;
  /** Present only on the student-facing list (GET /api/homework). */
  completedByMe?: boolean;
}

export interface StudentPerformanceAttempt {
  questionId: string;
  questionText: string;
  selectedOptionId: string | null;
  answerText?: string | null;
  gradingStatus?: 'graded' | 'ungraded';
  isCorrect: boolean;
  timeSpentSeconds: number | null;
  answeredAt: string;
}

export interface StudentPerformanceTopic {
  topicId: string;
  topicName: string;
  attempted: number;
  accuracy: number;
  attempts: StudentPerformanceAttempt[];
}

export interface StudentPerformanceSubject {
  subjectId: SubjectId;
  subjectName: string;
  attempted: number;
  accuracy: number;
  topics: StudentPerformanceTopic[];
}

export interface StudentPerformance {
  studentId: string;
  studentName: string;
  totalAnswered: number;
  correctAnswers: number;
  accuracy: number | null;
  totalTimeSpentSeconds: number;
  averageTimePerAnswerSeconds: number | null;
  activeDays: number;
  lastActiveAt: string | null;
  cohortAverageAccuracy: number | null;
  accuracyVsCohort: number | null;
  cohortStudentCount: number;
  subjects: StudentPerformanceSubject[];
}

export interface TeacherPerformance {
  groupCount: number;
  activeStudents: number;
  avgAccuracy: number | null;
  passRate: number | null;
  weeklyTrend: { day: string; count: number; accuracy: number }[];
  topicBreakdown?: { topicId: string; accuracy: number; attempted: number }[];
  totalSolved: number;
}

export interface GroupAnalytics {
  perStudent: Record<string, { weakTopic: { topicId: string; accuracy: number; attempted: number } | null; strongTopic: { topicId: string; accuracy: number; attempted: number } | null; avgSpeedSeconds: number | null; totalAnswered: number }>;
  topicBreakdown: { topicId: string; attempted: number; accuracy: number }[];
  weeklyTrend: { day: string; count: number; accuracy: number }[];
  groupAvgAccuracy: number | null;
  groupPassRate: number | null;
  activeStudents7d: number;
  totalSolved: number;
}


/** A group the logged-in student belongs to (GET /api/my-groups). */
export interface StudentGroup {
  id: string;
  name: string;
  subjectId: SubjectId;
  coverImageUrl: string | null;
  teacherName: string | null;
  centerName: string | null;
  studentCount: number;
  joinedAt: string;
}

// ============================================================================
// Classroom — schedule, attendance, payments, announcements, materials
// (migrations 0034 / 0035 / 0043).
// ============================================================================

/** One scheduled class for a group. `cancelledAt` is a soft cancel: the row and its attendance survive. */
export interface ClassSession {
  id: string;
  groupId: string;
  teacherId: string;
  scheduledAt: string;
  heldAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
}

/** Teacher-authored notice posted to one group. */
export interface GroupAnnouncement {
  id: string;
  groupId: string;
  authorId: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

/** A file a teacher shared with a group. The download URL is minted on demand — see downloadMaterial. */
export interface GroupMaterial {
  id: string;
  groupId: string;
  uploadedBy: string;
  uploadedByName: string | null;
  title: string;
  fileType: string | null;
  createdAt: string;
}

/** One student's payment record for a group. */
export interface GroupSubscription {
  id: string;
  groupId: string;
  studentId: string;
  status: 'active' | 'expired' | 'cancelled';
  amountPaid: number | null;
  paidAt: string | null;
  expiresAt: string | null;
  renewalType: string;
  notes: string | null;
  createdAt: string;
}

/** Everything the student-side group detail page renders (GET /api/my-groups/:groupId). */
export interface StudentGroupDetail {
  group: {
    id: string;
    name: string;
    subjectId: SubjectId;
    coverImageUrl: string | null;
    teacherName: string | null;
    centerName: string | null;
    studentCount: number;
  };
  nextSession: { id: string; scheduledAt: string } | null;
  attendance: { attendedCount: number; heldCount: number };
  payment: {
    status: 'active' | 'expired' | 'cancelled';
    amountPaid: number | null;
    paidAt: string | null;
    expiresAt: string | null;
    notes: string | null;
  } | null;
  announcements: { id: string; body: string; createdAt: string; authorName: string | null }[];
  materials: { id: string; title: string; fileType: string | null; createdAt: string; uploadedByName: string | null }[];
  homework: {
    id: string;
    title: string;
    kind: string;
    subjectId: SubjectId;
    visibleFrom: string;
    visibleUntil: string;
    myScorePercent: number | null;
    classAveragePercent: number | null;
    completedCount: number;
    assignedCount: number;
  }[];
  upcomingDeadlines: { homeworkId: string; title: string; dueAt: string; daysLeft: number }[];
}

// ---------------------------------------------------------------------------
// Darslar — the unit -> topic curriculum tree (GET /api/curriculum).
// ---------------------------------------------------------------------------

/**
 * `started` is an *attempt* floor, not an accuracy one: under 5 answers the
 * accuracy figure is noise, so 3/3 is `started` and never `mastered`.
 */
export type MasteryLevel = 'untouched' | 'started' | 'weak' | 'learning' | 'strong' | 'mastered';

export interface TopicMastery {
  attempted: number;
  correct: number;
  accuracy: number;
  timeSpentSeconds: number;
  level: MasteryLevel;
}

export interface CurriculumTopic {
  id: string;
  subjectId: SubjectId;
  name: string;
  description: string;
  iconName: string | null;
  sortOrder: number;
  questionCount: number;
  hasExplanation: boolean;
  explanationUpdatedAt: string | null;
  /** Platform-wide, every student — NOT this caller. */
  attemptsCount: number;
  /** Platform-wide average accuracy (0-100) — NOT this caller. */
  avgAccuracy: number;
  /** null for an anonymous caller (`masteryIncluded: false`). */
  mastery: TopicMastery | null;
}

export interface CurriculumUnit {
  /** `'unassigned'` is the synthetic default unit — never a real editable row. */
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  isDefault: boolean;
  topicCount: number;
  questionCount: number;
  lessonCount: number;
  topics: CurriculumTopic[];
}

export interface CurriculumResponse {
  subjectId: SubjectId;
  /** false until the units migration is applied — everything arrives under one default unit. */
  unitsAvailable: boolean;
  masteryIncluded: boolean;
  items: CurriculumUnit[];
}

/** GET /api/curriculum/topics/:topicId. `explanation: ''` means no lesson written yet. */
export interface TopicLesson {
  id: string;
  subjectId: SubjectId;
  unitId: string | null;
  name: string;
  description: string;
  iconName: string | null;
  sortOrder: number;
  explanation: string;
  explanationUpdatedAt: string | null;
  questionCount: number;
  mastery: TopicMastery;
}

// ---------------------------------------------------------------------------
// Registon redesign data (GET /api/dashboard, mock progress, practice
// mastery change, hints). Client helpers: src/lib/registonApi.ts and the
// hooks in src/hooks/useRegiston.ts. Every shape is plain, render-ready data
// so presentational components can take it straight as props.
// ---------------------------------------------------------------------------

/** Milliy Sertifikat grade scale, lowest to highest: C, C+, B, B+, A, A+. */
export type CertificateGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C';

/**
 * `frozen` exists for the design's streak-freeze state but is never sent:
 * the product has no streak-freeze mechanic yet. `pending` = today, nothing
 * done yet (not a miss).
 */
export type StreakDayState = 'done' | 'frozen' | 'missed' | 'pending';

export interface StreakDay {
  /** YYYY-MM-DD, UTC calendar day (same clock as profiles.streak_days). */
  date: string;
  /** 0 = Monday (Du) ... 6 = Sunday (Ya). */
  weekday: number;
  state: StreakDayState;
  isToday: boolean;
}

/** "Imtihongacha" card. */
export interface DashboardCountdown {
  subjectId: SubjectId;
  /** profiles.target_exam_date; null when the student has not set one. */
  examDate: string | null;
  /** Whole days left (0 on exam day, negative once past); null without examDate. */
  daysLeft: number | null;
  /** First practice/mock activity day, or the account creation day before any activity. */
  preparationStartDate: string;
  preparationStartSource: 'first_activity' | 'account_created';
  /** Share of start->exam already elapsed, 0..1, for the progress bar; null without examDate. */
  preparationProgress: number | null;
  /** profiles.target_grade as the student set it ("Maqsad: A"). */
  targetGrade: string | null;
}

/** "Ketma-ket kunlar" card. */
export interface DashboardStreak {
  /** Streak held today (0 if the last active day is before yesterday). */
  current: number;
  /** Longest run found in the practice/mock history (never below `current`). */
  longest: number;
  /** Last 7 days, oldest first, ending today. */
  days: StreakDay[];
}

export interface WeeklyTimeDay {
  date: string;
  /** 0 = Monday ... 6 = Sunday. */
  weekday: number;
  seconds: number;
  isToday: boolean;
  isFuture: boolean;
}

/**
 * "Saytda o'tkazilgan vaqt" card: recorded study time per weekday of the
 * current Monday-Sunday week. It is study time from real server timers
 * (practice answers + mock results), not time-on-site tracking.
 */
export interface DashboardWeeklyTime {
  totalSeconds: number;
  days: WeeklyTimeDay[];
}

export interface AccuracyTrendPoint {
  date: string;
  /** null = no graded answer that day (draw a gap, not a zero). */
  accuracy: number | null;
  answered: number;
}

/** "To'g'ri javoblar ulushi, 30 kun" card. */
export interface DashboardAccuracyTrend {
  /** Accuracy over the last 30 days; null with no graded answers. */
  accuracy: number | null;
  previousAccuracy: number | null;
  /** Percentage points vs the previous 30 days (+16 => "+16%"); null if either window is empty. */
  change: number | null;
  /** 30 daily points, oldest first. */
  points: AccuracyTrendPoint[];
}

/** One row of "Fanlar bo'yicha daraja". */
export interface DashboardSubjectGrade {
  subjectId: SubjectId;
  /** null = below C (readiness < 46) or no readiness snapshot yet. */
  grade: CertificateGrade | null;
  /** Filled segments of a 6-segment bar: 0 = none, 1 = C ... 6 = A+. */
  gradeStep: number;
  /** subject_readiness_snapshots.readiness_score, 0-100; null with no snapshot. */
  readinessScore: number | null;
  confidence: 'insufficient' | 'building' | 'established' | 'strong' | null;
}

/** One row of "Bugungi reja" (max 3, in display order). */
export type DashboardPlanItem =
  | {
      kind: 'skill';
      subjectId: SubjectId;
      topicId: string;
      topicName: string;
      /** 'weak' = lowest-accuracy judged topic; 'next_in_curriculum' = first untouched topic when nothing is weak. */
      reason: 'weak' | 'next_in_curriculum';
      /** null for a never-attempted topic. */
      accuracy: number | null;
      /** Skill-window length (10). */
      questionCount: number;
    }
  | { kind: 'wrong_questions'; pendingCount: number }
  | { kind: 'mock'; mockId: string; title: string; sequenceNumber: number | null };

/** One row of "Zaif mavzular". */
export interface DashboardWeakTopic {
  topicId: string;
  topicName: string;
  subjectId: SubjectId;
  accuracy: number;
  attempted: number;
  correct: number;
  level: MasteryLevel;
}

/** "Umumiy statistika" card. */
export interface DashboardOverallStats {
  questionsSolved: number;
  /** profiles.overall_accuracy, 0-100. */
  accuracy: number;
  /** Topics at mastery level `mastered` (>= 5 answers, >= 90%). */
  masteredSkills: number;
  /** Global all-time XP rank among students; null if it could not be computed. */
  leaderboardRank: number | null;
  /** Places gained (+) or lost (-) over the last 7 days; null for accounts younger than that. */
  leaderboardRankChange: number | null;
}

/** GET /api/skills/recommended */
export interface SkillRecommendation {
  subjectId: SubjectId;
  topicId: string;
  topicName: string;
  reason: 'weak' | 'next_in_curriculum';
  accuracy: number | null;
}

/** GET /api/dashboard */
export interface DashboardData {
  generatedAt: string;
  /** Calendar used for every per-day figure. */
  timeZone: 'Asia/Tashkent';
  countdown: DashboardCountdown;
  streak: DashboardStreak;
  weeklyTime: DashboardWeeklyTime;
  accuracyTrend: DashboardAccuracyTrend;
  subjectGrades: DashboardSubjectGrade[];
  todayPlan: DashboardPlanItem[];
  weakTopics: DashboardWeakTopic[];
  mockProgress: MockSeriesSummary;
  stats: DashboardOverallStats;
  /** Same number as GET /api/wrong-questions/count. */
  wrongQuestionsCount: number;
}

export type MockProgressStatus = 'done' | 'available' | 'locked';

export interface MockResultBrief {
  resultId: string;
  grade: MockExamResult['grade'];
  score: number;
  maxScore: number;
  percentage: number;
  pointsEarned: number | null;
  pointsMax: number | null;
  completedAt: string;
}

/** One card on the mock list. */
export interface MockProgressItem {
  mockId: string;
  title: string;
  subjectId: SubjectId | 'all';
  questionCount: number;
  durationMinutes: number;
  /** N for the numbered standard maths papers (id `mock_math_<N>`); null otherwise. */
  sequenceNumber: number | null;
  status: MockProgressStatus;
  /** When locked: the mock that must be completed first ("Mock 8 dan keyin ochiladi"). */
  unlocksAfterMockId: string | null;
  unlocksAfterSequenceNumber: number | null;
  /** Latest completed result for this mock, if any. */
  lastResult: MockResultBrief | null;
  bestResult: MockResultBrief | null;
  attemptsCount: number;
  /** A live, not-yet-expired attempt exists (resume instead of start). */
  hasOpenAttempt: boolean;
}

/** Header stats for the numbered maths series ("7 / 50", "O'rtacha daraja", "Eng yaxshi natija", "Jami vaqt"). */
export interface MockSeriesSummary {
  subjectId: SubjectId;
  total: number;
  completed: number;
  lastGrade: MockExamResult['grade'] | null;
  averagePercentage: number | null;
  averageGrade: MockExamResult['grade'] | null;
  best: { mockId: string; sequenceNumber: number | null; grade: MockExamResult['grade']; percentage: number } | null;
  totalTimeSeconds: number;
  /** Latest result of each completed paper, oldest first (for the "Mock yo'li" mosaic). */
  results: { mockId: string; sequenceNumber: number | null; grade: MockExamResult['grade']; percentage: number; completedAt: string }[];
  /** First unlocked, not-yet-done paper; null when all are done or none exist. */
  next: MockProgressItem | null;
}

/** GET /api/mock-exams/progress */
export interface MockProgressResponse {
  items: MockProgressItem[];
  series: MockSeriesSummary;
}

export interface TopicMasterySnapshot {
  attempted: number;
  correct: number;
  accuracy: number;
  level: MasteryLevel;
}

/** One topic's mastery before vs after a practice session (skill window, Course Challenge). */
export interface TopicMasteryChange {
  topicId: string;
  topicName: string;
  subjectId: SubjectId;
  unitId: string | null;
  before: TopicMasterySnapshot;
  after: TopicMasterySnapshot;
  /** Level ordinal change ('started' and 'weak' rank equal). */
  direction: 'up' | 'down' | 'same';
  sessionCorrect: number;
  sessionTotal: number;
}

/** One unit block on the Course Challenge result. */
export interface UnitMasteryBreakdown {
  unitId: string;
  unitName: string;
  sortOrder: number;
  /** This session only. */
  correct: number;
  total: number;
  /** Unit mastery over every answer in its topics, before and after this session. */
  levelBefore: MasteryLevel;
  level: MasteryLevel;
  topics: TopicMasteryChange[];
}

/** POST /api/practice-sessions/:id/finish (`masteryChange`) and GET /api/practice-sessions/:id/mastery-change */
export interface PracticeMasteryChange {
  sessionId: string;
  topics: TopicMasteryChange[];
  units: UnitMasteryBreakdown[];
  summary: { improved: number; declined: number; unchanged: number };
}

/** GET /api/practice-sessions/:sessionId/questions/:questionId/hint */
export interface QuestionHint {
  questionId: string;
  /** null = no hint that can be shown without revealing the answer. */
  hint: string | null;
  source: 'formula_hint' | 'explanation' | null;
}
