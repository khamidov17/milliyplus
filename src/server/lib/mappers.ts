import { progressDay } from './progress';
import type {
  Achievement,
  B2BCenter,
  B2BCenterTier,
  B2BGroup,
  B2BGroupStudent,
  B2BTeacher,
  MockExamDefinition,
  MockExamResult,
  NotificationItem,
  PracticeResultSummary,
  PracticeSessionState,
  Question,
  QuestionSubPart,
  SubjectId,
  TelegramAuthUser,
  Topic,
  UserAnswer,
  UserProfile,
  UserRole,
} from '../../types';

// Every row shape below mirrors the snake_case columns in
// supabase/migrations/0001_init.sql; these are the only two places that
// should know both the DB shape and the wire (camelCase, matches
// src/types.ts) shape — every route imports from here instead of mapping
// inline, so the translation stays in one place as the schema evolves.

export interface ProfileRow {
  id: string;
  role: UserRole;
  center_id: string | null;
  telegram_id: number;
  telegram_username: string | null;
  phone_number: string | null;
  name: string;
  target_subject: SubjectId;
  target_grade: string;
  avatar: string | null;
  xp: number;
  streak_days: number;
  last_active_date: string;
  daily_goal: number;
  today_questions_solved: number;
  total_questions_solved: number;
  total_time_spent_seconds: number;
  total_mocks_completed: number;
  overall_accuracy: number;
  enrolled_subjects: SubjectId[];
  target_exam_date: string | null;
  study_plan: unknown;
  study_plan_generated_at: string | null;
  teaching_subject: SubjectId | null;
  gender: 'male' | 'female' | null;
  avatar_emoji: string | null;
  created_at: string;
  suspended_at: string | null;
}

/**
 * `today_questions_solved` only gets reset by activity (finishing a
 * practice session / mock exam) — see applyDailyActivity in lib/streak.ts
 * and the finish_practice_session RPC. A student who hasn't done anything
 * YET today still has yesterday's (or older) count sitting in the row, so
 * a plain passthrough would show that stale number on the Dashboard's
 * daily-goal ring until their first activity of the day. Zero it out here
 * at read time whenever last_active_date isn't actually today (Tashkent
 * calendar day, same convention as the RPCs and lib/progress.ts) — every route that
 * returns a profile goes through this mapper, so this is the one place
 * that needs the fix.
 */
function todayQuestionsSolvedForDisplay(row: ProfileRow): number {
  // `>=`: a row written on a later calendar than this server's is still today.
  return row.last_active_date >= progressDay(new Date()) ? row.today_questions_solved : 0;
}

export function mapProfileToUserProfile(row: ProfileRow): UserProfile {
  return {
    name: row.name,
    targetSubject: row.target_subject,
    targetGrade: row.target_grade,
    avatar: row.avatar,
    avatarEmoji: row.avatar_emoji ?? undefined,
    xp: row.xp,
    streakDays: row.streak_days,
    lastActiveDate: row.last_active_date,
    dailyGoal: row.daily_goal,
    todayQuestionsSolved: todayQuestionsSolvedForDisplay(row),
    totalQuestionsSolved: row.total_questions_solved,
    totalTimeSpentSeconds: row.total_time_spent_seconds,
    totalMocksCompleted: row.total_mocks_completed,
    overallAccuracy: Number(row.overall_accuracy),
    phoneNumber: row.phone_number ?? undefined,
    telegramUsername: row.telegram_username ?? undefined,
    enrolledSubjects: row.enrolled_subjects,
    targetExamDate: row.target_exam_date,
  };
}

export function mapProfileToTelegramAuthUser(row: ProfileRow, centerName: string | null, centerStatus?: 'active' | 'pending' | 'suspended' | null): TelegramAuthUser {
  return {
    // The caller's own profile id. Without it the client cannot tell its own
    // rows apart from anyone else's — TeacherQuestionBank's "my questions"
    // filter compared two undefineds and therefore matched everything.
    id: row.id,
    phoneNumber: row.phone_number ?? '',
    name: row.name,
    role: row.role,
    telegramUsername: row.telegram_username ?? '',
    avatar: row.avatar,
    avatarEmoji: row.avatar_emoji ?? undefined,
    centerName: centerName ?? undefined,
    teachingSubject: row.teaching_subject,
    centerStatus: centerStatus ?? undefined,
    suspendedAt: row.suspended_at ?? undefined,
  };
}

// ============================================================================
// Questions
// ============================================================================

export interface QuestionRow {
  id: string;
  subject_id: SubjectId;
  topic_id: string;
  subtopic: string | null;
  difficulty: 'easy' | 'medium' | 'hard';
  question_text: string;
  question_uz_text: string | null;
  image_url: string | null;
  svg_diagram_type: string | null;
  options: { id: 'A' | 'B' | 'C' | 'D'; text: string }[];
  correct_option_id: 'A' | 'B' | 'C' | 'D' | null;
  explanation: string;
  formula_hint: string | null;
  is_open_question: boolean;
  open_answer_type: string | null;
  sub_parts: QuestionSubPart[] | null;
  authoring_context: Question['authoringContext'] | null;
  is_b2b_custom: boolean;
  visibility: 'private' | 'center';
  created_by: string | null;
  center_id: string | null;
}

/**
 * `revealAnswer` defaults true (staff-facing callers: teacher/center_admin/
 * superadmin routes, and any internal call that already knows the caller is
 * entitled to see it) — routes reachable by a *student* caller must pass
 * `revealAnswer: false` unless that specific question has already been
 * answered by them. This is the fix for the bulk question-bank/answer-key
 * scraping vector: the top-level answer/explanation and equivalent nested
 * multipart/open-answer keys are the protect-worthy parts of a question row,
 * not the question prose itself.
 */
export function mapQuestionRow(row: QuestionRow, revealAnswer: boolean = true, includePrivateMediaPath: boolean = false): Question {
  // Every sub-part in the bank stores its sub-question under `prompt` (the
  // import format), while the client reads `questionText`. Without this the
  // a)/b) prompts were never shown anywhere: a student saw two empty
  // "Javobingiz" boxes. Fill questionText from prompt; keep both keys.
  const subParts = row.sub_parts?.map((raw) => {
    const legacyPrompt = (raw as QuestionSubPart & { prompt?: unknown }).prompt;
    const part: QuestionSubPart = raw.questionText || typeof legacyPrompt !== 'string'
      ? raw
      : { ...raw, questionText: legacyPrompt };
    return revealAnswer
      ? part
      : {
          ...part,
          correctAnswers: [],
          explanation: undefined,
        };
  });
  const authoringContext = row.authoring_context
    ? {
        ...row.authoring_context,
        // A listening transcript is an answer-equivalent representation of
        // the audio. Keep it behind the same reveal boundary as answer keys
        // so an unanswered student question cannot be solved by inspecting
        // the API payload. Staff callers still pass revealAnswer=true.
        transcript: revealAnswer ? row.authoring_context.transcript : undefined,
        acceptedAnswers: revealAnswer ? row.authoring_context.acceptedAnswers : undefined,
        // A writing rubric is student-facing task guidance, not an answer
        // key. Keeping it visible lets students understand the authored
        // word/task criteria before they submit; transcripts and accepted
        // answers remain protected until an answer is earned.
        rubric: row.authoring_context.rubric,
        // Storage object paths are implementation details. Only staff need
        // them to edit an authored item; students get a short-lived playback
        // URL from the dedicated authorized endpoint instead.
        audioStoragePath: includePrivateMediaPath ? row.authoring_context.audioStoragePath : undefined,
        audioUrl: includePrivateMediaPath ? row.authoring_context.audioUrl : undefined,
      }
    : undefined;

  return {
    id: row.id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    subtopic: row.subtopic ?? undefined,
    difficulty: row.difficulty,
    questionText: row.question_text,
    questionUzText: row.question_uz_text ?? undefined,
    imageUrl: row.image_url ?? undefined,
    svgDiagramType: (row.svg_diagram_type as Question['svgDiagramType']) ?? undefined,
    options: row.options,
    correctOptionId: revealAnswer ? row.correct_option_id ?? undefined : undefined,
    explanation: revealAnswer ? row.explanation : undefined,
    formulaHint: row.formula_hint ?? undefined,
    createdById: row.created_by ?? undefined,
    isB2BCustom: row.is_b2b_custom,
    visibility: row.visibility ?? 'center',
    isOpenQuestion: row.is_open_question,
    openAnswerType: (row.open_answer_type as Question['openAnswerType']) ?? undefined,
    subParts,
    authoringContext,
  };
}

// ============================================================================
// Topics
// ============================================================================

export interface TopicRow {
  id: string;
  subject_id: SubjectId;
  name: string;
  description: string;
  subtopics: string[];
  icon_name: string | null;
  // Optional on purpose: added by
  // 20260920130000_add_curriculum_units_and_lessons.sql, which may not be
  // applied yet. Every reader must cope with them being absent.
  unit_id?: string | null;
  sort_order?: number | null;
  explanation?: string | null;
  explanation_updated_at?: string | null;
}

export function mapTopicRow(row: TopicRow, questionCount?: number, engagement?: { attempts: number; avgAccuracy: number }): Topic {
  return {
    id: row.id,
    subjectId: row.subject_id,
    name: row.name,
    subtopics: row.subtopics,
    description: row.description,
    iconName: row.icon_name ?? undefined,
    questionCount,
    attemptsCount: engagement?.attempts,
    avgAccuracy: engagement?.avgAccuracy,
  };
}

// ============================================================================
// Practice sessions
// ============================================================================

export interface PracticeSessionRow {
  id: string;
  subject_id: SubjectId;
  topic_id: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
  mode: 'practice' | 'wrong_questions' | 'bookmarks';
  total_questions: number;
  question_ids: string[];
  current_index: number;
  is_completed: boolean;
  started_at: string;
  completed_at: string | null;
  time_spent_seconds: number;
  homework_assignment_id: string | null;
}

/**
 * questions must already be ordered to match row.question_ids (practice_sessions
 * stores only ids; the caller fetches+maps the full Question rows and reorders
 * them before calling this).
 */
export function mapPracticeSessionState(
  row: PracticeSessionRow,
  questions: Question[],
  answers: Record<string, UserAnswer>
): PracticeSessionState {
  return {
    id: row.id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    difficulty: row.difficulty,
    totalQuestions: row.total_questions,
    questions,
    currentIndex: row.current_index,
    answers,
    isCompleted: row.is_completed,
    startedAt: row.started_at,
    completedAt: row.completed_at ?? undefined,
    timeSpentSeconds: row.time_spent_seconds,
    mode: row.mode,
  };
}

export interface PracticeSessionAnswerRow {
  question_id: string;
  selected_option_id: 'A' | 'B' | 'C' | 'D' | null;
  answer_text: string | null;
  is_correct: boolean;
  time_spent_seconds: number;
  dont_know?: boolean;
}

export function mapPracticeSessionAnswers(rows: PracticeSessionAnswerRow[]): Record<string, UserAnswer> {
  const answers: Record<string, UserAnswer> = {};
  for (const row of rows) {
    answers[row.question_id] = {
      questionId: row.question_id,
      selectedOptionId: row.selected_option_id,
      answerText: row.answer_text,
      isCorrect: row.is_correct,
      timeSpentSeconds: row.time_spent_seconds,
      ...(row.dont_know ? { dontKnow: true } : {}),
    };
  }
  return answers;
}

export interface PracticeResultRow {
  ungraded_count?: number;
  session_id: string;
  subject_id: SubjectId;
  topic_name: string;
  total_questions: number;
  correct_answers: number;
  wrong_answers: number;
  accuracy: number;
  time_spent_seconds: number;
  xp_earned: number;
  recommended_topic_id: string | null;
  completed_at: string;
}

export function mapPracticeResultRow(row: PracticeResultRow): PracticeResultSummary {
  return {
    ungradedCount: row.ungraded_count ?? 0,
    sessionId: row.session_id,
    subjectId: row.subject_id,
    topicName: row.topic_name,
    totalQuestions: row.total_questions,
    correctAnswers: row.correct_answers,
    wrongAnswers: row.wrong_answers,
    accuracy: Number(row.accuracy),
    timeSpentSeconds: row.time_spent_seconds,
    xpEarned: row.xp_earned,
    recommendedTopicId: row.recommended_topic_id ?? undefined,
    completedAt: row.completed_at,
  };
}

// ============================================================================
// Mock exams
// ============================================================================

export interface MockExamDefinitionRow {
  id: string;
  title: string;
  subject_id: SubjectId | null;
  type: 'mini' | 'full' | 'b2b_custom';
  question_count: number;
  duration_minutes: number;
  description: string;
  passing_score: number;
  assigned_group_id: string | null;
  created_by: string | null;
  is_public: boolean;
  fixed_question_ids: string[];
  center_id?: string | null;
}

export function mapMockExamDefinitionRow(row: MockExamDefinitionRow, createdByName: string | null): MockExamDefinition {
  return {
    id: row.id,
    title: row.title,
    subjectId: row.subject_id ?? 'all',
    type: row.type,
    questionCount: row.question_count,
    durationMinutes: row.duration_minutes,
    description: row.description,
    passingScore: row.passing_score,
    assignedGroupId: row.assigned_group_id ?? undefined,
    createdByName: createdByName ?? undefined,
    isPublic: row.is_public,
    fixedQuestionIds: row.fixed_question_ids ?? [],
  };
}

export interface MockExamResultRow {
  id: string;
  mock_id: string;
  mock_title: string;
  subject_id: SubjectId | null;
  type: 'mini' | 'full' | 'b2b_custom';
  score: number;
  max_score: number;
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
  percentage: number;
  correct_answers: number;
  wrong_answers: number;
  unanswered: number;
  time_spent_seconds: number;
  topic_breakdown: Record<string, { correct: number; total: number }>;
  user_answers: Record<string, 'A' | 'B' | 'C' | 'D' | null>;
  question_ids: string[];
  points_earned: number | string | null;
  points_max: number | string | null;
  completed_at: string;
}

export function mapMockExamResultRow(row: MockExamResultRow): MockExamResult {
  return {
    id: row.id,
    mockId: row.mock_id,
    mockTitle: row.mock_title,
    subjectId: row.subject_id ?? 'all',
    type: row.type,
    score: row.score,
    maxScore: row.max_score,
    grade: row.grade,
    percentage: Number(row.percentage),
    correctAnswers: row.correct_answers,
    wrongAnswers: row.wrong_answers,
    unanswered: row.unanswered,
    timeSpentSeconds: row.time_spent_seconds,
    completedAt: row.completed_at,
    topicBreakdown: row.topic_breakdown,
    userAnswers: row.user_answers,
    questionIds: row.question_ids,
    pointsEarned: row.points_earned === null || row.points_earned === undefined ? undefined : Number(row.points_earned),
    pointsMax: row.points_max === null || row.points_max === undefined ? undefined : Number(row.points_max),
  };
}

// ============================================================================
// Achievements
// ============================================================================

export interface AchievementDefinitionRow {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: string;
  target_value: number;
  subject_id: SubjectId | null;
  subject_group: string | null;
  difficulty: 'easy' | 'medium' | 'hard' | null;
  threshold_percent: number | null;
  mock_type: 'mini' | 'full' | 'b2b_custom' | null;
}

export interface UserAchievementRow {
  achievement_id: string;
  current_value: number;
  is_unlocked: boolean;
  unlocked_at: string | null;
}

export function mapAchievement(def: AchievementDefinitionRow, userRow: UserAchievementRow | null): Achievement {
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    icon: def.icon,
    category: def.category,
    targetValue: def.target_value,
    currentValue: userRow?.current_value ?? 0,
    isUnlocked: userRow?.is_unlocked ?? false,
    unlockedAt: userRow?.unlocked_at ?? undefined,
  };
}

// ============================================================================
// Notifications
// ============================================================================

export interface NotificationRow {
  id: string;
  title: string;
  message: string;
  type: 'exam' | 'goal' | 'streak' | 'mock' | 'achievement' | 'b2b';
  link_to: 'dashboard' | 'practice' | 'mock_exams' | 'leaderboard' | 'profile' | null;
  is_read: boolean;
  created_at: string;
}

export function mapNotificationRow(row: NotificationRow): NotificationItem {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    // Relative "X minutes ago" formatting is a client concern (see
    // API_CONTRACT.md Notifications section); the wire value is the raw ISO
    // timestamp like every other timestamp in this API.
    timestamp: row.created_at,
    isRead: row.is_read,
    type: row.type,
    linkTo: row.link_to ?? undefined,
  };
}

// ============================================================================
// B2B — Centers, Groups, Group Students
// ============================================================================

export interface CenterRow {
  id: string;
  name: string;
  city: string;
  status: 'active' | 'pending' | 'suspended';
  contact_phone: string | null;
  telegram_admin: string | null;
  created_at: string;
}

/** Row shape shared by GET /api/b2b/teachers (own center) and /teachers/all (cross-tenant, superadmin). */
export interface TeacherProfileRow {
  id: string;
  name: string;
  phone_number: string | null;
  telegram_username: string | null;
  role: 'teacher' | 'center_admin';
  teaching_subject: SubjectId | null;
  created_at: string;
  centers?: { name: string } | null;
}

export function mapProfileRowToB2BTeacher(row: TeacherProfileRow): B2BTeacher {
  return {
    id: row.id,
    name: row.name,
    phoneNumber: row.phone_number ?? '',
    telegramUsername: row.telegram_username ?? '',
    role: row.role,
    teachingSubject: row.teaching_subject,
    centerName: row.centers?.name,
    createdAt: row.created_at,
  };
}

export function mapCenterRowToB2BCenter(row: CenterRow, teacherCount: number, studentCount: number): B2BCenter {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    teacherCount,
    studentCount,
    status: row.status,
    contactPhone: row.contact_phone ?? '',
    telegramAdmin: row.telegram_admin ?? '',
    createdAt: row.created_at,
  };
}

/**
 * Maps a center_subscription_tiers row to the camelCase B2BCenterTier the
 * client declares. The tier endpoints previously handed the raw snake_case row
 * straight to the client, so SuperadminCenterManagement read `apiRpsLimit` off
 * a row that only had `api_rps_limit` and silently fell back to its defaults.
 */
export function mapTierRow(row: {
  id: string;
  center_id: string;
  tier: 'starter' | 'professional' | 'enterprise';
  max_students_allowed: number;
  max_teachers_allowed: number;
  storage_limit_gb: number;
  storage_used_gb: number;
  api_rps_limit: number;
  concurrent_request_limit: number;
  can_bulk_upload: boolean;
  can_schedule_reports: boolean;
  can_api_access: boolean;
  max_api_tokens: number | null;
  students_overage_used: number;
  teachers_overage_used: number;
  max_students_overage: number;
  max_teachers_overage: number;
  tier_started_at: string;
  tier_expires_at: string | null;
  created_at: string;
  updated_at: string;
}): B2BCenterTier {
  return {
    id: row.id,
    centerId: row.center_id,
    tier: row.tier,
    maxStudentsAllowed: row.max_students_allowed,
    maxTeachersAllowed: row.max_teachers_allowed,
    maxStorageGb: row.storage_limit_gb,
    storageUsedGb: row.storage_used_gb,
    apiRpsLimit: row.api_rps_limit,
    concurrentRequestLimit: row.concurrent_request_limit,
    canBulkUpload: row.can_bulk_upload,
    canScheduleReports: row.can_schedule_reports,
    canApiAccess: row.can_api_access,
    maxApiTokens: row.max_api_tokens ?? 0,
    studentsOverageUsed: row.students_overage_used,
    teachersOverageUsed: row.teachers_overage_used,
    maxStudentsOverage: row.max_students_overage,
    maxTeachersOverage: row.max_teachers_overage,
    tierStartedAt: row.tier_started_at,
    tierExpiresAt: row.tier_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Per-student derived stats (practice_results aggregate), joined in by the route layer. */
export interface StudentStats {
  totalSolved: number;
  accuracy: number;
  lastActive: string;
}

export interface GroupStudentJoinRow {
  id: string;
  group_id: string;
  student_id: string;
  joined_at: string;
  mock_score: number | null;
  profiles: { name: string; phone_number: string | null; telegram_username: string | null } | null;
}

export function mapGroupStudentJoinToB2BGroupStudent(row: GroupStudentJoinRow, stats?: StudentStats): B2BGroupStudent {
  return {
    id: row.student_id,
    name: row.profiles?.name ?? 'Student',
    phoneNumber: row.profiles?.phone_number ?? '',
    telegramUsername: row.profiles?.telegram_username ?? '@student',
    joinedAt: row.joined_at,
    totalSolved: stats?.totalSolved ?? 0,
    accuracy: stats?.accuracy ?? 0,
    lastActive: stats?.lastActive ?? 'Just added',
    mockScore: row.mock_score ?? undefined,
  };
}

export interface GroupRow {
  id: string;
  center_id: string;
  teacher_id: string;
  name: string;
  subject_id: SubjectId;
  created_at: string;
  updated_at: string;
  cover_image_url: string | null;
  centers?: { name: string } | null;
  profiles?: { name: string } | null; // the owning teacher, embedded via teacher_id
  group_students?: GroupStudentJoinRow[];
}

export function mapGroupRowToB2BGroup(row: GroupRow, studentStats: Map<string, StudentStats>): B2BGroup {
  const students = (row.group_students ?? []).map((gs) =>
    mapGroupStudentJoinToB2BGroupStudent(gs, studentStats.get(gs.student_id))
  );
  return {
    id: row.id,
    name: row.name,
    subjectId: row.subject_id,
    centerName: row.centers?.name ?? '',
    teacherName: row.profiles?.name ?? '',
    studentPhoneNumbers: students.map((s) => s.phoneNumber),
    students,
    createdAt: row.created_at,
    coverImageUrl: row.cover_image_url ?? undefined,
  };
}

// Questions (B2B custom-authored rows) reuse the QuestionRow / mapQuestionRow
// pair defined above (shared with the standard-bank read path). Mock exam
// definitions reuse MockExamDefinitionRow / mapMockExamDefinitionRow above
// the same way — see routes/b2b.ts for how the b2b_custom insert payloads
// are built against those existing shapes.
