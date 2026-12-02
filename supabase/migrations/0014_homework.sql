-- ============================================================================
-- 0014_homework.sql
-- Real homework/assignment model: a teacher targets one or more groups with
-- either a topic-based question set or a full mock, on a visibility window.
-- Completion tracking reuses practice_results/mock_exam_results directly
-- (a nullable homework_assignment_id tag) instead of a parallel submissions
-- table — "did student X finish homework Y" is just a join against results
-- they already produce through the existing practice/mock flows.
-- ============================================================================

create table homework_assignments (
  id text primary key,
  center_id uuid not null references centers(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  title text not null,
  description text,
  kind text not null check (kind in ('topic_practice', 'mock_exam')),
  subject_id subject_id not null,
  question_ids text[],
  mock_exam_id text references mock_exam_definitions(id) on delete set null,
  source_file_url text,
  visible_from timestamptz not null,
  visible_until timestamptz not null,
  created_at timestamptz not null default now(),
  constraint chk_homework_kind_payload check (
    (kind = 'topic_practice' and question_ids is not null and array_length(question_ids, 1) > 0)
    or (kind = 'mock_exam' and mock_exam_id is not null)
  ),
  constraint chk_homework_window check (visible_until > visible_from)
);

comment on table homework_assignments is 'Teacher-created homework: topic-based question set or a full mock, targeted at one or more groups (see homework_assignment_groups), visible only within [visible_from, visible_until].';

create index idx_homework_assignments_center_id on homework_assignments(center_id);

create table homework_assignment_groups (
  id uuid primary key default gen_random_uuid(),
  assignment_id text not null references homework_assignments(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  unique (assignment_id, group_id)
);

create index idx_homework_assignment_groups_group_id on homework_assignment_groups(group_id);

alter table practice_results add column homework_assignment_id text references homework_assignments(id) on delete set null;
alter table mock_exam_results add column homework_assignment_id text references homework_assignments(id) on delete set null;
comment on column practice_results.homework_assignment_id is 'Set when this session was started from a homework card — completion/score for that homework is a join, not a separate submissions table.';
comment on column mock_exam_results.homework_assignment_id is 'Same as practice_results.homework_assignment_id, for homework of kind=mock_exam.';

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table homework_assignments enable row level security;
alter table homework_assignment_groups enable row level security;

-- Staff (teacher/center_admin/superadmin) see every homework in their own
-- center; a student sees only homework assigned to a group they belong to
-- (the visibility WINDOW itself is a UI/product concern, not enforced by
-- RLS — same as every other "is this visible right now" gate in the app).
create policy homework_assignments_select on homework_assignments
  for select to authenticated
  using (
    (auth_user_role() in ('teacher', 'center_admin', 'superadmin') and center_id = auth_center_id())
    or exists (
      select 1 from homework_assignment_groups hag
      join group_students gs on gs.group_id = hag.group_id
      where hag.assignment_id = homework_assignments.id
        and gs.student_id = auth.uid()
    )
  );

create policy homework_assignments_insert on homework_assignments
  for insert to authenticated
  with check (
    auth_user_role() in ('teacher', 'center_admin', 'superadmin')
    and center_id = auth_center_id()
    and created_by = auth.uid()
  );

create policy homework_assignments_update on homework_assignments
  for update to authenticated
  using (created_by = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and center_id = auth_center_id()))
  with check (created_by = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and center_id = auth_center_id()));

create policy homework_assignments_delete on homework_assignments
  for delete to authenticated
  using (created_by = auth.uid() or (auth_user_role() in ('center_admin', 'superadmin') and center_id = auth_center_id()));

create policy homework_assignment_groups_select on homework_assignment_groups
  for select to authenticated
  using (
    exists (
      select 1 from homework_assignments ha
      where ha.id = homework_assignment_groups.assignment_id
        and (
          (auth_user_role() in ('teacher', 'center_admin', 'superadmin') and ha.center_id = auth_center_id())
          or exists (
            select 1 from group_students gs
            where gs.group_id = homework_assignment_groups.group_id
              and gs.student_id = auth.uid()
          )
        )
    )
  );

create policy homework_assignment_groups_insert on homework_assignment_groups
  for insert to authenticated
  with check (
    exists (
      select 1 from homework_assignments ha
      where ha.id = homework_assignment_groups.assignment_id
        and ha.center_id = auth_center_id()
        and (ha.created_by = auth.uid() or auth_user_role() in ('center_admin', 'superadmin'))
    )
  );

create policy homework_assignment_groups_delete on homework_assignment_groups
  for delete to authenticated
  using (
    exists (
      select 1 from homework_assignments ha
      where ha.id = homework_assignment_groups.assignment_id
        and ha.center_id = auth_center_id()
        and (ha.created_by = auth.uid() or auth_user_role() in ('center_admin', 'superadmin'))
    )
  );
