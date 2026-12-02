-- Split mathematics into a real, editorially authored unit structure.
--
-- WHY THIS IS HAND-WRITTEN AND NOT DERIVED
--
-- 20260920131000_derive_curriculum_units_from_topic_prefixes.sql extracted
-- everything a shared leading phrase could extract. What it left is the actual
-- problem: 127 of the 146 mathematics topics are distinct concepts that share
-- no phrase at all ("Aniq integral", "Chiziqli funksiya", "Arifmetik
-- progressiya"), so they sat together in one "Umumiy mavzular" list. No
-- algorithm groups those — it needs a syllabus. This migration therefore maps
-- every topic by id, one row per topic, so a human can read the filing decision
-- instead of reverse-engineering a pattern.
--
-- THE STRANDS
--
-- Chosen along the standard Milliy Sertifikat / DTM mathematics syllabus,
-- ordered foundations-first (arithmetic -> algebra -> functions -> analysis ->
-- geometry -> applied):
--
--   10 Natural sonlar, butun sonlar va kasrlar   arithmetic + divisibility
--   20 Algebraik ifodalar                        polynomials, identities, radicals
--   30 Tenglamalar va tengsizliklar              linear/quadratic/rational/irrational
--   40 Tenglamalar sistemasi                     systems, kept as its own strand
--   50 Modul va modulli ifodalar                 modulus, kept as its own strand
--   60 Funksiyalar va ularning xossalari         functions incl. exponential/log
--   70 Progressiyalar                            arithmetic/geometric sequences
--   80 Trigonometriya                            from first notions to trig (in)equalities
--   90 Hosila va integral                        derivatives, tangents, extrema, integrals
--  100 Planimetriya. Uchburchaklar               angles, lines, triangles
--  110 Planimetriya. Ko’pburchaklar va to’rtburchaklar
--  120 Aylana va doira                           circle itself + every "X va aylana" pairing
--  130 Koordinatalar va vektorlar                coordinate method and vectors
--  140 Stereometriya                             solids, surfaces, volumes, inscribed spheres
--  150 Ehtimollar va kombinatorika               probability/combinatorics strand
--  160 Matnli masalalar                          motion/work/mixture/percent/number problems
--  170 Aralash va sinov testlari                 mixed banks and grade-level trial tests
--
-- Five units already exist and are REUSED BY ID, so their topics keep their
-- home and no id churn reaches `questions` or any saved filter:
--
--   0924c48f  "Natural va butun sonlar"  -> renamed, absorbs the 4 "Kasrlar." topics
--   99c5dc9b  "Algebraik ifodalar"       -> name kept, absorbs the 4 "Ildizlar." topics
--   54affb2a  "Modul. Modulli"           -> renamed (it was a truncated slug prefix)
--   5e854f51  "Tenglamalar sisitemasi"   -> renamed, source-data typo fixed
--   b130a0bc  "5-sinf"                   -> renamed, absorbs the other trial-test banks
--
-- "Umumiy mavzular" (78ab18e8) ends up empty and is deleted at the bottom by
-- the generic "delete maths units with no topics" step.
--
-- JUDGEMENT CALLS A HUMAN SHOULD RE-CHECK IN THE ADMIN UI
--
--  * "Kosinuslar va sinuslar teoremalari" -> Trigonometriya. It is a triangle
--    result and could equally sit in Planimetriya. Uchburchaklar.
--  * "Koordinatalar sistemasi" and "Aylana tenglamasi" -> Koordinatalar va
--    vektorlar (analytic geometry), not Aylana va doira / Funksiyalar.
--  * "Urinmaning burchak koeffisienti" / "Urinmaning tenglamasi" -> Hosila va
--    integral. These are the derivative's tangent line, NOT the circle tangent
--    ("Urinma va kesuvchi", "Urinma, vatar, radius, diametr"), which stays in
--    Aylana va doira.
--  * Every "X va shar" / "X va aylana" topic is filed with the containing
--    figure's strand: sphere pairings -> Stereometriya, circle pairings ->
--    Aylana va doira.
--  * "Aralash bo’lim" and "Matematika Test - 1" are mixed question banks, not
--    a concept; they sit in Aralash va sinov testlari with the grade tests.
--  * "Ehtimollar va kombinatorika" is a unit of one topic. It is kept separate
--    because it is a real DTM strand that content will grow into, not folded
--    into Matnli masalalar.
--
-- SAFETY
--
--  * Idempotent: unit upserts are id- or (subject_id, name)-keyed, the topic
--    mapping is a deterministic full assignment, the cleanup only removes maths
--    units that hold no topics.
--  * Touches `subject_id = 'mathematics'` only. Other subjects' units and
--    topics are never read or written.
--  * Writes `topics.unit_id` and `topics.sort_order` and nothing else.
--    `topics.id` and `topics.name` are untouched, so the `questions.topic_id`
--    FK is unaffected.
--  * Fails loudly rather than silently leaving topics unfiled: it raises if the
--    mapping names a topic that does not exist, if a maths topic is missing
--    from the mapping, or if any maths topic is left with a null unit_id.

-- ---------------------------------------------------------------------------
-- 1. Units: rename/re-order the five kept ones, insert the twelve new ones.
-- ---------------------------------------------------------------------------
update public.units set name = 'Natural sonlar, butun sonlar va kasrlar', sort_order = 10
  where id = '0924c48f-c93f-4408-9c6e-7a48ab356690' and subject_id = 'mathematics';
update public.units set name = 'Algebraik ifodalar', sort_order = 20
  where id = '99c5dc9b-3fc6-4e26-ae39-4e9a59707b16' and subject_id = 'mathematics';
update public.units set name = 'Tenglamalar sistemasi', sort_order = 40
  where id = '5e854f51-0832-4373-9cf1-fefc45236472' and subject_id = 'mathematics';
update public.units set name = 'Modul va modulli ifodalar', sort_order = 50
  where id = '54affb2a-9b19-4fc2-83b9-d6e235899ffb' and subject_id = 'mathematics';
update public.units set name = 'Aralash va sinov testlari', sort_order = 170
  where id = 'b130a0bc-dc0c-4898-b763-116357681c35' and subject_id = 'mathematics';

insert into public.units (subject_id, name, sort_order) values
  ('mathematics', 'Tenglamalar va tengsizliklar', 30),
  ('mathematics', 'Funksiyalar va ularning xossalari', 60),
  ('mathematics', 'Progressiyalar', 70),
  ('mathematics', 'Trigonometriya', 80),
  ('mathematics', 'Hosila va integral', 90),
  ('mathematics', 'Planimetriya. Uchburchaklar', 100),
  ('mathematics', 'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 110),
  ('mathematics', 'Aylana va doira', 120),
  ('mathematics', 'Koordinatalar va vektorlar', 130),
  ('mathematics', 'Stereometriya', 140),
  ('mathematics', 'Ehtimollar va kombinatorika', 150),
  ('mathematics', 'Matnli masalalar', 160)
on conflict (subject_id, name) do update set sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- 2. The editorial mapping. One row per topic: (topic id, unit name, position).
--    146 rows, read top to bottom in unit order.
-- ---------------------------------------------------------------------------
drop table if exists tmp_math_topic_units;

create temporary table tmp_math_topic_units (
  topic_id   text primary key,
  unit_name  text not null,
  sort_order integer not null
);

insert into tmp_math_topic_units (topic_id, unit_name, sort_order) values
-- Natural sonlar, butun sonlar va kasrlar (10)
('mathematics_natural_va_butun_sonlar_boshlang_ich_tushunchalar_hisoblashg', 'Natural sonlar, butun sonlar va kasrlar', 1),
('mathematics_natural_va_butun_sonlar_butun_sonlar',                        'Natural sonlar, butun sonlar va kasrlar', 2),
('mathematics_natural_va_butun_sonlar_bo_linish_belgilari',                 'Natural sonlar, butun sonlar va kasrlar', 3),
('mathematics_natural_va_butun_sonlar_qoldiqli_bo_lish',                    'Natural sonlar, butun sonlar va kasrlar', 4),
('mathematics_natural_va_butun_sonlar_umumiy_bo_luvchi_va_umumiy_karrali_e','Natural sonlar, butun sonlar va kasrlar', 5),
('mathematics_natural_va_butun_sonlar_oxirgi_raqam',                        'Natural sonlar, butun sonlar va kasrlar', 6),
('mathematics_kasrlar_oddiy_kasrlar',                                       'Natural sonlar, butun sonlar va kasrlar', 7),
('mathematics_kasrlar_o_nli_kasrlar',                                       'Natural sonlar, butun sonlar va kasrlar', 8),
('mathematics_kasrlar_cheksiz_davriy_o_nli_kasrlar',                        'Natural sonlar, butun sonlar va kasrlar', 9),
('mathematics_kasrlar_butun_va_kasr_qismli_sonlar',                         'Natural sonlar, butun sonlar va kasrlar', 10),

-- Algebraik ifodalar (8)
('mathematics_algebraik_ifodalar_ko_phadlarning_standart_shakli',           'Algebraik ifodalar', 1),
('mathematics_algebraik_ifodalar_qisqa_ko_paytirish_formulalari',           'Algebraik ifodalar', 2),
('mathematics_algebraik_ifodalar_ko_phadlarni_ko_paytuvchilarga_ajratish',  'Algebraik ifodalar', 3),
('mathematics_algebraik_ifodalar_ayniyatlarni_isbotlash_ifodalarni_soddala','Algebraik ifodalar', 4),
('mathematics_ildizlar_n_darajali_ildiz_ratsional_ko_rsatkichli_daraja',    'Algebraik ifodalar', 5),
('mathematics_ildizlar_ildizlarga_oid_formulalarning_qo_llanilishi',        'Algebraik ifodalar', 6),
('mathematics_ildizlar_ifodalarni_soddalashtiring',                         'Algebraik ifodalar', 7),
('mathematics_ildizlar_hisoblashga_oid_misollar',                           'Algebraik ifodalar', 8),

-- Tenglamalar va tengsizliklar (13)
('mathematics_tenglamalar_chiziqlli_tenglamalar_proportsiya',               'Tenglamalar va tengsizliklar', 1),
('mathematics_tenglamalar_parametrli_chiziqli_tenglamalar',                 'Tenglamalar va tengsizliklar', 2),
('mathematics_tenglamalar_kvadrat_tenglamalar',                             'Tenglamalar va tengsizliklar', 3),
('mathematics_tenglamalar_viyet_teoremasi',                                 'Tenglamalar va tengsizliklar', 4),
('mathematics_tenglamalar_parametrli_kvadrat_tenglamalar',                  'Tenglamalar va tengsizliklar', 5),
('mathematics_tenglamalar_ratsional_tenglamalar',                           'Tenglamalar va tengsizliklar', 6),
('mathematics_irratsional_tenglamalar',                                     'Tenglamalar va tengsizliklar', 7),
('mathematics_tengsizliklar_chiziqli_tengsizliklar',                        'Tenglamalar va tengsizliklar', 8),
('mathematics_tengsizliklar_chiziqli_tengsizliklar_sistemasi',              'Tenglamalar va tengsizliklar', 9),
('mathematics_tengsizliklar_oraliqlar_usuli',                               'Tenglamalar va tengsizliklar', 10),
('mathematics_irratsional_tengsizliklar',                                   'Tenglamalar va tengsizliklar', 11),
('mathematics_tengsizliklar_parametrli_tengsizliklar',                      'Tenglamalar va tengsizliklar', 12),
('mathematics_tengsizliklar_tengsizliklarni_isbotlash',                     'Tenglamalar va tengsizliklar', 13),

-- Tenglamalar sistemasi (4)
('mathematics_tenglamalar_sisitemasi_chiziqli_tenglamalar_sistemasi',       'Tenglamalar sistemasi', 1),
('mathematics_tenglamalar_sisitemasi_chiziqli_va_ikkinchi_darajali_tenglam','Tenglamalar sistemasi', 2),
('mathematics_tenglamalar_sisitemasi_ikkinchi_va_undan_yuqori_darajali_ten','Tenglamalar sistemasi', 3),
('mathematics_tenglamalar_sisitemasi_parametrli_tenglamalar_sistemasi',     'Tenglamalar sistemasi', 4),

-- Modul va modulli ifodalar (4)
('mathematics_modul_modulli_ifodalar',                                      'Modul va modulli ifodalar', 1),
('mathematics_modul_modulli_tenglamalar',                                   'Modul va modulli ifodalar', 2),
('mathematics_modul_modulli_tengsizliklar',                                 'Modul va modulli ifodalar', 3),
('mathematics_modul_modulli_tenglamalar_va_tengsizliklar_sistemasi',        'Modul va modulli ifodalar', 4),

-- Funksiyalar va ularning xossalari (11)
('mathematics_funksiyalarning_xossalari',                                   'Funksiyalar va ularning xossalari', 1),
('mathematics_chiziqli_funksiya',                                           'Funksiyalar va ularning xossalari', 2),
('mathematics_kvadrat_funksiya',                                            'Funksiyalar va ularning xossalari', 3),
('mathematics_teskari_funksiya',                                            'Funksiyalar va ularning xossalari', 4),
('mathematics_ko_rsatkichli_funksiya_va_uning_xossalari',                   'Funksiyalar va ularning xossalari', 5),
('mathematics_ko_rsatkichli_tenglamalar',                                   'Funksiyalar va ularning xossalari', 6),
('mathematics_ko_rsatkichli_tengsizliklar',                                 'Funksiyalar va ularning xossalari', 7),
('mathematics_logarifmik_funksiya_va_uning_xossalari',                      'Funksiyalar va ularning xossalari', 8),
('mathematics_logarifmik_ifodalarni_shakl_almashtirish',                    'Funksiyalar va ularning xossalari', 9),
('mathematics_logarifmik_tenglamalar',                                      'Funksiyalar va ularning xossalari', 10),
('mathematics_logarifmik_tengsizliklar',                                    'Funksiyalar va ularning xossalari', 11),

-- Progressiyalar (4)
('mathematics_arifmetik_progressiya',                                       'Progressiyalar', 1),
('mathematics_geometrik_progressiya_n_hadi_formulasi',                      'Progressiyalar', 2),
('mathematics_dastlabki_n_ta_hadi_yig_indisi',                              'Progressiyalar', 3),
('mathematics_cheksiz_kamayuvchi_geometrik_progressiya',                    'Progressiyalar', 4),

-- Trigonometriya (14)
('mathematics_trigonometriya_boshlang_ich_tushunchalar',                    'Trigonometriya', 1),
('mathematics_burchak_sinusi_kosinusi_tangensi_va_kotangensi',              'Trigonometriya', 2),
('mathematics_trigonometriyaning_asosiy_ayniyatlari',                       'Trigonometriya', 3),
('mathematics_keltirish_formulalari',                                       'Trigonometriya', 4),
('mathematics_qo_shish_formulalari',                                        'Trigonometriya', 5),
('mathematics_ikkilangan_burchak_formulalari',                              'Trigonometriya', 6),
('mathematics_yarim_burchak_formulalari',                                   'Trigonometriya', 7),
('mathematics_yig_indi_va_ayirmalar_uchun_formulalar',                      'Trigonometriya', 8),
('mathematics_ko_paytma_uchun_formulalar',                                  'Trigonometriya', 9),
('mathematics_trigonometrik_funksiyalar_va_ularning_xossalari',             'Trigonometriya', 10),
('mathematics_arksinus_arkkosinus_arktangens_va_arkkotangens',              'Trigonometriya', 11),
('mathematics_trigonometrik_tenglamalar',                                   'Trigonometriya', 12),
('mathematics_trigonometrik_tengsizliklar',                                 'Trigonometriya', 13),
('mathematics_kosinuslar_va_sinuslar_teoremalari',                          'Trigonometriya', 14),

-- Hosila va integral (13)
('mathematics_hosila_yig_indi_va_ayirmaning_hosilasi',                      'Hosila va integral', 1),
('mathematics_ko_paytmaning_hosilasi',                                      'Hosila va integral', 2),
('mathematics_bo_linmaning_hosilasi',                                       'Hosila va integral', 3),
('mathematics_murakkab_funksiyaning_hosilasi',                              'Hosila va integral', 4),
('mathematics_hosilaning_mexanik_ma_nosi',                                  'Hosila va integral', 5),
('mathematics_urinmaning_burchak_koeffisienti',                             'Hosila va integral', 6),
('mathematics_urinmaning_tenglamasi',                                       'Hosila va integral', 7),
('mathematics_funksiyaning_o_sish_va_kamayish_oraliqlari',                  'Hosila va integral', 8),
('mathematics_funksiyaning_ekstremumlari',                                  'Hosila va integral', 9),
('mathematics_funksiyaning_oraliqdagi_eng_katta_va_eng_kichik_qiymatlari',  'Hosila va integral', 10),
('mathematics_boshlang_ich_funksiyani_topish_qoidalari',                    'Hosila va integral', 11),
('mathematics_aniq_integral',                                               'Hosila va integral', 12),
('mathematics_egri_chiziqli_trapetsiyaning_yuzi',                           'Hosila va integral', 13),

-- Planimetriya. Uchburchaklar (11)
('mathematics_planimetriya_burchaklar_masofalar',                           'Planimetriya. Uchburchaklar', 1),
('mathematics_parallel_to_g_ri_chiziqlar',                                  'Planimetriya. Uchburchaklar', 2),
('mathematics_uchburchaklar',                                               'Planimetriya. Uchburchaklar', 3),
('mathematics_uchburchak_burchaklari',                                      'Planimetriya. Uchburchaklar', 4),
('mathematics_to_g_ri_burchakli_uchburchak_pifagor_teoremasi',              'Planimetriya. Uchburchaklar', 5),
('mathematics_katetlarning_gipotenuzadagi_proyeksiyalari',                  'Planimetriya. Uchburchaklar', 6),
('mathematics_uchburchak_medianasining_xossalari',                          'Planimetriya. Uchburchaklar', 7),
('mathematics_uchburchak_bissektrisasining_xossalari',                      'Planimetriya. Uchburchaklar', 8),
('mathematics_uchburchak_balandligining_xossalari',                         'Planimetriya. Uchburchaklar', 9),
('mathematics_uchburchaklarning_o_xshashligi',                              'Planimetriya. Uchburchaklar', 10),
('mathematics_uchburchakning_yuzi',                                         'Planimetriya. Uchburchaklar', 11),

-- Planimetriya. Ko’pburchaklar va to’rtburchaklar (8)
('mathematics_ko_pburchaklar',                                              'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 1),
('mathematics_to_rtburchak_to_g_ri_to_rtburchak_va_kvadrat',                'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 2),
('mathematics_to_g_ri_to_rtburchak',                                        'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 3),
('mathematics_kvadrat',                                                     'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 4),
('mathematics_parallelogramm',                                              'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 5),
('mathematics_romb',                                                        'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 6),
('mathematics_trapetsiya',                                                  'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 7),
('mathematics_trapetsiyaning_yuzi',                                         'Planimetriya. Ko’pburchaklar va to’rtburchaklar', 8),

-- Aylana va doira (15)
('mathematics_urinma_vatar_radius_diametr',                                 'Aylana va doira', 1),
('mathematics_urinma_va_kesuvchi',                                          'Aylana va doira', 2),
('mathematics_kesishuvchi_vatarlar',                                        'Aylana va doira', 3),
('mathematics_ichki_chizilgan_va_markaziy_burchaklar_urinma_va_vatar_orasi','Aylana va doira', 4),
('mathematics_aylananing_uzunligi',                                         'Aylana va doira', 5),
('mathematics_aylananing_yoyining_uzunligi',                                'Aylana va doira', 6),
('mathematics_doiraning_yuzi',                                              'Aylana va doira', 7),
('mathematics_doira_sektori_va_segmentining_yuzi',                          'Aylana va doira', 8),
('mathematics_uchburchak_va_aylana',                                        'Aylana va doira', 9),
('mathematics_uchburchakka_tashqi_chizilgan_aylana',                        'Aylana va doira', 10),
('mathematics_kvadrat_va_aylana',                                           'Aylana va doira', 11),
('mathematics_to_g_ri_to_rtburchak_va_aylana',                              'Aylana va doira', 12),
('mathematics_romb_va_aylana',                                              'Aylana va doira', 13),
('mathematics_trapetsiya_va_aylana',                                        'Aylana va doira', 14),
('mathematics_ko_pburchak_va_aylana',                                       'Aylana va doira', 15),

-- Koordinatalar va vektorlar (7)
('mathematics_koordinatalar_sistemasi',                                     'Koordinatalar va vektorlar', 1),
('mathematics_aylana_tenglamasi',                                           'Koordinatalar va vektorlar', 2),
('mathematics_vektorning_koordinatalari',                                   'Koordinatalar va vektorlar', 3),
('mathematics_vektorning_uzunligi',                                         'Koordinatalar va vektorlar', 4),
('mathematics_vektorlarning_kollinearligi',                                 'Koordinatalar va vektorlar', 5),
('mathematics_vektorlarning_skalyar_ko_paytmasi',                           'Koordinatalar va vektorlar', 6),
('mathematics_ikki_vektor_orasidagi_burchak',                               'Koordinatalar va vektorlar', 7),

-- Stereometriya (14)
('mathematics_streometriya_fazoda_to_g_ri_chiziqlar_va_tekisliklar',        'Stereometriya', 1),
('mathematics_prizma',                                                      'Stereometriya', 2),
('mathematics_parallelepiped',                                              'Stereometriya', 3),
('mathematics_kublar',                                                      'Stereometriya', 4),
('mathematics_piramida_to_la_sirtining_yuzi',                               'Stereometriya', 5),
('mathematics_piramidaning_hajmi',                                          'Stereometriya', 6),
('mathematics_kesik_piramida',                                              'Stereometriya', 7),
('mathematics_aylanish_jismlari_silindr',                                   'Stereometriya', 8),
('mathematics_konus',                                                       'Stereometriya', 9),
('mathematics_shar_va_sfera',                                               'Stereometriya', 10),
('mathematics_prizma_va_shar',                                              'Stereometriya', 11),
('mathematics_piramida_va_shar',                                            'Stereometriya', 12),
('mathematics_silindr_va_shar',                                             'Stereometriya', 13),
('mathematics_konus_va_shar',                                               'Stereometriya', 14),

-- Ehtimollar va kombinatorika (1)
('mathematics_ehtimollar_va_kombinatorika',                                 'Ehtimollar va kombinatorika', 1),

-- Matnli masalalar (5)
('mathematics_sonlarga_oid_masalalar',                                      'Matnli masalalar', 1),
('mathematics_prosentga_oid_masalalar',                                     'Matnli masalalar', 2),
('mathematics_harakatga_oid_masalalar',                                     'Matnli masalalar', 3),
('mathematics_ishga_oid_masalalar',                                         'Matnli masalalar', 4),
('mathematics_aralashmaga_oid_masalalar',                                   'Matnli masalalar', 5),

-- Aralash va sinov testlari (4)
('mathematics_matematika_4_5_sinflar_uchun',                                'Aralash va sinov testlari', 1),
('mathematics_matematika_5_sinf_sinov_testi',                               'Aralash va sinov testlari', 2),
('mathematics_matematika_test_1',                                           'Aralash va sinov testlari', 3),
('mathematics_aralash_bo_lim',                                              'Aralash va sinov testlari', 4);

-- ---------------------------------------------------------------------------
-- 3. Pre-flight: the mapping must match the live topic set exactly, and every
--    unit name it references must exist. A typo here would silently leave a
--    topic unfiled, so it aborts instead.
-- ---------------------------------------------------------------------------
do $$
declare
  unknown_topics text;
  unmapped_topics text;
  unknown_units text;
begin
  select string_agg(m.topic_id, ', ')
    into unknown_topics
    from tmp_math_topic_units m
    left join public.topics t
      on t.id = m.topic_id and t.subject_id = 'mathematics'
   where t.id is null;
  if unknown_topics is not null then
    raise exception 'Mapping names topic ids that are not mathematics topics: %', unknown_topics;
  end if;

  select string_agg(t.id, ', ')
    into unmapped_topics
    from public.topics t
    left join tmp_math_topic_units m on m.topic_id = t.id
   where t.subject_id = 'mathematics' and m.topic_id is null;
  if unmapped_topics is not null then
    raise exception 'Mathematics topics missing from the mapping: %', unmapped_topics;
  end if;

  select string_agg(distinct m.unit_name, ', ')
    into unknown_units
    from tmp_math_topic_units m
    left join public.units u
      on u.subject_id = 'mathematics' and u.name = m.unit_name
   where u.id is null;
  if unknown_units is not null then
    raise exception 'Mapping references mathematics units that do not exist: %', unknown_units;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. File every mathematics topic.
-- ---------------------------------------------------------------------------
update public.topics t
   set unit_id = u.id,
       sort_order = m.sort_order
  from tmp_math_topic_units m
  join public.units u
    on u.subject_id = 'mathematics' and u.name = m.unit_name
 where t.id = m.topic_id
   and t.subject_id = 'mathematics'
   and (t.unit_id is distinct from u.id or t.sort_order is distinct from m.sort_order);

-- ---------------------------------------------------------------------------
-- 5. Drop mathematics units left holding nothing — "Umumiy mavzular" above all.
-- ---------------------------------------------------------------------------
delete from public.units u
 where u.subject_id = 'mathematics'
   and not exists (select 1 from public.topics t where t.unit_id = u.id);

-- ---------------------------------------------------------------------------
-- 6. Post-flight: no mathematics topic may be left unfiled.
-- ---------------------------------------------------------------------------
do $$
declare
  leftover integer;
begin
  select count(*) into leftover
    from public.topics
   where subject_id = 'mathematics' and unit_id is null;
  if leftover > 0 then
    raise exception 'Mathematics still has % unfiled topic(s)', leftover;
  end if;
end;
$$;

drop table if exists tmp_math_topic_units;
