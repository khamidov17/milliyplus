-- ============================================================================
-- 0008_drop_seed_mock_exams.sql
-- The 8 mock exams inserted by 0003_seed.sql were placeholder/demo content,
-- never real exams -- Mock Tests must only ever reflect real, deliberately
-- authored content. Removing them here (already applied live via MCP); this
-- migration documents that removal and keeps a fresh environment in sync
-- since 0003_seed.sql no longer inserts them.
-- ============================================================================
delete from mock_exam_definitions
where id in (
  'mock_eng_full', 'mock_eng_mini',
  'mock_math_full', 'mock_math_mini',
  'mock_phys_full', 'mock_phys_mini',
  'mock_chem_full', 'mock_bio_full'
);
