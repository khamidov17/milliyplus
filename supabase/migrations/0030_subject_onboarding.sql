-- Whether a student has been asked their priority subjects, tracked
-- server-side instead of only in the browser's localStorage — a localStorage
-- flag never followed the account across devices/browsers, so a student
-- could get asked again on a new device, or (the actual bug fixed
-- elsewhere) never get asked at all if the flag check was broken. A DB row
-- is the durable, per-account source of truth; existing accounts that were
-- never properly asked (no row here) get the popup on their next login.
create table if not exists subject_onboarding_responses (
  user_id uuid primary key references profiles(id) on delete cascade,
  subjects subject_id[] not null,
  completed_at timestamptz not null default now()
);

alter table subject_onboarding_responses enable row level security;

create policy subject_onboarding_responses_own on subject_onboarding_responses
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
