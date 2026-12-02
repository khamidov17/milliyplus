-- Structured authoring fields for language-learning content.  A single
-- question may carry the shared material required to render it in the
-- English split workspace (passage/audio/transcript/writing brief).  Keeping
-- this as jsonb makes the format extensible without forcing unrelated STEM
-- questions to populate language-only columns.
alter table public.questions
  add column authoring_context jsonb not null default '{}'::jsonb;

comment on column public.questions.authoring_context is
  'Language authoring metadata: module, questionType, title, instructions, passageText, audioUrl, transcript, taskType, word limits, rubric and acceptedAnswers.';

-- Writing and short-answer questions do not have an A-D answer key. Existing
-- multiple-choice rows remain unchanged; the API enforces an option key for
-- multiple-choice content.
alter table public.questions
  alter column options set default '[]'::jsonb,
  alter column correct_option_id drop not null,
  alter column explanation set default '';

alter table public.questions
  add constraint questions_authoring_context_object
  check (jsonb_typeof(authoring_context) = 'object');

create index idx_questions_english_module
  on public.questions ((authoring_context ->> 'module'))
  where subject_id = 'english';
