-- Expand achievement_category with the real, data-backed categories needed
-- to represent the full ACHIEVEMENTS.md catalog (streak/xp/mock/practice
-- were the only 4 categories before this). Postgres can't drop enum values,
-- so the old 4 stay defined but unused after this migration's reseed.
alter type achievement_category add value if not exists 'accuracy';
alter type achievement_category add value if not exists 'correct_total';
alter type achievement_category add value if not exists 'mock_threshold';
alter type achievement_category add value if not exists 'subject_correct';
alter type achievement_category add value if not exists 'difficulty_mastery';
alter type achievement_category add value if not exists 'difficulty_pyramid';
alter type achievement_category add value if not exists 'time_spent';
alter type achievement_category add value if not exists 'sessions_completed';
alter type achievement_category add value if not exists 'subjects_practiced';
alter type achievement_category add value if not exists 'bookmarks';
alter type achievement_category add value if not exists 'days_registered';
alter type achievement_category add value if not exists 'today_volume';

-- Per-achievement scoping params. All nullable — only the categories that
-- need them read them (see syncAchievementProgress in student.ts).
alter table achievement_definitions
  add column if not exists subject_id subject_id null,
  add column if not exists subject_group text null,
  add column if not exists difficulty difficulty_level null,
  add column if not exists threshold_percent numeric null,
  add column if not exists mock_type mock_exam_type null;

comment on column achievement_definitions.subject_id is 'Scopes a subject_correct achievement to one subject (e.g. mathematics).';
comment on column achievement_definitions.subject_group is 'Scopes a subject_correct achievement to a named group of subjects (currently only ''science'' = physics+chemistry+biology) instead of a single subject_id.';
comment on column achievement_definitions.difficulty is 'Scopes a difficulty_mastery achievement to one question difficulty.';
comment on column achievement_definitions.threshold_percent is 'Minimum accuracy/percentage required — used by accuracy, mock_threshold, and difficulty_mastery categories.';
comment on column achievement_definitions.mock_type is 'Optional mock_exam_definitions.type filter for mock_threshold achievements (e.g. requiring type=full).';
