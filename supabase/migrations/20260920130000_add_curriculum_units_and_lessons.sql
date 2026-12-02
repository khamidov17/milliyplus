-- Curriculum structure for the "Darslar" (Lessons) section: a unit level above
-- topics, per-topic ordering, and a topic-level explanation body.
--
-- `unit_id` is deliberately NULLABLE. Every read path has to work on a database
-- where this migration has landed but the backfill has not, and on one where an
-- admin has deliberately left a topic unfiled — in both cases the topic groups
-- under a synthetic default unit at the API layer rather than disappearing.

-- ---------------------------------------------------------------------------
-- UNITS
-- ---------------------------------------------------------------------------
create table public.units (
  id uuid primary key default gen_random_uuid(),
  subject_id public.subject_id not null,
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint units_name_not_blank check (btrim(name) <> '')
);

comment on table public.units is 'Unit level between a subject and its topics. Public read-only catalog; written only by the superadmin-gated Express authoring routes via service_role.';

create index idx_units_subject_id_sort on public.units (subject_id, sort_order, name);

-- The backfill re-runs must not duplicate units, and an admin renaming one unit
-- onto another inside the same subject would silently split a unit's topics.
create unique index uq_units_subject_name on public.units (subject_id, name);

-- ---------------------------------------------------------------------------
-- TOPICS: unit membership, ordering, and lesson body
-- ---------------------------------------------------------------------------
-- `explanation` lives on `topics` rather than in its own table: it is strictly
-- 1:1 with a topic, is read on every curriculum-tree request, carries no
-- history or per-locale variants, and holds no answer key (it is published
-- lesson prose, not question content). A side table would buy a join on the
-- hottest read in the feature and nothing else.
alter table public.topics
  add column unit_id uuid references public.units(id) on delete set null,
  add column sort_order integer not null default 0,
  add column explanation text not null default '',
  add column explanation_updated_at timestamptz;

comment on column public.topics.unit_id is 'Nullable on purpose — an unfiled topic renders under the synthetic default unit in GET /api/curriculum.';
comment on column public.topics.explanation is 'Lesson body shown in Darslar. Empty string means "no lesson written yet"; it is never null.';

create index idx_topics_unit_id_sort on public.topics (unit_id, sort_order, name);

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function public.touch_units_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.touch_units_updated_at() from public, anon, authenticated;

drop trigger if exists units_touch_updated_at on public.units;
create trigger units_touch_updated_at
  before update on public.units
  for each row execute function public.touch_units_updated_at();

-- ---------------------------------------------------------------------------
-- RLS + grants
--
-- Read is public (anon and authenticated) because the Darslar tree is browsed
-- before login, exactly like `topics`. There is deliberately NO write policy and
-- no write grant for any client role: the only writer is service_role, reached
-- solely through the requireRole('superadmin') routes in
-- src/server/routes/b2b.ts. This mirrors
-- 20260824103000_harden_client_data_boundaries.sql — an own-row policy cannot
-- express "superadmin only", so the gate stays in Express and the database
-- simply has no client write path to bypass.
-- ---------------------------------------------------------------------------
alter table public.units enable row level security;

drop policy if exists units_select_all on public.units;
create policy units_select_all on public.units
  for select to anon, authenticated
  using (true);

revoke all privileges on table public.units from public, anon, authenticated;
grant select (id, subject_id, name, description, sort_order, created_at, updated_at)
  on table public.units to anon, authenticated;
grant select, insert, update, delete on table public.units to service_role;

-- `topics` predates the hardening pass and still carries the default broad
-- grants behind its select-only policy set. Make the boundary explicit now that
-- the table has admin-authored content on it.
revoke all privileges on table public.topics from public, anon, authenticated;
grant select (
  id,
  subject_id,
  unit_id,
  name,
  description,
  subtopics,
  icon_name,
  sort_order,
  explanation,
  explanation_updated_at,
  created_at
) on table public.topics to anon, authenticated;
grant select, insert, update, delete on table public.topics to service_role;
