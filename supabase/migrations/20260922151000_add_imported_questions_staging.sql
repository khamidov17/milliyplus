-- Staging area for bulk PDF imports (the 51 mathematics mock papers).
--
-- The papers carry no answer key: the key arrives separately, weeks later.
-- A question with no key is ungradeable, and an ungradeable question served
-- to a student silently marks every attempt wrong. So imported rows land
-- here, outside `questions`, and reach the live bank only through
-- promote_imported_question(), which refuses anything unkeyed.
--
-- Note for whoever reads this next: questions.correct_option_id is NOT
-- actually `not null` any more -- 20260823190514_english_question_authoring.sql
-- dropped it so English writing/short-answer items could exist. The
-- "no unkeyed question reaches a student" invariant therefore lives in the
-- API and in this promote function, not in that column.

create table public.imported_questions (
  id uuid primary key default gen_random_uuid(),

  -- Provenance. source_file is the PDF basename exactly as delivered
  -- ("MOCK 36 (1).pdf"); mock_number is the human exam number printed on it.
  source_file text not null,
  mock_number integer not null,
  question_number integer not null,
  source_page integer,

  subject_id public.subject_id not null default 'mathematics',
  topic_id text references public.topics(id) on delete restrict,
  subtopic text,
  difficulty public.difficulty_level not null default 'medium',

  question_text text not null,
  options jsonb not null default '[]'::jsonb,
  explanation text not null default '',
  formula_hint text,

  -- The PDFs print points per question in Uzbek decimal-comma form
  -- ("[1,3 ball]", "[2,2 ball]"). Stored as a real number, not the label.
  points numeric(6,2),

  is_open_question boolean not null default false,
  open_answer_type text check (open_answer_type in ('number', 'text', 'subparts')),
  sub_parts jsonb,
  accepted_answers text[] not null default '{}',

  -- image_assets holds the filenames scripts/extract-pdf-images.mjs produced
  -- for this question's page, before anyone has decided which one belongs to
  -- which question. image_url is set once the chosen asset is uploaded.
  image_assets text[] not null default '{}',
  image_url text,

  correct_option_id public.option_id,
  answer_status text not null default 'pending'
    check (answer_status in ('pending', 'keyed', 'rejected')),
  review_note text,

  promoted_question_id text references public.questions(id) on delete set null,
  promoted_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (source_file, question_number),

  constraint chk_imported_options_array check (jsonb_typeof(options) = 'array'),
  constraint chk_imported_sub_parts_array check (sub_parts is null or jsonb_typeof(sub_parts) = 'array'),
  constraint chk_imported_points_positive check (points is null or points > 0),
  -- 'keyed' is the promote gate: a row may only claim it once it actually
  -- carries a key of the right shape for its question type.
  constraint chk_imported_keyed_has_answer check (
    answer_status <> 'keyed'
    or (is_open_question = false and correct_option_id is not null)
    -- coalesce because array_length of an empty array is null, not 0, and a
    -- null check expression passes.
    or (is_open_question = true and coalesce(array_length(accepted_answers, 1), 0) >= 1)
  )
);

comment on table public.imported_questions is
  'Keyless staging for bulk-imported exam papers. Unpublished content: service_role only, no client grants. Rows reach public.questions exclusively via promote_imported_question().';
comment on column public.imported_questions.answer_status is
  'pending = no key yet; keyed = key supplied and shape-checked, eligible for promotion; rejected = will not be published.';
comment on column public.imported_questions.points is
  'Per-question points printed on the paper, e.g. 1.3 for "[1,3 ball]".';
comment on column public.imported_questions.image_assets is
  'Candidate diagram filenames from scripts/extract-pdf-images.mjs, before triage.';

-- The promote step selects keyed-but-unpromoted rows; the review UI selects
-- by paper.
create index idx_imported_questions_promotable
  on public.imported_questions (answer_status)
  where promoted_question_id is null;
create index idx_imported_questions_source
  on public.imported_questions (source_file, question_number);
create index idx_imported_questions_mock
  on public.imported_questions (mock_number, question_number);
create index idx_imported_questions_topic_id
  on public.imported_questions (topic_id);
create index idx_imported_questions_promoted_question_id
  on public.imported_questions (promoted_question_id);

create trigger imported_questions_set_updated_at
  before update on public.imported_questions
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------------------
-- RLS + grants. Follows 20260824102700_revoke_service_only_table_grants.sql:
-- no policies at all, and the default table grants revoked as a second,
-- explicit boundary. This is unpublished content with answer keys in it --
-- no student, teacher or center admin may read a single row.
-- --------------------------------------------------------------------------
alter table public.imported_questions enable row level security;
alter table public.imported_questions force row level security;

revoke all privileges on table public.imported_questions from public, anon, authenticated;
grant select, insert, update, delete on table public.imported_questions to service_role;

-- --------------------------------------------------------------------------
-- Promote. Idempotent: the target id is derived from the paper coordinates,
-- so re-running refreshes the published row instead of creating a second one.
-- --------------------------------------------------------------------------
create function public.promote_imported_question(p_imported_id uuid)
returns text
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_staged public.imported_questions%rowtype;
  v_question_id text;
  v_context jsonb;
begin
  select * into v_staged
  from public.imported_questions
  where id = p_imported_id
  for update;

  if not found then
    raise exception 'imported_question_not_found' using errcode = 'P0002';
  end if;

  if v_staged.answer_status <> 'keyed' then
    raise exception 'imported_question_not_keyed' using errcode = '23514';
  end if;
  if v_staged.topic_id is null then
    raise exception 'imported_question_missing_topic' using errcode = '23514';
  end if;

  -- Belt and braces over chk_imported_keyed_has_answer: that constraint can
  -- only see the row as written, and a later UPDATE that clears the key while
  -- leaving answer_status alone would slip past it under a different
  -- constraint-ordering. Promotion is the last gate before a student sees it.
  if v_staged.is_open_question then
    if coalesce(array_length(v_staged.accepted_answers, 1), 0) < 1 then
      raise exception 'imported_question_not_keyed' using errcode = '23514';
    end if;
  else
    if v_staged.correct_option_id is null then
      raise exception 'imported_question_not_keyed' using errcode = '23514';
    end if;
    if jsonb_array_length(v_staged.options) < 2 then
      raise exception 'imported_question_missing_options' using errcode = '23514';
    end if;
    if not exists (
      select 1 from jsonb_array_elements(v_staged.options) as o
      where o ->> 'id' = v_staged.correct_option_id::text
    ) then
      raise exception 'imported_question_key_not_an_option' using errcode = '23514';
    end if;
  end if;

  v_question_id := format('imported_mock%s_q%s', v_staged.mock_number, v_staged.question_number);

  -- A B2B-authored row must never be silently overwritten by an import. The
  -- id namespace makes a collision near-impossible; the guard costs nothing.
  if exists (select 1 from public.questions where id = v_question_id and is_b2b_custom) then
    raise exception 'imported_question_id_collides_with_custom_question' using errcode = '23505';
  end if;

  v_context := case
    when v_staged.is_open_question
      then jsonb_build_object('acceptedAnswers', to_jsonb(v_staged.accepted_answers))
    else '{}'::jsonb
  end;

  insert into public.questions (
    id, subject_id, topic_id, subtopic, difficulty,
    question_text, image_url, options, correct_option_id, explanation,
    formula_hint, points, is_open_question, open_answer_type, sub_parts,
    authoring_context, is_b2b_custom, center_id, visibility, updated_at
  ) values (
    v_question_id, v_staged.subject_id, v_staged.topic_id, v_staged.subtopic, v_staged.difficulty,
    v_staged.question_text, v_staged.image_url, v_staged.options, v_staged.correct_option_id, v_staged.explanation,
    v_staged.formula_hint, v_staged.points, v_staged.is_open_question, v_staged.open_answer_type, v_staged.sub_parts,
    v_context, false, null, 'center', now()
  )
  on conflict (id) do update set
    subject_id = excluded.subject_id,
    topic_id = excluded.topic_id,
    subtopic = excluded.subtopic,
    difficulty = excluded.difficulty,
    question_text = excluded.question_text,
    image_url = excluded.image_url,
    options = excluded.options,
    correct_option_id = excluded.correct_option_id,
    explanation = excluded.explanation,
    formula_hint = excluded.formula_hint,
    points = excluded.points,
    is_open_question = excluded.is_open_question,
    open_answer_type = excluded.open_answer_type,
    sub_parts = excluded.sub_parts,
    authoring_context = excluded.authoring_context,
    updated_at = now();

  update public.imported_questions
  set promoted_question_id = v_question_id,
      promoted_at = now()
  where id = p_imported_id;

  return v_question_id;
end;
$$;

comment on function public.promote_imported_question(uuid) is
  'Moves one fully-keyed staged question into public.questions under a deterministic id. Idempotent; raises rather than publishing anything unkeyed, untopiced, or whose key is not one of its own options.';

revoke all on function public.promote_imported_question(uuid) from public, anon, authenticated;
grant execute on function public.promote_imported_question(uuid) to service_role;
