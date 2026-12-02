-- Small, original product-test pack for the English student flow.
-- It is deliberately labelled beta/non-official: these are not UZBMB items,
-- do not reproduce any official paper, and are not a certification test.
-- Listening is intentionally omitted until an approved audio fixture exists.

insert into public.topics (id, subject_id, name, description, subtopics, icon_name)
values
  (
    'english_beta_reading',
    'english',
    'English beta: Reading practice',
    'Original non-official starter content used to exercise the protected English practice flow.',
    array['Beta reading comprehension'],
    'FileText'
  ),
  (
    'english_beta_writing',
    'english',
    'English beta: Writing practice',
    'Original non-official starter content used to exercise drafting and submission.',
    array['Beta writing tasks'],
    'PenTool'
  )
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  subtopics = excluded.subtopics,
  icon_name = excluded.icon_name;

insert into public.questions (
  id, subject_id, topic_id, subtopic, difficulty,
  question_text, question_uz_text, options, correct_option_id,
  explanation, is_open_question, open_answer_type,
  is_b2b_custom, center_id, visibility, authoring_context
)
values
  (
    'english_beta_reading_01', 'english', 'english_beta_reading', 'Original beta reading', 'easy',
    'According to the text, what is the main purpose of the Repair Café?',
    'Matnga ko‘ra, Repair Caféning asosiy maqsadi nima?',
    '[{"id":"A","text":"To sell newly made furniture"},{"id":"B","text":"To help neighbours repair useful items together"},{"id":"C","text":"To teach only professional mechanics"},{"id":"D","text":"To collect old items for disposal"}]'::jsonb,
    'B',
    'The project helps people repair useful belongings with volunteer support.',
    false, null, false, null, 'center',
    $$
    {
      "module": "reading",
      "questionType": "multiple_choice",
      "title": "Original beta reading: Repair Café",
      "instructions": "Read the original beta text, then choose the best answer. This is practice content only, not an official UZBMB task.",
      "passageText": "On the first Saturday of each month, a small community library opens its meeting room for a Repair Café. Residents bring lamps, backpacks and bicycles that need simple repairs. Volunteers do not promise to fix every item; instead, they show visitors how to diagnose common problems and decide whether an item can be used again. The organisers say the project is less about saving money than about sharing practical skills. At the end of each session, participants write one tip on a noticeboard so the next visitor can learn from it."
    }
    $$::jsonb
  ),
  (
    'english_beta_reading_02', 'english', 'english_beta_reading', 'Original beta reading', 'medium',
    'In the text, the word “diagnose” is closest in meaning to:',
    'Matndagi “diagnose” so‘zi qaysi ma’noga eng yaqin?',
    '[{"id":"A","text":"identify the cause of a problem"},{"id":"B","text":"give an item away"},{"id":"C","text":"make an item more expensive"},{"id":"D","text":"write a public advertisement"}]'::jsonb,
    'A',
    'Here, diagnose means finding what is causing the problem before choosing a repair.',
    false, null, false, null, 'center',
    $$
    {
      "module": "reading",
      "questionType": "multiple_choice",
      "title": "Original beta reading: Repair Café",
      "instructions": "Read the original beta text, then choose the best answer. This is practice content only, not an official UZBMB task.",
      "passageText": "On the first Saturday of each month, a small community library opens its meeting room for a Repair Café. Residents bring lamps, backpacks and bicycles that need simple repairs. Volunteers do not promise to fix every item; instead, they show visitors how to diagnose common problems and decide whether an item can be used again. The organisers say the project is less about saving money than about sharing practical skills. At the end of each session, participants write one tip on a noticeboard so the next visitor can learn from it."
    }
    $$::jsonb
  ),
  (
    'english_beta_reading_03', 'english', 'english_beta_reading', 'Original beta reading', 'medium',
    'What can reasonably be inferred about the noticeboard?',
    'E’lonlar doskasi haqida qanday xulosa qilish mumkin?',
    '[{"id":"A","text":"It records prices for repaired items"},{"id":"B","text":"It helps knowledge continue between sessions"},{"id":"C","text":"It is available only to volunteers"},{"id":"D","text":"It advertises new library books"}]'::jsonb,
    'B',
    'Visitors leave tips so later participants can benefit from earlier learning.',
    false, null, false, null, 'center',
    $$
    {
      "module": "reading",
      "questionType": "multiple_choice",
      "title": "Original beta reading: Repair Café",
      "instructions": "Read the original beta text, then choose the best answer. This is practice content only, not an official UZBMB task.",
      "passageText": "On the first Saturday of each month, a small community library opens its meeting room for a Repair Café. Residents bring lamps, backpacks and bicycles that need simple repairs. Volunteers do not promise to fix every item; instead, they show visitors how to diagnose common problems and decide whether an item can be used again. The organisers say the project is less about saving money than about sharing practical skills. At the end of each session, participants write one tip on a noticeboard so the next visitor can learn from it."
    }
    $$::jsonb
  ),
  (
    'english_beta_writing_01', 'english', 'english_beta_writing', 'Original beta writing', 'easy',
    'Write an email to a friend who is considering joining the Repair Café. Explain one reason the event could be useful and suggest what they could bring or learn there.',
    'Repair Caféga qo‘shilishni o‘ylayotgan do‘stingizga xat yozing. Tadbir nima uchun foydali bo‘lishi mumkinligini va u yerga nima olib kelishi yoki nimalarni o‘rganishi mumkinligini tushuntiring.',
    '[]'::jsonb,
    null,
    '',
    true, 'text', false, null, 'center',
    $$
    {
      "module": "writing",
      "questionType": "essay",
      "title": "Original beta writing: Friendly email",
      "taskType": "Informal email",
      "instructions": "Write an original response for practice. This beta task is not an official UZBMB writing prompt.",
      "minWords": 80,
      "maxWords": 110,
      "rubric": "Address both parts of the prompt; organise the email clearly; use an appropriate friendly tone; use understandable vocabulary and grammar."
    }
    $$::jsonb
  ),
  (
    'english_beta_writing_02', 'english', 'english_beta_writing', 'Original beta writing', 'hard',
    'Some communities ask residents to spend time learning practical skills such as repairing household items. Do the benefits of this expectation outweigh the difficulties? Give reasons and examples for your view.',
    'Ba’zi jamiyatlar aholining uy-ro‘zg‘or buyumlarini ta’mirlash kabi amaliy ko‘nikmalarni o‘rganishiga vaqt ajratishini so‘raydi. Buning foydalari qiyinchiliklaridan ustunmi? Fikringizni sabablar va misollar bilan asoslang.',
    '[]'::jsonb,
    null,
    '',
    true, 'text', false, null, 'center',
    $$
    {
      "module": "writing",
      "questionType": "essay",
      "title": "Original beta writing: Opinion response",
      "taskType": "Opinion essay",
      "instructions": "Write an original response for practice. This beta task is not an official UZBMB writing prompt.",
      "minWords": 180,
      "maxWords": 220,
      "rubric": "State a clear position; develop relevant reasons and examples; organise ideas into connected paragraphs; use a suitable range of vocabulary and grammar."
    }
    $$::jsonb
  )
on conflict (id) do update set
  subject_id = excluded.subject_id,
  topic_id = excluded.topic_id,
  subtopic = excluded.subtopic,
  difficulty = excluded.difficulty,
  question_text = excluded.question_text,
  question_uz_text = excluded.question_uz_text,
  options = excluded.options,
  correct_option_id = excluded.correct_option_id,
  explanation = excluded.explanation,
  is_open_question = excluded.is_open_question,
  open_answer_type = excluded.open_answer_type,
  visibility = excluded.visibility,
  authoring_context = excluded.authoring_context,
  updated_at = now();
