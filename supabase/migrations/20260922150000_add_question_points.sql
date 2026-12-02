-- Per-question points.
--
-- The Milliy Sertifikat mathematics papers weight each question separately
-- ("[1,3 ball]", "[2,2 ball]"), so correct-count alone misreports a paper: 20
-- cheap questions and 20 expensive ones are not the same 20 marks. The
-- existing question bank has no points at all, so the column is nullable and
-- every read treats null as "this question is not points-weighted".
alter table public.questions
  add column points numeric(6, 2)
  check (points is null or (points > 0 and points <= 100));

comment on column public.questions.points is
  'Marks this question is worth on its source paper. Null for the pre-existing bank, which is scored by correct-count only.';

-- points is not answer-bearing: a student may see what a question is worth
-- before answering it, exactly as on the printed paper. Added to the existing
-- column grant from 20260824103000_harden_client_data_boundaries.sql.
grant select (points) on table public.questions to anon, authenticated;

-- --------------------------------------------------------------------------
-- A mock definition's declared total. Nullable for the same reason: the
-- standard mini/full mocks are percentage-scored and have no paper total.
-- --------------------------------------------------------------------------
alter table public.mock_exam_definitions
  add column max_points numeric(7, 2)
  check (max_points is null or max_points > 0);

comment on column public.mock_exam_definitions.max_points is
  'Declared total marks for a points-weighted paper (e.g. 70.2). Null means this mock is scored by percentage only.';

-- --------------------------------------------------------------------------
-- Result rows carry the points score alongside the existing percentage score
-- rather than replacing it.
--
-- `score`/`max_score` stay exactly what they were -- percentage out of 100 --
-- because grade thresholds, XP, the leaderboard, achievements and
-- group_students.mock_score all read `score`, and redefining its unit would
-- silently rescale every one of them.
--
-- complete_mock_result() needs NO change: it inserts via
-- jsonb_populate_record(null::mock_exam_results, p_result), which picks up
-- new columns from the jsonb the Express route already builds. The server
-- stays the only thing that computes these values (see the grading block in
-- src/server/routes/student.ts) -- server-side regrading is unchanged.
-- --------------------------------------------------------------------------
alter table public.mock_exam_results
  add column points_earned numeric(7, 2),
  add column points_max numeric(7, 2);

comment on column public.mock_exam_results.points_earned is
  'Marks earned, summed server-side from questions.points over the correctly answered questions. Null when no question in the paper carried points.';
comment on column public.mock_exam_results.points_max is
  'Marks available, summed server-side from questions.points over the scored questions. Null when no question in the paper carried points.';
