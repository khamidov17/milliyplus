-- enrolled_subjects shipped defaulting to seven subjects (0001_init.sql:106),
-- which inverts the onboarding question: the picker opens fully checked, so
-- "I want two subjects" means unchecking five, and a student who just taps
-- through enrols in everything. Enrolment is a real access boundary
-- (student.ts's subject_not_enrolled checks), so the default has to be the
-- empty set and the choice has to be made explicitly in
-- POST /api/subject-onboarding/complete.
--
-- Only the DEFAULT changes. Existing rows are left exactly as they are:
-- rewriting them would silently revoke subjects students are already
-- practising, and the onboarding gate already re-asks anyone who was never
-- actually asked (migration 0030).
alter table public.profiles
  alter column enrolled_subjects set default array[]::subject_id[];

comment on column public.profiles.enrolled_subjects is
  'Subjects the student explicitly opted into (UserProfile.enrolledSubjects). Empty until subject onboarding completes; it is an access boundary, not a display preference.';
