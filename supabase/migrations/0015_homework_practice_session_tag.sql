-- ============================================================================
-- 0015_homework_practice_session_tag.sql
-- Missed on the first pass (0014_homework.sql tagged practice_results and
-- mock_exam_results directly, but a practice session needs to carry the tag
-- from start to finish so the finish handler can copy it onto the result row).
-- ============================================================================
alter table practice_sessions add column homework_assignment_id text references homework_assignments(id) on delete set null;
comment on column practice_sessions.homework_assignment_id is 'Set when this session was started from a homework card; copied onto practice_results at finish so homework completion is a join, not a separate submissions table.';
