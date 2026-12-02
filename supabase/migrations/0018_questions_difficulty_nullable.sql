-- Allow questions to be imported without difficulty, to be classified later
alter table questions
  alter column difficulty set default 'medium'::difficulty_level,
  alter column difficulty drop not null;
