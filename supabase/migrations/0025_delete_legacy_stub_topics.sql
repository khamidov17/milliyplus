-- Fully delete leftover legacy seed topics/questions from before the real
-- ~37k-question Uzbek import (English text, 0-3 questions each, already
-- excluded from every sampling path via LEGACY_STUB_TOPIC_IDS in
-- student.ts). User explicitly asked for these gone from the database, not
-- just hidden from the UI.
delete from practice_session_answers
where question_id in (
  select id from questions where topic_id in (
    'math_algebra','math_geometry','math_functions','math_trigonometry','math_probability','math_calculus','math_statistics',
    'eng_listening','eng_reading','eng_writing','eng_speaking',
    'phys_mechanics','phys_thermodynamics','phys_electricity','phys_magnetism','phys_optics','phys_atomic',
    'chem_organic','chem_inorganic','chem_physical','chem_reactions','chem_periodic',
    'bio_genetics','bio_human_body','bio_ecology','bio_botany','bio_zoology','bio_cell_biology',
    'uzb_phonetics','uzb_morphology','uzb_syntax','uzb_literature',
    'hist_ancient','hist_temurids','hist_khanates','hist_modern','mathematics_qiziqarli'
  )
);

delete from questions where topic_id in (
  'math_algebra','math_geometry','math_functions','math_trigonometry','math_probability','math_calculus','math_statistics',
  'eng_listening','eng_reading','eng_writing','eng_speaking',
  'phys_mechanics','phys_thermodynamics','phys_electricity','phys_magnetism','phys_optics','phys_atomic',
  'chem_organic','chem_inorganic','chem_physical','chem_reactions','chem_periodic',
  'bio_genetics','bio_human_body','bio_ecology','bio_botany','bio_zoology','bio_cell_biology',
  'uzb_phonetics','uzb_morphology','uzb_syntax','uzb_literature',
  'hist_ancient','hist_temurids','hist_khanates','hist_modern','mathematics_qiziqarli'
);

delete from topics where id in (
  'math_algebra','math_geometry','math_functions','math_trigonometry','math_probability','math_calculus','math_statistics',
  'eng_listening','eng_reading','eng_writing','eng_speaking',
  'phys_mechanics','phys_thermodynamics','phys_electricity','phys_magnetism','phys_optics','phys_atomic',
  'chem_organic','chem_inorganic','chem_physical','chem_reactions','chem_periodic',
  'bio_genetics','bio_human_body','bio_ecology','bio_botany','bio_zoology','bio_cell_biology',
  'uzb_phonetics','uzb_morphology','uzb_syntax','uzb_literature',
  'hist_ancient','hist_temurids','hist_khanates','hist_modern','mathematics_qiziqarli'
);
