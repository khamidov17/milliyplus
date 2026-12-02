-- Public "live" surfaces deliberately expose only aggregated platform
-- activity and a single scheduled question. They are served by the app API
-- using the service role; no browser Data API access is granted to either
-- object, and the question mapper still removes answer keys before delivery.

create table if not exists public.daily_public_questions (
  scheduled_for date primary key,
  question_id text not null references public.questions(id) on delete restrict,
  publish_at timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  check (publish_at >= (scheduled_for::timestamp at time zone 'Asia/Tashkent'))
);

comment on table public.daily_public_questions is
  'One superadmin-scheduled standard-bank question per Uzbekistan calendar day. Never directly exposed to browser roles.';

alter table public.daily_public_questions enable row level security;
revoke all on table public.daily_public_questions from public, anon, authenticated;
grant select, insert, update, delete on table public.daily_public_questions to service_role;

-- Returns a privacy-preserving snapshot with Uzbekistan calendar boundaries.
-- The API suppresses figures below k=5; keeping that rule in SQL means a
-- future direct internal consumer cannot accidentally receive small cohorts.
create or replace function public.public_live_aggregate()
returns table (
  active_learners_5m integer,
  answers_today integer,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with bounds as (
    select
      now() as snapshot_at,
      (date_trunc('day', timezone('Asia/Tashkent', now())) at time zone 'Asia/Tashkent') as day_start
  ), activity as (
    select count(distinct qve.user_id)::integer as active_count
    from public.question_view_events qve, bounds b
    where qve.viewed_at >= b.snapshot_at - interval '5 minutes'
  ), answers as (
    select count(*)::integer as answer_count
    from public.practice_session_answers psa, bounds b
    where psa.answered_at >= b.day_start
  )
  select
    case when activity.active_count >= 5 then activity.active_count else 0 end,
    case when activity.active_count >= 5 then answers.answer_count else 0 end,
    bounds.snapshot_at
  from bounds, activity, answers;
$$;

revoke all on function public.public_live_aggregate() from public, anon, authenticated;
grant execute on function public.public_live_aggregate() to service_role;
