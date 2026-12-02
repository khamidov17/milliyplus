-- ============================================================================
-- 0009_study_plan_cache.sql
-- Study Plan is an AI-generated (Gemini) personalized feedback page, not a
-- practice launcher — see GET /api/study-plan. Generating it calls out to
-- an LLM, so the result is cached per-user and only regenerated when stale
-- (or the student explicitly asks for a refresh) to keep token spend down,
-- same cost-discipline as scripts/import-akam-questions.ts's batching.
-- ============================================================================
alter table profiles
  add column study_plan jsonb,
  add column study_plan_generated_at timestamptz;
