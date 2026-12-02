-- B2C performance pass.
--
-- 1. student_xp_rank_standing: the XP rank and its 7-day change for a handful
--    of students, computed inside Postgres. GET /api/dashboard and
--    GET /api/leaderboard used to page every student profile plus every
--    xp_event of the window into Node on each request just to read one or a
--    few ranks back out, which grows linearly with the whole student body.
--    Same rules as before (see xpRankStanding in routes/student.ts):
--      rank       = competition rank by profiles.xp (1 + students with more XP,
--                   ties share a rank), matching GET /api/leaderboard's myRank
--      rank_then  = the same rank over xp minus the XP earned since p_since,
--                   among students who already existed at p_since
--      rank_change = rank_then - rank (positive = moved up), null for a
--                   student who registered inside the window
--    p_center_id null = every student (the global board), else one center.
--
-- 2. Covering indexes for the four foreign keys the performance advisor
--    reports as unindexed.
--
-- 3. practice_session_answers(session_id, answered_at): the home dashboard
--    reads a student's recent answers by session and answer time.

create or replace function public.student_xp_rank_standing(
  p_user_ids uuid[],
  p_center_id uuid default null,
  p_since timestamptz default now() - interval '7 days'
)
returns table (user_id uuid, rank bigint, rank_change bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with students as (
    select p.id, p.xp, p.created_at
    from public.profiles p
    where p.role = 'student'
      and (p_center_id is null or p.center_id = p_center_id)
  ),
  gained as (
    select e.user_id, sum(e.amount)::bigint as amount
    from public.xp_events e
    join students s on s.id = e.user_id
    where e.created_at >= p_since
    group by e.user_id
  ),
  now_rank as (
    select s.id, rank() over (order by s.xp desc) as r
    from students s
  ),
  then_rank as (
    select s.id, rank() over (order by s.xp - coalesce(g.amount, 0) desc) as r
    from students s
    left join gained g on g.user_id = s.id
    where s.created_at < p_since
  )
  select n.id, n.r, t.r - n.r
  from now_rank n
  left join then_rank t on t.id = n.id
  where n.id = any(p_user_ids);
$function$;

revoke all on function public.student_xp_rank_standing(uuid[], uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.student_xp_rank_standing(uuid[], uuid, timestamptz) to service_role;

create index if not exists daily_public_questions_created_by_idx
  on public.daily_public_questions (created_by);
create index if not exists daily_public_questions_question_id_idx
  on public.daily_public_questions (question_id);
create index if not exists english_mock_attempt_responses_question_id_idx
  on public.english_mock_attempt_responses (question_id);
create index if not exists english_mock_attempt_responses_user_id_idx
  on public.english_mock_attempt_responses (user_id);

create index if not exists practice_session_answers_session_answered_at_idx
  on public.practice_session_answers (session_id, answered_at);

-- The global leaderboard orders students by XP; the rank count filters on it.
create index if not exists profiles_student_xp_idx
  on public.profiles (xp desc)
  where role = 'student';
