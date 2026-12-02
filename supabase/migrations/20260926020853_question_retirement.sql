-- Retire questions without deleting them.
--
-- Some bank rows must stop being dealt into new sessions but cannot be
-- deleted, because students' past sessions and answers reference them:
-- the 47 unusable maths rows found in the 2026-09-26 bank audit (image-only
-- stems with no image, non-maths content such as election principles or
-- Navoiy's birth year) and one copy of each duplicate pair where both
-- copies have student history. Reads by id (history, review, past answers)
-- are untouched; only the functions and queries that pick questions for a
-- new session or a bank listing skip retired rows.

alter table public.questions add column if not exists is_retired boolean not null default false;

create or replace function public.practice_random_questions(p_subject_id subject_id, p_topic_id text, p_difficulty text, p_center_id uuid, p_exclude_topic_ids text[], p_limit integer)
 returns setof questions
 language sql
 set search_path to 'public', 'pg_temp'
as $function$
  select q.*
  from public.questions q
  where q.subject_id = p_subject_id
    and not q.is_retired
    and (p_topic_id is null or q.topic_id = p_topic_id)
    and (p_exclude_topic_ids is null or not (q.topic_id = any(p_exclude_topic_ids)))
    and (p_difficulty is null or q.difficulty::text = p_difficulty)
    and (
      case when p_center_id is null
        then q.is_b2b_custom = false
        else q.is_b2b_custom = false or (q.center_id = p_center_id and q.visibility = 'center')
      end
    )
  order by random()
  limit greatest(0, least(coalesce(p_limit, 0), 300));
$function$;

create or replace function public.questions_light_by_subject(p_subject_id subject_id, p_center_id uuid default null::uuid)
 returns table(id text, topic_id text)
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select q.id, q.topic_id
  from questions q
  where q.subject_id = p_subject_id
    and not q.is_retired
    and (
      (p_center_id is null and q.is_b2b_custom = false)
      or (p_center_id is not null and (q.is_b2b_custom = false or q.center_id = p_center_id))
    );
$function$;

create or replace function public.random_questions_by_subject(p_subject_id subject_id default null::subject_id, p_count integer default 20)
 returns setof questions
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select *
  from questions
  where is_b2b_custom = false
    and not is_retired
    and (p_subject_id is null or subject_id = p_subject_id)
  order by random()
  limit greatest(1, least(p_count, 100));
$function$;

update public.questions set is_retired = true where id in (
  'mathematics_md_5_823',
  'mathematics_md_7_825',
  'mathematics_md_14_861',
  'mathematics_md_10_909',
  'mathematics_md_15_884',
  'mathematics_md_8_877',
  'mathematics_md_4_555',
  'mathematics_md_2_568',
  'mathematics_md_12_548',
  'mathematics_md_6_993',
  'mathematics_md_13_969',
  'mathematics_md_13_519',
  'mathematics_md_7_1664',
  'mathematics_md_5_607',
  'mathematics_md_7_392',
  'mathematics_md_6_226',
  'mathematics_md_4_777',
  'mathematics_md_11_772',
  'mathematics_md_12_654',
  'mathematics_md_13_626',
  'mathematics_md_11_668',
  'mathematics_md_5_1126',
  'mathematics_md_14_986',
  'mathematics_md_14_1242',
  'mathematics_md_10_1357',
  'mathematics_md_2_1349',
  'mathematics_md_1_120',
  'mathematics_md_4_123',
  'mathematics_md_10_129',
  'mathematics_md_11_130',
  'mathematics_md_12_131',
  'mathematics_md_13_132',
  'mathematics_md_14_133',
  'mathematics_md_15_134',
  'mathematics_md_2_121',
  'mathematics_md_5_124',
  'mathematics_md_6_125',
  'mathematics_md_8_127',
  'mathematics_md_3_1847',
  'mathematics_md_2_46',
  'mathematics_md_7_51',
  'mathematics_md_11_1960',
  'mathematics_md_12_1961',
  'mathematics_md_8_2034',
  'mathematics_md_13_443',
  'mathematics_md_15_2135',
  'mathematics_md_14_1926',
  'mathematics_md_6_20',
  'mathematics_md_6_962',
  'mathematics_md_15_59'
) and not is_retired;
