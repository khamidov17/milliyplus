-- ============================================================================
-- 0006_add_new_subjects.sql
-- Adds 4 new subjects to support importing the akam-recovery / akam-test-
-- questions content: Geography, Computer Science, Russian, and a distinct
-- Uzbekistan History (separate from general/world History, per the source
-- data's own "Tarix" vs "Ozbekiston_tarixi" split).
--
-- Note: `alter type ... add value` cannot run inside a transaction block in
-- Postgres, so each is applied as its own statement (already applied live
-- via the Supabase MCP server one at a time — this migration file documents
-- that for anyone re-running the migration set from scratch).
-- ============================================================================
alter type subject_id add value if not exists 'geography';
alter type subject_id add value if not exists 'computer_science';
alter type subject_id add value if not exists 'russian';
alter type subject_id add value if not exists 'uzbekistan_history';
