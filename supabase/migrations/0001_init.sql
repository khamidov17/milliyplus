-- ============================================================================
-- 0001_init.sql
-- Milliy Sertifikat / DTM exam-prep platform — initial schema
--
-- Notes:
--   * No RLS policies here (added by a later migration). Tables are created
--     with RLS left DISABLED so this migration is safe to run standalone;
--     `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` happens in 0002_rls.sql.
--   * auth identity: we do NOT use Supabase Auth's built-in `auth.users`
--     signup flow (see docs/AUTH_PLAN.md). `profiles.id` IS the subject
--     (`sub` claim) of the custom JWT we mint after Telegram HMAC
--     verification, so `profiles` is the root identity table, not a
--     shadow table keyed off `auth.users.id`. We still declare it as
--     uuid so `auth.uid()` (which reads the JWT `sub` claim) matches
--     `profiles.id` directly once RLS policies are added.
--   * Every FK column has an index. Columns filtered heavily in the API
--     (user_id, subject_id, center_id, group_id, topic_id, question_id)
--     are indexed even where already covered by a FK, to keep this
--     explicit and future-proof against FK removal.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists "pgcrypto"; -- gen_random_uuid()

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type user_role as enum ('student', 'teacher', 'superadmin');

create type subject_id as enum (
  'mathematics', 'english', 'physics', 'chemistry', 'biology', 'uzbek', 'history'
);

create type difficulty_level as enum ('easy', 'medium', 'hard');
create type difficulty_filter as enum ('easy', 'medium', 'hard', 'mixed'); -- used for practice-session requests, allows 'mixed'

create type option_id as enum ('A', 'B', 'C', 'D');

create type center_status as enum ('active', 'pending');

create type practice_mode as enum ('practice', 'wrong_questions', 'bookmarks');

create type mock_exam_type as enum ('mini', 'full', 'b2b_custom');

create type mock_grade as enum ('A+', 'A', 'B+', 'B', 'C', 'F');

create type achievement_category as enum ('practice', 'streak', 'xp', 'mock');

create type notification_type as enum ('exam', 'goal', 'streak', 'mock', 'achievement', 'b2b');

create type notification_link as enum ('dashboard', 'practice', 'mock_exams', 'leaderboard', 'profile');

-- ============================================================================
-- CENTERS (B2B learning centers / tenants)
-- ============================================================================
create table centers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  status center_status not null default 'pending',
  contact_phone text,
  telegram_admin text,
  -- teacher_count / student_count on B2BCenter in the frontend are DERIVED
  -- (count of profiles with role=teacher/student and center_id = this row).
  -- We do not store them redundantly; the API computes them at read time
  -- (or a materialized view can be added later for the 100k-user scale).
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table centers is 'B2B tenant: a learning center. All group/student/custom-question data for B2B is scoped under a center_id for tenant isolation.';

-- ============================================================================
-- PROFILES (root identity table — one row per authenticated user)
-- ============================================================================
create table profiles (
  -- This id is minted by our own auth flow (see docs/AUTH_PLAN.md) and used
  -- verbatim as the `sub` claim of the JWT we issue; it is NOT a foreign key
  -- to auth.users because we bypass Supabase's built-in auth signup flow.
  id uuid primary key default gen_random_uuid(),

  role user_role not null default 'student',
  center_id uuid references centers(id) on delete set null, -- null for B2C students; set for B2B students/teachers/admins of that center

  -- Telegram identity (from Telegram Login Widget payload)
  telegram_id bigint not null unique,
  telegram_username text,
  phone_number text,

  -- Profile / gamification fields (mirror UserProfile in types.ts)
  name text not null,
  target_subject subject_id not null default 'mathematics',
  target_grade text not null default 'A+ (90+ Pts)',
  avatar text,
  xp integer not null default 0,
  streak_days integer not null default 0,
  last_active_date date not null default current_date,
  daily_goal integer not null default 30,
  today_questions_solved integer not null default 0,
  total_questions_solved integer not null default 0,
  total_time_spent_seconds integer not null default 0,
  total_mocks_completed integer not null default 0,
  overall_accuracy numeric(5,2) not null default 0, -- percentage 0-100
  enrolled_subjects subject_id[] not null default array['mathematics','english','physics','chemistry','biology','uzbek','history']::subject_id[],

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table profiles is 'Root identity + gamification/profile state, one row per Telegram-authenticated user. id = JWT sub claim.';
comment on column profiles.center_id is 'Null for B2C students. Set for B2B students/teachers/superadmins to scope tenant data.';
comment on column profiles.enrolled_subjects is 'Subjects the student opted into seeing/practicing (UserProfile.enrolledSubjects).';

create index idx_profiles_center_id on profiles(center_id);
create index idx_profiles_telegram_id on profiles(telegram_id);
create index idx_profiles_role on profiles(role);

-- ============================================================================
-- GROUPS (B2B teacher-managed cohorts)
-- ============================================================================
create table groups (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null references centers(id) on delete cascade,
  teacher_id uuid not null references profiles(id) on delete cascade,
  name text not null,
  subject_id subject_id not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table groups is 'B2B group/cohort owned by a teacher within a center (replaces B2BGroup.students embedded array).';

create index idx_groups_center_id on groups(center_id);
create index idx_groups_teacher_id on groups(teacher_id);
create index idx_groups_subject_id on groups(subject_id);

-- ============================================================================
-- GROUP_STUDENTS (join table: replaces B2BGroup.students / studentPhoneNumbers)
-- ============================================================================
create table group_students (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  student_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- Denormalized snapshot fields the teacher-facing UI reads a lot
  -- (avoids a join+aggregate on every group roster fetch). Kept in sync by
  -- the API layer whenever the student completes a session/mock.
  mock_score integer,
  unique (group_id, student_id)
);

comment on table group_students is 'Join table: which students belong to which B2B group. totalSolved/accuracy/lastActive are derived from profiles + practice_results at read time, not stored here.';

create index idx_group_students_group_id on group_students(group_id);
create index idx_group_students_student_id on group_students(student_id);

-- ============================================================================
-- SUBJECTS / TOPICS (static catalog, hot-cached reads)
-- ============================================================================
create table topics (
  id text primary key, -- e.g. 'math_algebra' — matches frontend Topic.id strings
  subject_id subject_id not null,
  name text not null,
  description text not null default '',
  subtopics text[] not null default '{}',
  icon_name text,
  created_at timestamptz not null default now()
);

comment on table topics is 'Static topic catalog per subject. Rarely written; heavily read (cache/LRU candidate).';

create index idx_topics_subject_id on topics(subject_id);

-- ============================================================================
-- QUESTIONS
-- ============================================================================
create table questions (
  id text primary key, -- keep human-readable ids like 'math_q2' / 'custom_q_...' for drop-in compatibility with existing frontend data
  subject_id subject_id not null,
  topic_id text not null references topics(id) on delete restrict,
  subtopic text,
  difficulty difficulty_level not null,

  question_text text not null,
  question_uz_text text,
  image_url text,
  svg_diagram_type text,

  options jsonb not null, -- [{ id: 'A'|'B'|'C'|'D', text: string }, ...]
  correct_option_id option_id not null,
  explanation text not null,
  formula_hint text,

  is_open_question boolean not null default false,
  open_answer_type text, -- 'number' | 'text' | 'subparts'
  sub_parts jsonb, -- QuestionSubPart[] when open_answer_type = 'subparts'

  is_b2b_custom boolean not null default false,
  created_by uuid references profiles(id) on delete set null, -- teacher who authored a custom question; null for the shipped standard bank
  center_id uuid references centers(id) on delete cascade, -- non-null only for B2B-authored custom questions; enforces tenant isolation of custom content

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint chk_b2b_custom_has_center check (
    (is_b2b_custom = false) or (is_b2b_custom = true and center_id is not null)
  )
);

comment on table questions is 'Full question bank: shipped standard questions (is_b2b_custom=false, center_id null) + teacher-authored B2B custom questions (is_b2b_custom=true, center_id set for tenant isolation).';
comment on column questions.options is 'Array of {id, text} matching Question.options in types.ts.';
comment on column questions.center_id is 'Tenant scope for custom B2B questions; standard bank rows have this null and are visible to everyone.';

create index idx_questions_subject_id on questions(subject_id);
create index idx_questions_topic_id on questions(topic_id);
create index idx_questions_center_id on questions(center_id);
create index idx_questions_created_by on questions(created_by);
create index idx_questions_difficulty on questions(difficulty);
create index idx_questions_is_b2b_custom on questions(is_b2b_custom);

-- ============================================================================
-- BOOKMARKS
-- ============================================================================
create table bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  question_id text not null references questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

comment on table bookmarks is 'Per-user bookmarked question ids (BookmarksContext bookmarks: string[]).';

create index idx_bookmarks_user_id on bookmarks(user_id);
create index idx_bookmarks_question_id on bookmarks(question_id);

-- ============================================================================
-- WRONG_QUESTIONS (mistake bank, drives the "wrong_questions" practice mode)
-- ============================================================================
create table wrong_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  question_id text not null references questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

comment on table wrong_questions is 'Per-user set of currently-missed question ids; removed once answered correctly again in wrong_questions mode.';

create index idx_wrong_questions_user_id on wrong_questions(user_id);
create index idx_wrong_questions_question_id on wrong_questions(question_id);

-- ============================================================================
-- PRACTICE_SESSIONS (the live/resumable session, 1:1 with PracticeSessionState)
-- ============================================================================
create table practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  subject_id subject_id not null,
  topic_id text not null, -- 'all' or a topics.id value; not FK-constrained because 'all' is a valid sentinel
  difficulty difficulty_filter not null,
  mode practice_mode not null default 'practice',

  total_questions integer not null,
  question_ids text[] not null, -- ordered list of questions.id served for this session
  current_index integer not null default 0,

  is_completed boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  time_spent_seconds integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table practice_sessions is 'One row per practice attempt (in-progress or finished). At most one incomplete row per user should exist at a time (enforced by API, not DB constraint, to allow soft-cancel/resume semantics).';

create index idx_practice_sessions_user_id on practice_sessions(user_id);
create index idx_practice_sessions_subject_id on practice_sessions(subject_id);
create index idx_practice_sessions_topic_id on practice_sessions(topic_id);
create index idx_practice_sessions_user_incomplete
  on practice_sessions(user_id)
  where is_completed = false; -- fast lookup of "resume active session"

-- ============================================================================
-- PRACTICE_SESSION_ANSWERS (per-question answers within a session)
-- ============================================================================
create table practice_session_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references practice_sessions(id) on delete cascade,
  question_id text not null references questions(id) on delete restrict,
  selected_option_id option_id, -- null = skipped/unanswered
  is_correct boolean not null,
  time_spent_seconds integer not null default 0,
  answered_at timestamptz not null default now(),
  unique (session_id, question_id)
);

comment on table practice_session_answers is 'Normalized replacement for PracticeSessionState.answers (questionId -> UserAnswer map).';

create index idx_psa_session_id on practice_session_answers(session_id);
create index idx_psa_question_id on practice_session_answers(question_id);

-- ============================================================================
-- PRACTICE_RESULTS (finished-session summary, drives practice history feed)
-- ============================================================================
create table practice_results (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references practice_sessions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  subject_id subject_id not null,
  topic_name text not null,
  total_questions integer not null,
  correct_answers integer not null,
  wrong_answers integer not null,
  accuracy numeric(5,2) not null,
  time_spent_seconds integer not null,
  xp_earned integer not null,
  recommended_topic_id text references topics(id) on delete set null,
  completed_at timestamptz not null default now()
);

comment on table practice_results is 'Denormalized summary row (1:1 with a completed practice_sessions row), mirrors PracticeResultSummary for cheap history list reads.';

create index idx_practice_results_user_id on practice_results(user_id);
create index idx_practice_results_subject_id on practice_results(subject_id);
create index idx_practice_results_completed_at on practice_results(completed_at desc);

-- ============================================================================
-- MOCK_EXAM_DEFINITIONS (catalog, mostly-static hot read + B2B custom)
-- ============================================================================
create table mock_exam_definitions (
  id text primary key, -- e.g. 'mock_eng_full', 'custom_mock_...' for compatibility
  title text not null,
  subject_id subject_id, -- null = 'all' (cross-subject mock)
  type mock_exam_type not null,
  question_count integer not null,
  duration_minutes integer not null,
  description text not null default '',
  passing_score integer not null,
  assigned_group_id uuid references groups(id) on delete set null, -- set when a teacher assigns a b2b_custom mock to a specific group
  created_by uuid references profiles(id) on delete set null,
  center_id uuid references centers(id) on delete cascade, -- tenant scope for b2b_custom mocks
  created_at timestamptz not null default now(),

  constraint chk_b2b_custom_mock_has_center check (
    (type <> 'b2b_custom') or (type = 'b2b_custom' and center_id is not null)
  )
);

comment on table mock_exam_definitions is 'Catalog of mock exams: standard mini/full mocks (center_id null, everyone can take) + teacher-authored b2b_custom mocks scoped to a center/group.';
comment on column mock_exam_definitions.subject_id is 'Null represents the frontend union member "all" (cross-subject mock).';

create index idx_mock_defs_subject_id on mock_exam_definitions(subject_id);
create index idx_mock_defs_center_id on mock_exam_definitions(center_id);
create index idx_mock_defs_assigned_group_id on mock_exam_definitions(assigned_group_id);
create index idx_mock_defs_created_by on mock_exam_definitions(created_by);

-- ============================================================================
-- MOCK_EXAM_RESULTS
-- ============================================================================
create table mock_exam_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  mock_id text not null references mock_exam_definitions(id) on delete restrict,
  mock_title text not null, -- snapshot at completion time, survives mock def edits/deletes
  subject_id subject_id,
  type mock_exam_type not null,
  score integer not null,
  max_score integer not null,
  grade mock_grade not null,
  percentage numeric(5,2) not null,
  correct_answers integer not null,
  wrong_answers integer not null,
  unanswered integer not null,
  time_spent_seconds integer not null,
  topic_breakdown jsonb not null default '{}'::jsonb, -- Record<topicId, {correct, total}>
  user_answers jsonb not null default '{}'::jsonb, -- Record<questionId, 'A'|'B'|'C'|'D'|null>
  question_ids text[] not null,
  completed_at timestamptz not null default now()
);

comment on table mock_exam_results is 'One row per completed mock attempt. topic_breakdown/user_answers kept as jsonb (mirrors MockExamResult in types.ts) since they are write-once, read-whole and never queried by internal keys.';

create index idx_mock_results_user_id on mock_exam_results(user_id);
create index idx_mock_results_mock_id on mock_exam_results(mock_id);
create index idx_mock_results_completed_at on mock_exam_results(completed_at desc);

-- ============================================================================
-- ACHIEVEMENTS (catalog + per-user progress, normalized)
-- ============================================================================
create table achievement_definitions (
  id text primary key, -- e.g. 'ach_first_practice'
  title text not null,
  description text not null,
  icon text not null,
  category achievement_category not null,
  target_value integer not null,
  created_at timestamptz not null default now()
);

comment on table achievement_definitions is 'Static catalog of all possible achievements (hot-cached read, admin-managed).';

create table user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  achievement_id text not null references achievement_definitions(id) on delete cascade,
  current_value integer not null default 0,
  is_unlocked boolean not null default false,
  unlocked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

comment on table user_achievements is 'Per-user progress row per achievement. Frontend Achievement = achievement_definitions JOIN user_achievements. Rows are created lazily (on first progress update) or backfilled for all users on new achievement creation.';

create index idx_user_achievements_user_id on user_achievements(user_id);
create index idx_user_achievements_achievement_id on user_achievements(achievement_id);
create index idx_user_achievements_is_unlocked on user_achievements(is_unlocked);

-- ============================================================================
-- NOTIFICATIONS
-- ============================================================================
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  message text not null,
  type notification_type not null,
  link_to notification_link,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table notifications is 'Per-user notification feed. timestamp in the frontend NotificationItem is derived from created_at at read time (relative "X minutes ago" formatting is a client concern).';

create index idx_notifications_user_id on notifications(user_id);
create index idx_notifications_user_unread on notifications(user_id) where is_read = false;
create index idx_notifications_created_at on notifications(created_at desc);

-- ============================================================================
-- TELEGRAM LOGIN CODES (see docs/AUTH_PLAN.md — bot-delivered 6-digit code)
-- ============================================================================
create table telegram_login_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique, -- 6 digits, e.g. '048213'
  telegram_id bigint not null,
  telegram_username text,
  telegram_first_name text,
  phone_number text, -- from Telegram's contact-share button (bot/runtime.ts); lets a real login reconcile against a B2B-invited placeholder profile by phone
  chat_id bigint not null, -- the bot replies into this chat; not always == telegram_id for group contexts, kept distinct on principle
  expires_at timestamptz not null, -- issued_at + 2 minutes
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table telegram_login_codes is 'Single-use, 2-minute-TTL codes minted by the bot /start handler and redeemed by POST /api/auth/telegram/code. Redemption is an atomic UPDATE...WHERE redeemed_at IS NULL to close the double-submit race.';

create index idx_telegram_login_codes_code on telegram_login_codes(code) where redeemed_at is null;
create index idx_telegram_login_codes_expires_at on telegram_login_codes(expires_at);

-- ============================================================================
-- REFRESH TOKENS (rotating, hashed-at-rest — see docs/AUTH_PLAN.md)
-- ============================================================================
create table refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  family_id uuid not null, -- all tokens descended from one login share a family; reuse detection revokes the whole family
  token_hash text not null unique, -- sha256(raw token); the raw value only ever lives in the httpOnly cookie
  created_at timestamptz not null default now(),
  rotated_at timestamptz, -- set the moment this token is exchanged for its successor
  revoked_at timestamptz, -- set on logout, or on the whole family when reuse is detected
  expires_at timestamptz not null
);

comment on table refresh_tokens is 'Opaque rotating refresh tokens. A token presented again after rotated_at (outside the grace window) means the cookie was stolen and replayed — the whole family_id is revoked in response.';

create index idx_refresh_tokens_user_id on refresh_tokens(user_id);
create index idx_refresh_tokens_family_id on refresh_tokens(family_id);
create index idx_refresh_tokens_token_hash on refresh_tokens(token_hash);

-- ============================================================================
-- updated_at maintenance trigger (generic, applied to mutable tables)
-- ============================================================================
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_centers_updated_at before update on centers
  for each row execute function set_updated_at();
create trigger trg_profiles_updated_at before update on profiles
  for each row execute function set_updated_at();
create trigger trg_groups_updated_at before update on groups
  for each row execute function set_updated_at();
create trigger trg_questions_updated_at before update on questions
  for each row execute function set_updated_at();
create trigger trg_practice_sessions_updated_at before update on practice_sessions
  for each row execute function set_updated_at();
create trigger trg_user_achievements_updated_at before update on user_achievements
  for each row execute function set_updated_at();
