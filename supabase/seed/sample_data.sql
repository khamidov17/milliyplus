-- Sample demo dataset. Every question below was written for this repository
-- and is original: simple, generic exercises with no source book, past paper
-- or question bank behind them. It exists only so a fresh install has
-- something to practise and sit a mock exam on.
--
-- Run it once, after all migrations, against a development project:
--   psql "$DATABASE_URL" -f supabase/seed/sample_data.sql
-- It is idempotent (on conflict do update).
--
-- After signing in, pick "Mathematics" and/or "English" in the subject
-- onboarding step so the sample content is visible to your account.

insert into public.topics (id, subject_id, name, description, subtopics, icon_name) values
  ('sample_math_algebra',  'mathematics', 'Algebra (sample)',  'Original sample exercises: equations, functions and sequences.', array['Equations','Functions','Sequences'], 'Binary'),
  ('sample_math_geometry', 'mathematics', 'Geometry (sample)', 'Original sample exercises: triangles, circles and polygons.',   array['Triangles','Circles','Polygons'],  'Shapes'),
  ('sample_english_grammar','english',    'Grammar (sample)',  'Original sample exercises: tenses, conditionals and prepositions.', array['Tenses','Conditionals','Prepositions'], 'FileText')
on conflict (id) do update set
  name = excluded.name, description = excluded.description,
  subtopics = excluded.subtopics, icon_name = excluded.icon_name;

insert into public.questions
  (id, subject_id, topic_id, subtopic, difficulty, question_text, question_uz_text, options, correct_option_id, explanation, formula_hint)
values
  ('sample_alg_01', 'mathematics', 'sample_math_algebra', 'Equations', 'easy',
   'Solve for x: 3x + 7 = 22.',
   'x ni toping: 3x + 7 = 22.',
   '[{"id":"A","text":"3"},{"id":"B","text":"5"},{"id":"C","text":"7"},{"id":"D","text":"15"}]'::jsonb,
   'B', 'Subtract 7 from both sides to get 3x = 15, then divide by 3: x = 5.', 'Isolate x: undo addition first, then multiplication.'),
  ('sample_alg_02', 'mathematics', 'sample_math_algebra', 'Functions', 'easy',
   'If f(x) = 2x² − 3x + 1, what is f(2)?',
   'Agar f(x) = 2x² − 3x + 1 bo‘lsa, f(2) nimaga teng?',
   '[{"id":"A","text":"1"},{"id":"B","text":"3"},{"id":"C","text":"5"},{"id":"D","text":"7"}]'::jsonb,
   'B', 'f(2) = 2·4 − 3·2 + 1 = 8 − 6 + 1 = 3.', 'Substitute the value of x, then follow the order of operations.'),
  ('sample_alg_03', 'mathematics', 'sample_math_algebra', 'Equations', 'medium',
   'What is the sum of the roots of x² − 7x + 10 = 0?',
   'x² − 7x + 10 = 0 tenglama ildizlarining yig‘indisi nimaga teng?',
   '[{"id":"A","text":"5"},{"id":"B","text":"10"},{"id":"C","text":"7"},{"id":"D","text":"−7"}]'::jsonb,
   'C', 'The equation factors as (x − 2)(x − 5) = 0, so the roots are 2 and 5 and their sum is 7. (Vieta: −b/a = 7.)', 'For ax² + bx + c = 0 the sum of the roots is −b/a.'),
  ('sample_alg_04', 'mathematics', 'sample_math_algebra', 'Equations', 'medium',
   'Simplify (x² − 9) / (x − 3) for x ≠ 3.',
   'x ≠ 3 uchun (x² − 9) / (x − 3) ifodani soddalashtiring.',
   '[{"id":"A","text":"x − 3"},{"id":"B","text":"x + 3"},{"id":"C","text":"x² + 3"},{"id":"D","text":"x − 9"}]'::jsonb,
   'B', 'The numerator is a difference of squares: x² − 9 = (x − 3)(x + 3). Cancel (x − 3).', 'a² − b² = (a − b)(a + b).'),
  ('sample_alg_05', 'mathematics', 'sample_math_algebra', 'Sequences', 'hard',
   'A geometric sequence has first term 3 and common ratio 2. What is the sum of its first 6 terms?',
   'Geometrik progressiyaning birinchi hadi 3, maxraji 2. Dastlabki 6 ta hadining yig‘indisini toping.',
   '[{"id":"A","text":"96"},{"id":"B","text":"189"},{"id":"C","text":"192"},{"id":"D","text":"381"}]'::jsonb,
   'B', 'S₆ = 3·(2⁶ − 1)/(2 − 1) = 3·63 = 189.', 'Sₙ = a₁(qⁿ − 1)/(q − 1).'),
  ('sample_geo_01', 'mathematics', 'sample_math_geometry', 'Triangles', 'easy',
   'The legs of a right triangle are 6 and 8. What is the length of the hypotenuse?',
   'To‘g‘ri burchakli uchburchak katetlari 6 va 8. Gipotenuzasi nimaga teng?',
   '[{"id":"A","text":"10"},{"id":"B","text":"12"},{"id":"C","text":"14"},{"id":"D","text":"7"}]'::jsonb,
   'A', 'c² = 6² + 8² = 36 + 64 = 100, so c = 10.', 'Pythagorean theorem: a² + b² = c².'),
  ('sample_geo_02', 'mathematics', 'sample_math_geometry', 'Polygons', 'easy',
   'What is the perimeter of a rectangle with sides 9 and 5?',
   'Tomonlari 9 va 5 bo‘lgan to‘g‘ri to‘rtburchakning perimetrini toping.',
   '[{"id":"A","text":"14"},{"id":"B","text":"28"},{"id":"C","text":"45"},{"id":"D","text":"56"}]'::jsonb,
   'B', 'P = 2·(9 + 5) = 28.', 'P = 2(a + b).'),
  ('sample_geo_03', 'mathematics', 'sample_math_geometry', 'Circles', 'medium',
   'What is the area of a circle with radius 5?',
   'Radiusi 5 ga teng doira yuzini toping.',
   '[{"id":"A","text":"10π"},{"id":"B","text":"25π"},{"id":"C","text":"5π"},{"id":"D","text":"50π"}]'::jsonb,
   'B', 'A = πr² = π·25 = 25π.', 'A = πr².'),
  ('sample_geo_04', 'mathematics', 'sample_math_geometry', 'Polygons', 'medium',
   'What is the sum of the interior angles of a hexagon?',
   'Oltiburchak ichki burchaklarining yig‘indisi nimaga teng?',
   '[{"id":"A","text":"540°"},{"id":"B","text":"720°"},{"id":"C","text":"900°"},{"id":"D","text":"1080°"}]'::jsonb,
   'B', 'The sum is (n − 2)·180° = 4·180° = 720°.', 'Interior angle sum = (n − 2)·180°.'),
  ('sample_eng_01', 'english', 'sample_english_grammar', 'Tenses', 'easy',
   'She ___ to school every day.',
   'She ___ to school every day. (to‘g‘ri variantni tanlang)',
   '[{"id":"A","text":"go"},{"id":"B","text":"goes"},{"id":"C","text":"going"},{"id":"D","text":"gone"}]'::jsonb,
   'B', 'Present simple with a third-person singular subject takes -s/-es: she goes.', null),
  ('sample_eng_02', 'english', 'sample_english_grammar', 'Conditionals', 'medium',
   'If I ___ more time, I would travel more.',
   'If I ___ more time, I would travel more. (to‘g‘ri variantni tanlang)',
   '[{"id":"A","text":"have"},{"id":"B","text":"had"},{"id":"C","text":"will have"},{"id":"D","text":"having"}]'::jsonb,
   'B', 'Second conditional (unreal present): if + past simple, would + base verb.', null),
  ('sample_eng_03', 'english', 'sample_english_grammar', 'Prepositions', 'medium',
   'I have lived in this city ___ 2019.',
   'I have lived in this city ___ 2019. (to‘g‘ri variantni tanlang)',
   '[{"id":"A","text":"for"},{"id":"B","text":"since"},{"id":"C","text":"during"},{"id":"D","text":"from"}]'::jsonb,
   'B', 'Use "since" with a point in time (2019) and "for" with a length of time.', null)
on conflict (id) do update set
  question_text = excluded.question_text, question_uz_text = excluded.question_uz_text,
  options = excluded.options, correct_option_id = excluded.correct_option_id,
  explanation = excluded.explanation, formula_hint = excluded.formula_hint,
  difficulty = excluded.difficulty, subtopic = excluded.subtopic, topic_id = excluded.topic_id;

-- One fixed mini mock exam over the nine sample mathematics questions.
insert into public.mock_exam_definitions
  (id, title, subject_id, type, question_count, duration_minutes, description, passing_score, is_public, fixed_question_ids)
values
  ('sample_math_mini', 'Sample mathematics mini mock', 'mathematics', 'mini', 9, 15,
   'Nine original sample questions, for demonstration only.', 60, false,
   array['sample_alg_01','sample_alg_02','sample_alg_03','sample_alg_04','sample_alg_05',
         'sample_geo_01','sample_geo_02','sample_geo_03','sample_geo_04'])
on conflict (id) do update set
  title = excluded.title, question_count = excluded.question_count,
  duration_minutes = excluded.duration_minutes, description = excluded.description,
  passing_score = excluded.passing_score, fixed_question_ids = excluded.fixed_question_ids;
