-- Replace the 8 placeholder achievement rows with a real set derived from
-- ACHIEVEMENTS.md, scoped to what can be computed from data we actually
-- track (see syncAchievementProgress in student.ts for the computation).
-- user_achievements is empty in production so far, so this delete is safe.
delete from user_achievements;
delete from achievement_definitions;

insert into achievement_definitions (id, title, description, icon, category, target_value, subject_id, subject_group, difficulty, threshold_percent, mock_type) values
-- Consistency (streak)
('streak_3', '3 kunlik seriya', '3 kun ketma-ket mashq qiling', 'Flame', 'streak', 3, null, null, null, null, null),
('streak_7', 'Izchil o''quvchi', '7 kun ketma-ket mashq qiling', 'Flame', 'streak', 7, null, null, null, null, null),
('streak_14', '14 kunlik chempion', '14 kun ketma-ket mashq qiling', 'Flame', 'streak', 14, null, null, null, null, null),
('streak_30', 'Oylik usta', '30 kun ketma-ket mashq qiling', 'Flame', 'streak', 30, null, null, null, null, null),
('tier_bronze_streak', 'Doimiylik bronzasi', '14 kunlik ketma-ketlikka erishing', 'Medal', 'streak', 14, null, null, null, null, null),
('tier_silver_streak', 'Doimiylik kumushi', '30 kunlik ketma-ketlikka erishing', 'Medal', 'streak', 30, null, null, null, null, null),
('tier_gold_streak', 'Doimiylik oltini', '60 kunlik ketma-ketlikka erishing', 'Medal', 'streak', 60, null, null, null, null, null),
-- XP
('xp_100', 'Birinchi qadamlar', '100 XP to''plang', 'Sparkles', 'xp', 100, null, null, null, null, null),
('xp_500', 'Kuchayib bormoqda', '500 XP to''plang', 'Sparkles', 'xp', 500, null, null, null, null, null),
('xp_1000', 'XP ustasi', '1000 XP to''plang', 'Sparkles', 'xp', 1000, null, null, null, null, null),
('xp_5000', 'Afsonaviy g''ayrat', '5000 XP to''plang', 'Sparkles', 'xp', 5000, null, null, null, null, null),
-- Accuracy
('accuracy_50', 'Boshlang''ich', 'O''rtacha 50% aniqlikka erishing', 'Star', 'accuracy', 50, null, null, null, null, null),
('accuracy_75', 'Mustahkam yechuvchi', 'O''rtacha 75% aniqlikka erishing', 'Star', 'accuracy', 75, null, null, null, null, null),
('accuracy_90', 'Aniqlik ustasi', 'O''rtacha 90% aniqlikka erishing', 'Star', 'accuracy', 90, null, null, null, null, null),
('tier_bronze_accuracy', 'Aniqlik bronzasi', 'O''rtacha 70%+ aniqlikni saqlang', 'Medal', 'accuracy', 70, null, null, null, null, null),
('tier_silver_accuracy', 'Aniqlik kumushi', 'O''rtacha 80%+ aniqlikni saqlang', 'Medal', 'accuracy', 80, null, null, null, null, null),
('tier_gold_accuracy', 'Aniqlik oltini', 'O''rtacha 90%+ aniqlikni saqlang', 'Medal', 'accuracy', 90, null, null, null, null, null),
-- Correct-answer totals
('correct_100', 'Yuzlik', '100 ta savolni to''g''ri yeching', 'CheckCircle2', 'correct_total', 100, null, null, null, null, null),
('correct_500', 'Yarim ming', '500 ta savolni to''g''ri yeching', 'CheckCircle2', 'correct_total', 500, null, null, null, null, null),
('correct_1000', 'Ming nafar chempion', '1000 ta savolni to''g''ri yeching', 'Trophy', 'correct_total', 1000, null, null, null, null, null),
-- Mock exams
('mock_pass_5', 'Mukammal natija', '5 ta sinov imtihonida 90%+ ball oling', 'Medal', 'mock_threshold', 5, null, null, null, 90, null),
('mock_pass_10', 'Imtihon mutaxassisi', '10 ta sinov imtihonida 85%+ ball oling', 'BookOpen', 'mock_threshold', 10, null, null, null, 85, null),
('mock_perfect', 'Mutlaq natija', 'Istalgan sinov imtihonida 100% ball oling', 'Star', 'mock_threshold', 1, null, null, null, 100, null),
('mock_full_pass', 'To''liq mock ustasi', '3 ta to''liq mock imtihonda 80%+ ball oling', 'Medal', 'mock_threshold', 3, null, null, null, 80, 'full'),
-- Subject mastery
('subject_100_math', 'Matematika boshlang''ichi', 'Matematikadan 100 ta savolni to''g''ri yeching', 'Calculator', 'subject_correct', 100, 'mathematics', null, null, null, null),
('subject_500_math', 'Matematika mutaxassisi', 'Matematikadan 500 ta savolni to''g''ri yeching', 'Calculator', 'subject_correct', 500, 'mathematics', null, null, null, null),
('subject_100_english', 'Ingliz tili o''quvchisi', 'Ingliz tilidan 100 ta savolni to''g''ri yeching', 'BookOpen', 'subject_correct', 100, 'english', null, null, null, null),
('subject_500_english', 'Ingliz tili ustasi', 'Ingliz tilidan 500 ta savolni to''g''ri yeching', 'BookOpen', 'subject_correct', 500, 'english', null, null, null, null),
('subject_100_science', 'Fan tadqiqotchisi', 'Fizika, kimyo yoki biologiyadan 100 ta savolni to''g''ri yeching', 'FlaskConical', 'subject_correct', 100, null, 'science', null, null, null),
('subject_500_science', 'Fan ustasi', 'Fizika, kimyo yoki biologiyadan 500 ta savolni to''g''ri yeching', 'FlaskConical', 'subject_correct', 500, null, 'science', null, null, null),
-- Difficulty progression
('master_easy', 'Oson yo''l', '90%+ aniqlik bilan 50 ta oson savol yeching', 'Star', 'difficulty_mastery', 50, null, null, 'easy', 90, null),
('master_medium', 'O''rta kuchli', '80%+ aniqlik bilan 50 ta o''rta savol yeching', 'Star', 'difficulty_mastery', 50, null, null, 'medium', 80, null),
('conquer_hard', 'Qiyin yenguvchi', '70%+ aniqlik bilan 20 ta qiyin savol yeching', 'Mountain', 'difficulty_mastery', 20, null, null, 'hard', 70, null),
('difficulty_pyramid', 'Piramidani zabt eting', 'Barcha 3 qiyinlik darajasida kamida 50 tadan to''g''ri javob bering', 'TrendingUp', 'difficulty_pyramid', 50, null, null, null, null, null),
-- Time-based
('time_1h', 'Soatlab ishlovchi', 'Mashqda jami 1 soat sarflang', 'Clock', 'time_spent', 3600, null, null, null, null, null),
('time_10h', 'Fidoyi', 'Mashqda jami 10 soat sarflang', 'Clock', 'time_spent', 36000, null, null, null, null, null),
('time_50h', 'Maraton o''quvchisi', 'Mashqda jami 50 soat sarflang', 'Clock', 'time_spent', 180000, null, null, null, null, null),
-- Special / milestone
('first_session', 'Xush kelibsiz!', 'Birinchi mashq to''plamini yakunlang', 'Target', 'sessions_completed', 1, null, null, null, null, null),
('all_subjects', 'Hamma sohalar bo''yicha', 'Barcha 11 fandan mashq qiling', 'Globe', 'subjects_practiced', 11, null, null, null, null, null),
('bookmark_100', 'Tartibli ong', '100 ta savolni saqlang', 'Bookmark', 'bookmarks', 100, null, null, null, null, null),
-- Milestone anniversaries
('day_7', 'Bir hafta o''tdi', 'Ro''yxatdan o''tganingizga 7 kun bo''ldi', 'Calendar', 'days_registered', 7, null, null, null, null, null),
('day_30', 'Bir oylik qahramon', 'Ro''yxatdan o''tganingizga 30 kun bo''ldi', 'Calendar', 'days_registered', 30, null, null, null, null, null),
('day_100', 'Yuz kunlik nuqta', 'Ro''yxatdan o''tganingizga 100 kun bo''ldi', 'Calendar', 'days_registered', 100, null, null, null, null, null),
('day_365', 'Yillik yubiley', 'Ro''yxatdan o''tganingizga 1 yil bo''ldi', 'Calendar', 'days_registered', 365, null, null, null, null, null),
-- Volume
('volume_accuracy', 'Ombor ustasi', 'Bir kunda 100 ta savol yeching', 'Zap', 'today_volume', 100, null, null, null, null, null);
