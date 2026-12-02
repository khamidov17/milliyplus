-- Students can flag a bad/broken question with a comment; superadmin sees it
-- immediately (website notification + Telegram DM, wired server-side).
alter type notification_type add value if not exists 'report';

create table if not exists question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id text not null references questions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  comment text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists question_reports_question_id_idx on question_reports(question_id);
create index if not exists question_reports_created_at_idx on question_reports(created_at desc);

alter table question_reports enable row level security;

-- A student can file a report and see their own past reports, same
-- ownership shape as wrong_questions_all_own.
create policy question_reports_own on question_reports
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Superadmin reviews every report regardless of who filed it.
create policy question_reports_select_superadmin on question_reports
  for select
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'superadmin'));

create policy question_reports_update_superadmin on question_reports
  for update
  using (exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'superadmin'));
