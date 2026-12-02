-- Derive real units for the subjects the first backfill could not split.
--
-- 20260920130500_backfill_curriculum_units.sql only reads grade markers
-- (`_N_sinf`, `russian_N`) and the `_umumiy_testlar` bulk banks. Those are
-- correct and this migration does not touch them. What it left behind is the
-- problem: mathematics (146), history (351) and uzbekistan_history (182) all
-- land whole in one "Umumiy mavzular" unit, which is the 126-topics-at-once
-- list students are complaining about.
--
-- The signal it missed is the shared leading phrase. Topic ids carry it —
-- `mathematics_algebraik_ifodalar_*` is four topics of one unit — but the id is
-- a lossy slug: an apostrophe becomes `_`, so `o‘rta asrlarda` tokenizes as
-- `o` + `rta` + `asrlarda` and any prefix rule on ids invents units called
-- "O rta". `topics.name` is the string those ids were slugified from, carries
-- the same prefixes, and is already correct Uzbek typography — so the grouping
-- is read off the name and the unit label comes out readable for free.
--
-- RULES (stated because they are judgement calls, not facts):
--
--  * A candidate unit is the first 2..5 words of a topic name, compared
--    case-insensitively, and it must be a strict prefix — a name may not be
--    consumed whole by the unit it names.
--  * MINIMUM 3 topics. 2 was rejected: it turns 722 topics into dozens of
--    pair-units, which is not a curriculum. At 4 real groups disappear
--    ("Qadimgi Misr", "Buyuk geografik kashfiyotlar"). 3 is the point where
--    every surviving group is still recognisably a unit.
--  * A topic joins its LONGEST qualifying prefix, so
--    "1946 – 1991-yillarda …" does not get swallowed by a shorter one.
--  * Groups that fall under 3 once the longer prefixes have taken their
--    members are dissolved back into the remainder.
--  * A leading lesson number ("23. 1800 - 1870-yillarda Rossiya") is stripped
--    before comparison — it is a textbook ordinal, not part of the phrase.
--
-- NO PEDAGOGICAL GROUPING IS INVENTED. Everything that does not cluster stays
-- in "Umumiy mavzular", and for mathematics (127 of 145 remaining) and history
-- (218 of 347) that is most of the subject. Splitting those needs a syllabus;
-- these units are only the admin's starting point, renamable and re-orderable
-- through the existing superadmin authoring routes.
--
-- The unit label is the longest common leading phrase of the group's names,
-- not the truncated k-word prefix, so "XIX asr oxiri - XX" comes out as
-- "XIX asr oxiri - XX asr boshlarida". `min`/`max` are taken under the C
-- collation because the common-prefix-of-the-extremes shortcut is only valid
-- under byte order.
--
-- IDEMPOTENT. It reads topics that are unfiled, or filed under the default
-- "Umumiy mavzular" unit the previous backfill created — never a topic an
-- admin has filed anywhere else, and never a grade or "Umumiy testlar" unit.
-- Re-running it re-examines only the remainder, which by construction did not
-- cluster, so it is a no-op. It assigns `unit_id` and `sort_order` only;
-- `topics.id` is untouched, so the `questions.topic_id` FK is unaffected.

drop table if exists tmp_unit_derivation;

create temporary table tmp_unit_derivation (
  topic_id text primary key,
  subject_id public.subject_id not null,
  unit_name text not null
);

with candidate as (
  select
    t.id as topic_id,
    t.subject_id,
    regexp_replace(
      btrim(regexp_replace(btrim(t.name), '^[0-9]{1,3}[.)]?\s+', '')),
      '\s+', ' ', 'g'
    ) as nname
  from public.topics t
  left join public.units u on u.id = t.unit_id
  where t.unit_id is null
     or (u.name = 'Umumiy mavzular' and u.subject_id = t.subject_id)
),
tokenized as (
  select topic_id, subject_id, nname, regexp_split_to_array(nname, ' ') as words
  from candidate
),
prefix as (
  select
    z.topic_id,
    z.subject_id,
    k,
    array_to_string(z.words[1:k], ' ') as phrase
  from tokenized z
  cross join generate_series(2, 5) as k
  where array_length(z.words, 1) > k
),
qualified as (
  select subject_id, lower(phrase) as key
  from prefix
  group by 1, 2
  having count(*) >= 3
),
assigned as (
  select distinct on (p.topic_id)
    p.topic_id, p.subject_id, p.phrase, lower(p.phrase) as key
  from prefix p
  join qualified q on q.subject_id = p.subject_id and q.key = lower(p.phrase)
  order by p.topic_id, p.k desc
),
grouped as (
  select
    a.subject_id,
    a.key,
    min(a.phrase) as fallback_phrase,
    min(z.nname collate "C") as lo,
    max(z.nname collate "C") as hi
  from assigned a
  join tokenized z on z.topic_id = a.topic_id
  group by 1, 2
  having count(*) >= 3
),
measured as (
  select
    g.*,
    coalesce(
      (
        select min(i) - 1
        from generate_series(1, least(length(g.lo), length(g.hi))) as i
        where substr(g.lo, i, 1) <> substr(g.hi, i, 1)
      ),
      least(length(g.lo), length(g.hi))
    ) as common_len
  from grouped g
),
labelled as (
  select
    m.subject_id,
    m.key,
    nullif(
      btrim(regexp_replace(
        case
          when m.common_len >= length(m.lo) then m.lo
          when substr(m.lo, m.common_len + 1, 1) = ' ' then substr(m.lo, 1, m.common_len)
          else regexp_replace(substr(m.lo, 1, m.common_len), '\s+\S*$', '')
        end,
        '([[:space:].,;:–—-]|\m(va|hamda)\M)+$', '', 'i'
      )),
      ''
    ) as derived,
    m.fallback_phrase
  from measured m
),
final_name as (
  select
    l.subject_id,
    l.key,
    case
      when l.derived is not null and array_length(regexp_split_to_array(l.derived, ' '), 1) >= 2
        then l.derived
      else l.fallback_phrase
    end as unit_name
  from labelled l
)
insert into tmp_unit_derivation (topic_id, subject_id, unit_name)
select a.topic_id, a.subject_id, f.unit_name
from assigned a
join final_name f on f.subject_id = a.subject_id and f.key = a.key;

insert into public.units (subject_id, name, sort_order)
select
  d.subject_id,
  d.unit_name,
  (19 + dense_rank() over (partition by d.subject_id order by d.unit_name))::int
from (select distinct subject_id, unit_name from tmp_unit_derivation) d
on conflict (subject_id, name) do nothing;

with placed as (
  select
    d.topic_id,
    u.id as unit_id,
    row_number() over (partition by u.id order by t.name, d.topic_id)::int as sort_order
  from tmp_unit_derivation d
  join public.units u on u.subject_id = d.subject_id and u.name = d.unit_name
  join public.topics t on t.id = d.topic_id
)
update public.topics t
set unit_id = p.unit_id,
    sort_order = p.sort_order
from placed p
where t.id = p.topic_id;

drop table tmp_unit_derivation;
