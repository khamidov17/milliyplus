-- ============================================================================
-- 0005_target_exam_date.sql
-- Lets a student pick their own certificate exam date, so the Dashboard's
-- exam countdown is real and student-selectable instead of a hardcoded
-- "Spring 2026" / fixed 42:14:35 timer.
-- ============================================================================
alter table profiles add column target_exam_date date;

comment on column profiles.target_exam_date is 'Student-selected date of their upcoming Milliy Sertifikat exam. Null until they set one — the frontend prompts them to pick a date rather than showing a fake countdown.';
