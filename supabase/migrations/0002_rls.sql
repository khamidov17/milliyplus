-- ============================================================================
-- 0002_rls.sql
-- Milliy Sertifikat / DTM exam-prep platform — Row Level Security
--
-- Tenant model (see docs/AUTH_PLAN.md for the JWT shape):
--   JWT claims: sub (= profiles.id, read by auth.uid()), role = 'authenticated'
--   (required by PostgREST), user_role = 'student'|'teacher'|'superadmin',
--   center_id = uuid|null (B2B tenant scope; null for B2C users).
--
-- Column-name note: the schema's own role column on `profiles` is named
-- `role` (not `user_role` — that name is reserved for the JWT claim /
-- app-level role, to avoid colliding with the Postgres `role` keyword usage
-- in the table). Policies below read the JWT claim via auth_user_role() and,
-- where a row's own privilege check is relevant, compare against
-- profiles.role.
--
-- All policies target the `authenticated` Postgres role (the role PostgREST
-- assumes for any request bearing a valid Bearer JWT). The `service_role`
-- key bypasses RLS entirely by default in Supabase/Postgres (it carries
-- BYPASSRLS) and is never granted policies here — that's what "service-role
-- only" means throughout this file: no policy = no access for
-- anon/authenticated, full access for service_role.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helper functions — keep JWT-claim parsing out of every policy body.
-- Both are `stable` (same result within one statement/transaction) and read
-- only the request JWT (a GUC set by PostgREST), not other tables, so
-- `security definer` is not needed and would only be an unnecessary
-- privilege escalation here.
-- ---------------------------------------------------------------------------
create or replace function auth_user_role()
returns text as $$
  select auth.jwt() ->> 'user_role'
$$ language sql stable;

comment on function auth_user_role() is 'Reads the user_role claim (student|teacher|superadmin) from the request JWT.';

create or replace function auth_center_id()
returns uuid as $$
  select nullif(auth.jwt() ->> 'center_id', '')::uuid
$$ language sql stable;

comment on function auth_center_id() is 'Reads the center_id claim from the request JWT; null for B2C users (no tenant scope).';

-- ============================================================================
-- CENTERS
-- ============================================================================
alter table centers enable row level security;

-- Any authenticated member of a center (student/teacher/superadmin) can read
-- their own center row. This also covers "GET /api/b2b/centers/:id — auth:
-- superadmin, or teacher/student whose own centerId === :id" in one policy,
-- since the condition is identical regardless of app-level role.
create policy centers_select_own on centers
  for select to authenticated
  using (id = auth_center_id());

-- Superadmins may update (rename, change status/contact info, etc.) only
-- their own center. Creating brand-new centers is intentionally NOT exposed
-- to any authenticated role here: a scoped superadmin JWT has no center_id
-- to "create under" (chicken-and-egg), so center provisioning is a
-- service-role/platform-admin operation, not a per-tenant one.
create policy centers_update_own_superadmin on centers
  for update to authenticated
  using (auth_user_role() = 'superadmin' and id = auth_center_id())
  with check (auth_user_role() = 'superadmin' and id = auth_center_id());

-- ============================================================================
-- PROFILES
-- ============================================================================
alter table profiles enable row level security;

-- Self: every authenticated user can read their own profile row.
-- Teacher: can read profiles of students who belong to a group they teach
-- (needed for group roster views).
-- Superadmin: can read every profile within their own center.
create policy profiles_select on profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (
      auth_user_role() = 'teacher'
      and exists (
        select 1 from group_students gs
        join groups g on g.id = gs.group_id
        where gs.student_id = profiles.id
          and g.teacher_id = auth.uid()
      )
    )
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

-- Self-update (PATCH /api/profile) and superadmin-update within own center
-- (e.g. correcting a student/teacher's role or center assignment).
create policy profiles_update on profiles
  for update to authenticated
  using (
    id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  )
  with check (
    id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

-- No insert/delete policy for `authenticated`: profile rows are created by
-- the server's service-role client during Telegram login-code redemption
-- (see docs/AUTH_PLAN.md), never directly by a user-scoped client.

-- ============================================================================
-- GROUPS
-- ============================================================================
alter table groups enable row level security;

create policy groups_select on groups
  for select to authenticated
  using (
    teacher_id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

create policy groups_insert on groups
  for insert to authenticated
  with check (
    (auth_user_role() = 'teacher' and teacher_id = auth.uid() and center_id = auth_center_id())
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

create policy groups_update on groups
  for update to authenticated
  using (
    teacher_id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  )
  with check (
    teacher_id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

create policy groups_delete on groups
  for delete to authenticated
  using (
    teacher_id = auth.uid()
    or (auth_user_role() = 'superadmin' and center_id = auth_center_id())
  );

-- ============================================================================
-- GROUP_STUDENTS
-- ============================================================================
alter table group_students enable row level security;

-- Teacher: rows in groups they own. Superadmin: rows in groups within their
-- center. Student: their own membership row (so a student can see which
-- group(s) they belong to).
create policy group_students_select on group_students
  for select to authenticated
  using (
    student_id = auth.uid()
    or exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() = 'superadmin' and g.center_id = auth_center_id())
        )
    )
  );

create policy group_students_insert on group_students
  for insert to authenticated
  with check (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          (auth_user_role() = 'teacher' and g.teacher_id = auth.uid())
          or (auth_user_role() = 'superadmin' and g.center_id = auth_center_id())
        )
    )
  );

create policy group_students_update on group_students
  for update to authenticated
  using (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() = 'superadmin' and g.center_id = auth_center_id())
        )
    )
  )
  with check (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() = 'superadmin' and g.center_id = auth_center_id())
        )
    )
  );

create policy group_students_delete on group_students
  for delete to authenticated
  using (
    exists (
      select 1 from groups g
      where g.id = group_students.group_id
        and (
          g.teacher_id = auth.uid()
          or (auth_user_role() = 'superadmin' and g.center_id = auth_center_id())
        )
    )
  );

-- ============================================================================
-- TOPICS (public catalog — readable by everyone, writable only via service role)
-- ============================================================================
alter table topics enable row level security;

create policy topics_select_all on topics
  for select to authenticated, anon
  using (true);

-- No insert/update/delete policy for authenticated/anon: topic catalog is
-- maintained via the service-role key only.

-- ============================================================================
-- QUESTIONS
-- ============================================================================
alter table questions enable row level security;

-- Standard bank (is_b2b_custom = false) is public catalog content, readable
-- by everyone. B2B custom questions are readable only by members of the
-- owning center (students practicing them, their teachers, their superadmin).
create policy questions_select on questions
  for select to authenticated, anon
  using (
    is_b2b_custom = false
    or center_id = auth_center_id()
  );

-- Teachers/superadmins may author custom questions, always scoped to their
-- own center_id and stamped with is_b2b_custom = true — this also means the
-- global bank (is_b2b_custom = false) can never be inserted by an
-- authenticated user, only by the service role.
create policy questions_insert on questions
  for insert to authenticated
  with check (
    auth_user_role() in ('teacher', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
    and created_by = auth.uid()
  );

create policy questions_update on questions
  for update to authenticated
  using (
    auth_user_role() in ('teacher', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  )
  with check (
    auth_user_role() in ('teacher', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  );

create policy questions_delete on questions
  for delete to authenticated
  using (
    auth_user_role() in ('teacher', 'superadmin')
    and is_b2b_custom = true
    and center_id = auth_center_id()
  );

-- ============================================================================
-- BOOKMARKS (student-owned)
-- ============================================================================
alter table bookmarks enable row level security;

create policy bookmarks_all_own on bookmarks
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- WRONG_QUESTIONS (student-owned)
-- ============================================================================
alter table wrong_questions enable row level security;

create policy wrong_questions_all_own on wrong_questions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- PRACTICE_SESSIONS (student-owned)
-- ============================================================================
alter table practice_sessions enable row level security;

create policy practice_sessions_all_own on practice_sessions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- PRACTICE_SESSION_ANSWERS (student-owned, via parent session's user_id —
-- this table has no user_id column of its own)
-- ============================================================================
alter table practice_session_answers enable row level security;

create policy practice_session_answers_all_own on practice_session_answers
  for all to authenticated
  using (
    exists (
      select 1 from practice_sessions ps
      where ps.id = practice_session_answers.session_id
        and ps.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from practice_sessions ps
      where ps.id = practice_session_answers.session_id
        and ps.user_id = auth.uid()
    )
  );

-- ============================================================================
-- PRACTICE_RESULTS (student-owned, + teacher/superadmin read for their cohort)
-- ============================================================================
alter table practice_results enable row level security;

create policy practice_results_all_own on practice_results
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Teacher: read results for students who are members of one of their groups.
create policy practice_results_select_teacher on practice_results
  for select to authenticated
  using (
    auth_user_role() = 'teacher'
    and exists (
      select 1 from group_students gs
      join groups g on g.id = gs.group_id
      where gs.student_id = practice_results.user_id
        and g.teacher_id = auth.uid()
    )
  );

-- Superadmin: read results for any student in their own center.
create policy practice_results_select_superadmin on practice_results
  for select to authenticated
  using (
    auth_user_role() = 'superadmin'
    and exists (
      select 1 from profiles p
      where p.id = practice_results.user_id
        and p.center_id = auth_center_id()
    )
  );

-- ============================================================================
-- MOCK_EXAM_DEFINITIONS
-- ============================================================================
alter table mock_exam_definitions enable row level security;

-- Standard mini/full mocks are public catalog content, readable by everyone.
-- b2b_custom mocks are readable only within the owning center.
create policy mock_exam_definitions_select on mock_exam_definitions
  for select to authenticated, anon
  using (
    type in ('mini', 'full')
    or center_id = auth_center_id()
  );

-- Teachers/superadmins author b2b_custom mocks scoped to their own center;
-- mini/full definitions can never be inserted by an authenticated user
-- (the check forces type = 'b2b_custom'), only by the service role.
create policy mock_exam_definitions_insert on mock_exam_definitions
  for insert to authenticated
  with check (
    auth_user_role() in ('teacher', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
    and created_by = auth.uid()
  );

create policy mock_exam_definitions_update on mock_exam_definitions
  for update to authenticated
  using (
    auth_user_role() in ('teacher', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  )
  with check (
    auth_user_role() in ('teacher', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  );

create policy mock_exam_definitions_delete on mock_exam_definitions
  for delete to authenticated
  using (
    auth_user_role() in ('teacher', 'superadmin')
    and type = 'b2b_custom'
    and center_id = auth_center_id()
  );

-- ============================================================================
-- MOCK_EXAM_RESULTS (student-owned, + teacher/superadmin read for their cohort)
-- ============================================================================
alter table mock_exam_results enable row level security;

create policy mock_exam_results_all_own on mock_exam_results
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy mock_exam_results_select_teacher on mock_exam_results
  for select to authenticated
  using (
    auth_user_role() = 'teacher'
    and exists (
      select 1 from group_students gs
      join groups g on g.id = gs.group_id
      where gs.student_id = mock_exam_results.user_id
        and g.teacher_id = auth.uid()
    )
  );

create policy mock_exam_results_select_superadmin on mock_exam_results
  for select to authenticated
  using (
    auth_user_role() = 'superadmin'
    and exists (
      select 1 from profiles p
      where p.id = mock_exam_results.user_id
        and p.center_id = auth_center_id()
    )
  );

-- ============================================================================
-- ACHIEVEMENT_DEFINITIONS (public catalog — readable by everyone, writable
-- only via service role)
-- ============================================================================
alter table achievement_definitions enable row level security;

create policy achievement_definitions_select_all on achievement_definitions
  for select to authenticated, anon
  using (true);

-- ============================================================================
-- USER_ACHIEVEMENTS (student-owned)
-- ============================================================================
alter table user_achievements enable row level security;

create policy user_achievements_all_own on user_achievements
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- NOTIFICATIONS (student-owned)
-- ============================================================================
alter table notifications enable row level security;

create policy notifications_all_own on notifications
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- TELEGRAM_LOGIN_CODES — RLS enabled, INTENTIONALLY ZERO POLICIES.
--
-- This table is only ever touched by the server's service-role client (bot
-- process writes a code; POST /api/auth/telegram/code redeems it via an
-- atomic UPDATE ... WHERE redeemed_at IS NULL). No end user is ever
-- authenticated at the point this table is read/written — redemption is
-- literally how a session gets minted in the first place, so there is no
-- JWT yet to scope a policy against. Because service_role carries BYPASSRLS,
-- it needs no policy; because anon/authenticated get none, they get zero
-- rows and zero writes, which is correct: a user-scoped client (anon or a
-- stale/foreign access token) must never be able to read or race-redeem
-- another user's login code.
-- ============================================================================
alter table telegram_login_codes enable row level security;

-- ============================================================================
-- REFRESH_TOKENS — RLS enabled, INTENTIONALLY ZERO POLICIES.
--
-- Same reasoning as telegram_login_codes: refresh tokens are only ever
-- looked up by the server's service-role client during
-- POST /api/auth/refresh (by hashed cookie value, not by an authenticated
-- caller's identity — the whole point of the rotation/reuse-detection
-- design in docs/AUTH_PLAN.md is that a valid *access* JWT is never
-- required or even available at refresh time). Exposing this table to the
-- `authenticated` role at all — even scoped to user_id = auth.uid() — would
-- let a stolen short-lived access token be used to read another session's
-- token_hash or tamper with rotation/revocation state, which defeats the
-- reuse-detection guarantee. Zero grants, service-role only.
-- ============================================================================
alter table refresh_tokens enable row level security;
