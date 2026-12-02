-- Backfill units from the only signal that actually exists in the live data:
-- the topic id. Verified against the current database (722 topics, 37,857
-- questions) before writing this:
--
--   * 18 topics carry a school grade in the id (`biology_8_sinf_biologiya`,
--     `history_10_sinf_kirish`, `mathematics_matematika_5_sinf_sinov_testi`, …).
--     The `_sinf(_|$)` boundary is deliberate: it keeps
--     `mathematics_matematika_4_5_sinflar_uchun` ("for grades 4-5") out of a
--     single-grade unit rather than half-guessing it into "5-sinf".
--   * 8 Russian topics carry it as a bare suffix (`russian_9`, `russian_11`, …)
--   * 5 subjects have a single `<subject>_umumiy_testlar` bulk bank (physics
--     3,088 questions, chemistry 3,000, english 2,890, biology 1,379,
--     uzbek 1,061)
--   * everything else — all 351 history, 182 uzbekistan_history and 146
--     mathematics topics included — is a flat list with empty `description`
--     and empty `subtopics`, and carries NO derivable grouping.
--
-- That last set goes to a per-subject default unit and stays there. Splitting
-- history into eras or mathematics into strands would mean inventing a
-- syllabus, which is an editorial decision for an admin to make through the
-- authoring API, not something a migration may guess.
--
-- Idempotent: it only ever touches topics with `unit_id is null`, so re-running
-- it cannot undo an admin's filing or reordering, and `on conflict do nothing`
-- on (subject_id, name) stops duplicate units.

with unfiled as (
  select
    t.id as topic_id,
    t.subject_id,
    t.name,
    coalesce(
      substring(t.id from '_([0-9]+)_sinf(?:_|$)'),
      substring(t.id from '^russian_([0-9]+)$')
    ) as grade_text,
    t.id like '%\_umumiy\_testlar' as is_general_bank
  from public.topics t
  where t.unit_id is null
),
classified as (
  select
    topic_id,
    subject_id,
    name,
    case
      when grade_text ~ '^[0-9]{1,2}$' and grade_text::int between 1 and 11
        then grade_text::int
    end as grade,
    is_general_bank
  from unfiled
),
named as (
  select
    topic_id,
    subject_id,
    name,
    case
      when grade is not null then grade || '-sinf'
      when is_general_bank then 'Umumiy testlar'
      else 'Umumiy mavzular'
    end as unit_name,
    case
      when grade is not null then grade
      when is_general_bank then 90
      else 100
    end as unit_sort
  from classified
)
insert into public.units (subject_id, name, sort_order)
select distinct subject_id, unit_name, unit_sort
from named
on conflict (subject_id, name) do nothing;

-- Second pass: the units above are now visible, so the unfiled topics can be
-- attached. Repeated CTE rather than a data-modifying CTE because an INSERT ...
-- RETURNING only yields the rows it actually inserted, which on a re-run is
-- none of them.
with unfiled as (
  select
    t.id as topic_id,
    t.subject_id,
    t.name,
    coalesce(
      substring(t.id from '_([0-9]+)_sinf(?:_|$)'),
      substring(t.id from '^russian_([0-9]+)$')
    ) as grade_text,
    t.id like '%\_umumiy\_testlar' as is_general_bank
  from public.topics t
  where t.unit_id is null
),
classified as (
  select
    topic_id,
    subject_id,
    name,
    case
      when grade_text ~ '^[0-9]{1,2}$' and grade_text::int between 1 and 11
        then grade_text::int
    end as grade,
    is_general_bank
  from unfiled
),
named as (
  select
    topic_id,
    subject_id,
    name,
    case
      when grade is not null then grade || '-sinf'
      when is_general_bank then 'Umumiy testlar'
      else 'Umumiy mavzular'
    end as unit_name
  from classified
),
ranked as (
  select
    n.topic_id,
    u.id as unit_id,
    (
      coalesce((select max(t2.sort_order) from public.topics t2 where t2.unit_id = u.id), 0)
      + row_number() over (partition by u.id order by n.name, n.topic_id)
    )::int as sort_order
  from named n
  join public.units u
    on u.subject_id = n.subject_id
   and u.name = n.unit_name
)
update public.topics t
set unit_id = r.unit_id,
    sort_order = r.sort_order
from ranked r
where t.id = r.topic_id
  and t.unit_id is null;
