-- Teacher-authored content needs an explicit sharing boundary. `center`
-- means colleagues/students in the same center may use the question;
-- `private` keeps it with the author (center admins can still moderate it).
alter table public.questions
  add column visibility text not null default 'center'
  check (visibility in ('private', 'center'));

comment on column public.questions.visibility is
  'Sharing scope for teacher-authored questions. private=author/admin only; center=same-center catalog. Standard bank rows remain platform catalog content.';

create index questions_center_visibility_idx
  on public.questions (center_id, visibility)
  where is_b2b_custom = true;

-- Open responses are stored separately from the A-D enum. They are graded
-- by the authenticated Express route, never trusted from the browser.
alter table public.practice_session_answers
  add column answer_text text null;

comment on column public.practice_session_answers.answer_text is
  'Student response for open questions; server-normalized and server-graded.';

-- A teacher-built test can pin an ordered set instead of sampling the bank.
alter table public.mock_exam_definitions
  add column fixed_question_ids text[] not null default '{}';

comment on column public.mock_exam_definitions.fixed_question_ids is
  'Ordered question ids selected by the author. Empty means use random sampling.';

-- Tighten direct Data API visibility. Browser writes are already revoked by
-- 20260824103000_harden_client_data_boundaries.sql, but RLS remains defense
-- in depth for reads and future grants.
drop policy if exists questions_select on public.questions;
create policy questions_select on public.questions
  for select to authenticated, anon
  using (
    is_b2b_custom = false
    or (
      center_id = (select auth_center_id())
      and (
        visibility = 'center'
        or created_by = (select auth.uid())
        or (select auth_user_role()) in ('center_admin', 'superadmin')
      )
    )
  );

drop policy if exists questions_update on public.questions;
create policy questions_update on public.questions
  for update to authenticated
  using (
    is_b2b_custom = true
    and center_id = (select auth_center_id())
    and (
      created_by = (select auth.uid())
      or (select auth_user_role()) in ('center_admin', 'superadmin')
    )
  )
  with check (
    is_b2b_custom = true
    and center_id = (select auth_center_id())
    and (
      created_by = (select auth.uid())
      or (select auth_user_role()) in ('center_admin', 'superadmin')
    )
  );

drop policy if exists questions_delete on public.questions;
create policy questions_delete on public.questions
  for delete to authenticated
  using (
    is_b2b_custom = true
    and center_id = (select auth_center_id())
    and (
      created_by = (select auth.uid())
      or (select auth_user_role()) in ('center_admin', 'superadmin')
    )
  );

-- Keep direct question reads answer-free while exposing the harmless scope
-- marker needed by staff interfaces.
grant select (visibility) on table public.questions to anon, authenticated;
