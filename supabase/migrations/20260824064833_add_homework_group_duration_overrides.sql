-- Homework availability can be open-ended, and a single reusable mock can
-- have an explicit duration override for each assigned group. Keeping the
-- override on the assignment/group join avoids cloning the test definition.
alter table public.homework_assignments
  alter column visible_until drop not null;

alter table public.homework_assignments
  drop constraint if exists chk_homework_window;

alter table public.homework_assignments
  add constraint chk_homework_window
  check (visible_until is null or visible_until > visible_from);

alter table public.homework_assignment_groups
  add column if not exists duration_minutes_override integer;

alter table public.homework_assignment_groups
  add constraint homework_assignment_groups_duration_minutes_override_check
  check (duration_minutes_override is null or duration_minutes_override between 1 and 300);

create index if not exists homework_assignment_groups_assignment_group_duration_idx
  on public.homework_assignment_groups (assignment_id, group_id)
  where duration_minutes_override is not null;
