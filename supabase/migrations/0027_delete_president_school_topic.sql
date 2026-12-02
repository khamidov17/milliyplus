-- Removes the "Prezident maktabi, Ixtisoslashtirilgan maktablar va Qorako'l
-- maktabiga tayyorlov testlari" mathematics topic and its 43 questions —
-- explicit request, not needed on this platform. No FK references existed
-- (practice_session_answers/wrong_questions/bookmarks/question_reports all
-- checked at 0 before deleting).
delete from questions where topic_id = 'mathematics_prezident_maktabi_ixtisoslashtirilgan_maktablar_va_qorako_l_';
delete from topics where id = 'mathematics_prezident_maktabi_ixtisoslashtirilgan_maktablar_va_qorako_l_';
