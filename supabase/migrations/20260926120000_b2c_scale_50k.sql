-- B2C scale pass for ~50k registered students (exam-season peak of a few
-- thousand concurrently online). Builds on
-- 20260926090000_b2c_perf_indexes_and_xp_rank_standing.sql.
--
-- Everything here is additive or a drop-in replacement with the same
-- signature and result shape:
--
--  1. Indexes for the few remaining whole-table reads on hot paths.
--  2. student_topic_mastery / student_answer_difficulty_stats: per-student
--     aggregates computed in Postgres instead of paging every answer the
--     student ever gave into Node (1000 rows per round trip). SECURITY INVOKER
--     and called with the student's own JWT, so RLS decides visibility exactly
--     as it did for the PostgREST embeds they replace.
--  3. topic_engagement_stats() now reads a rollup refreshed by pg_cron. The old
--     body joined every practice answer on the platform to questions, and every
--     warm API instance ran it once a minute.
--  4. student_xp_rank_standing(): "rank 7 days ago" comes from a baseline
--     table refreshed by pg_cron; the current rank is an index count. The old
--     body ranked every student twice (plus a week of xp_events) per call, and
--     GET /api/dashboard calls it on every load. Falls back to the exact
--     computation whenever the baseline is missing or stale.
--  5. xp_period_leaderboard(): daily/weekly/monthly boards aggregated in SQL.
--     GET /api/leaderboard used to page every xp_event of the window into Node.
--  6. practice_random_questions(): a random practice set picked in SQL instead
--     of downloading a whole topic (up to ~3k full rows) to shuffle in Node.
--  7. pg_cron housekeeping for expired refresh tokens, login codes and
--     rate-limit keys.

create extension if not exists pg_cron;

-- ---------------------------------------------------------------------------
-- 1. Indexes
-- ---------------------------------------------------------------------------

-- question_counts_by_topic(): index-only instead of a 22 MB sequential scan.
create index if not exists questions_standard_topic_idx
  on public.questions (topic_id)
  where is_b2b_custom = false;

-- questions_light_by_subject() (Course Challenge selection): index-only.
create index if not exists questions_standard_subject_topic_idx
  on public.questions (subject_id) include (topic_id, id)
  where is_b2b_custom = false;

-- public_live_aggregate(): "answers today" and "active in the last 5 minutes".
create index if not exists practice_session_answers_answered_at_idx
  on public.practice_session_answers (answered_at);
create index if not exists question_view_events_viewed_at_idx
  on public.question_view_events (viewed_at);

-- refresh_tokens gains a row on every access-token refresh (15 min TTL), so it
-- is one of the fastest-growing tables. token_hash already has a unique index
-- (refresh_tokens_token_hash_key); the second plain index on it only costs
-- writes. expires_at supports the pruning job below.
drop index if exists public.idx_refresh_tokens_token_hash;
create index if not exists refresh_tokens_expires_at_idx
  on public.refresh_tokens (expires_at);

-- ---------------------------------------------------------------------------
-- 2. Per-student aggregates (RLS-scoped)
-- ---------------------------------------------------------------------------

create or replace function public.student_topic_mastery(
  p_user_id uuid,
  p_subject_id public.subject_id default null
)
returns table (topic_id text, attempted bigint, correct bigint, time_spent_seconds bigint)
language sql
stable
security invoker
set search_path to 'public', 'pg_temp'
as $function$
  select
    q.topic_id,
    count(*)::bigint,
    (count(*) filter (where a.is_correct))::bigint,
    coalesce(sum(a.time_spent_seconds), 0)::bigint
  from public.practice_session_answers a
  join public.practice_sessions s on s.id = a.session_id
  join public.questions q on q.id = a.question_id
  where s.user_id = p_user_id
    and (p_subject_id is null or q.subject_id = p_subject_id)
  group by q.topic_id;
$function$;

revoke all on function public.student_topic_mastery(uuid, public.subject_id) from public, anon;
grant execute on function public.student_topic_mastery(uuid, public.subject_id) to authenticated, service_role;

create or replace function public.student_answer_difficulty_stats(p_user_id uuid)
returns table (difficulty text, total bigint, correct bigint)
language sql
stable
security invoker
set search_path to 'public', 'pg_temp'
as $function$
  select
    q.difficulty::text,
    count(*)::bigint,
    (count(*) filter (where a.is_correct))::bigint
  from public.practice_session_answers a
  join public.practice_sessions s on s.id = a.session_id
  join public.questions q on q.id = a.question_id
  where s.user_id = p_user_id
  group by q.difficulty;
$function$;

revoke all on function public.student_answer_difficulty_stats(uuid) from public, anon;
grant execute on function public.student_answer_difficulty_stats(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Platform-wide topic engagement rollup
-- ---------------------------------------------------------------------------

create table if not exists public.topic_engagement_rollup (
  topic_id text primary key,
  attempts bigint not null,
  correct bigint not null,
  refreshed_at timestamptz not null default now()
);
alter table public.topic_engagement_rollup enable row level security;
revoke all on table public.topic_engagement_rollup from anon, authenticated;

create or replace function public.refresh_topic_engagement_rollup()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  perform set_config('work_mem', '32MB', true);
  with agg as (
    select q.topic_id, count(*)::bigint as attempts, (count(*) filter (where a.is_correct))::bigint as correct
    from public.practice_session_answers a
    join public.questions q on q.id = a.question_id
    group by q.topic_id
  ), gone as (
    delete from public.topic_engagement_rollup r
    where not exists (select 1 from agg where agg.topic_id = r.topic_id)
  )
  insert into public.topic_engagement_rollup (topic_id, attempts, correct, refreshed_at)
  select topic_id, attempts, correct, now() from agg
  on conflict (topic_id) do update
    set attempts = excluded.attempts, correct = excluded.correct, refreshed_at = excluded.refreshed_at;
end;
$function$;

revoke all on function public.refresh_topic_engagement_rollup() from public, anon, authenticated;
grant execute on function public.refresh_topic_engagement_rollup() to service_role;

select public.refresh_topic_engagement_rollup();

-- Same signature and row shape as before; the numbers are now at most one
-- refresh interval old (the API already memoised them per instance). The API
-- calls it with the service role; the rollup itself has no client policies.
create or replace function public.topic_engagement_stats()
returns table (topic_id text, attempts bigint, avg_accuracy numeric)
language sql
stable
security invoker
set search_path to 'public', 'pg_temp'
as $function$
  select r.topic_id, r.attempts, round(100.0 * r.correct / r.attempts, 1)
  from public.topic_engagement_rollup r
  where r.attempts > 0;
$function$;


-- ---------------------------------------------------------------------------
-- 4. XP rank standing: baseline "rank a week ago", refreshed by pg_cron
-- ---------------------------------------------------------------------------

create table if not exists public.xp_rank_baseline (
  user_id uuid primary key,
  center_id uuid,
  rank_then_global bigint not null,
  rank_then_center bigint
);
alter table public.xp_rank_baseline enable row level security;
revoke all on table public.xp_rank_baseline from anon, authenticated;

create table if not exists public.xp_rank_baseline_meta (
  singleton boolean primary key default true check (singleton),
  since timestamptz not null,
  computed_at timestamptz not null
);
alter table public.xp_rank_baseline_meta enable row level security;
revoke all on table public.xp_rank_baseline_meta from anon, authenticated;

create or replace function public.refresh_xp_rank_baseline()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_since timestamptz := now() - interval '7 days';
begin
  perform set_config('work_mem', '32MB', true);
  delete from public.xp_rank_baseline;
  insert into public.xp_rank_baseline (user_id, center_id, rank_then_global, rank_then_center)
  with gained as (
    select e.user_id, sum(e.amount)::bigint as amount
    from public.xp_events e
    where e.created_at >= v_since
    group by e.user_id
  ), students as (
    select p.id, p.center_id, p.xp - coalesce(g.amount, 0) as xp_then
    from public.profiles p
    left join gained g on g.user_id = p.id
    where p.role = 'student' and p.created_at < v_since
  )
  select
    s.id,
    s.center_id,
    rank() over (order by s.xp_then desc),
    case when s.center_id is not null then rank() over (partition by s.center_id order by s.xp_then desc) end
  from students s;
  insert into public.xp_rank_baseline_meta (singleton, since, computed_at)
  values (true, v_since, now())
  on conflict (singleton) do update set since = excluded.since, computed_at = excluded.computed_at;
end;
$function$;

revoke all on function public.refresh_xp_rank_baseline() from public, anon, authenticated;
grant execute on function public.refresh_xp_rank_baseline() to service_role;

select public.refresh_xp_rank_baseline();

-- Same signature and rules as 20260926090000. rank is always exact (1 + the
-- number of in-scope students with more XP). rank_change uses the baseline
-- when it is fresh (<= 30 min old) and was taken for (about) the requested
-- window; otherwise the original full computation runs.
create or replace function public.student_xp_rank_standing(
  p_user_ids uuid[],
  p_center_id uuid default null,
  p_since timestamptz default now() - interval '7 days'
)
returns table (user_id uuid, rank bigint, rank_change bigint)
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
#variable_conflict use_column
declare
  v_meta public.xp_rank_baseline_meta%rowtype;
begin
  select * into v_meta from public.xp_rank_baseline_meta where singleton;
  if found
     and v_meta.computed_at > now() - interval '30 minutes'
     and abs(extract(epoch from (v_meta.since - p_since))) <= 1800 then
    return query
      select
        me.id,
        r.n,
        (case
          when p_center_id is null then b.rank_then_global
          when b.center_id = p_center_id then b.rank_then_center
        end) - r.n
      from public.profiles me
      cross join lateral (
        select 1 + count(*) as n
        from public.profiles o
        where o.role = 'student'
          and (p_center_id is null or o.center_id = p_center_id)
          and o.xp > me.xp
      ) r
      left join public.xp_rank_baseline b on b.user_id = me.id
      where me.id = any(p_user_ids)
        and me.role = 'student'
        and (p_center_id is null or me.center_id = p_center_id);
    return;
  end if;

  perform set_config('work_mem', '32MB', true);
  return query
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
end;
$function$;

revoke all on function public.student_xp_rank_standing(uuid[], uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.student_xp_rank_standing(uuid[], uuid, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Time-windowed leaderboard
-- ---------------------------------------------------------------------------

-- Mirrors GET /api/leaderboard's daily/weekly/monthly branch: students ranked
-- by XP earned since p_since (ties keep the order of their first event by id,
-- which is what the stable JS sort over an id-ordered read produced), the
-- search filter applied after ranking so ranks stay board ranks, then
-- offset/limit. The caller's own row comes back with in_page = false.
-- p_search is literal apart from PostgREST's `*` wildcard, which the old
-- ilike filter also honoured.
create or replace function public.xp_period_leaderboard(
  p_since timestamptz,
  p_center_id uuid,
  p_search text,
  p_limit integer,
  p_offset integer,
  p_user_id uuid
)
returns table (
  user_id uuid,
  period_xp bigint,
  rank bigint,
  in_page boolean,
  name text,
  avatar text,
  avatar_emoji text,
  streak_days integer,
  target_subject text
)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with ev as (
    select e.user_id, sum(e.amount)::bigint as pxp, min(e.id::text collate "C") as first_id
    from public.xp_events e
    join public.profiles p on p.id = e.user_id
    where e.created_at >= p_since
      and p.role = 'student'
      and (p_center_id is null or p.center_id = p_center_id)
    group by e.user_id
  ),
  ranked as (
    select ev.user_id, ev.pxp, row_number() over (order by ev.pxp desc, ev.first_id) as rk
    from ev
  ),
  page as (
    select r.user_id, r.pxp, r.rk
    from ranked r
    where coalesce(p_search, '') = ''
       or exists (
         select 1 from public.profiles m
         where m.id = r.user_id and m.name ilike '%' || replace(p_search, '*', '%') || '%'
       )
    order by r.rk
    offset greatest(coalesce(p_offset, 0), 0)
    limit greatest(coalesce(p_limit, 0), 0)
  ),
  picked as (
    select page.user_id, page.pxp, page.rk, true as in_page from page
    union all
    select ranked.user_id, ranked.pxp, ranked.rk, false from ranked where ranked.user_id = p_user_id
  )
  select x.user_id, x.pxp, x.rk, x.in_page, pr.name, pr.avatar, pr.avatar_emoji, pr.streak_days, pr.target_subject::text
  from picked x
  join public.profiles pr on pr.id = x.user_id
  order by x.in_page desc, x.rk;
$function$;

revoke all on function public.xp_period_leaderboard(timestamptz, uuid, text, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.xp_period_leaderboard(timestamptz, uuid, text, integer, integer, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Random practice set
-- ---------------------------------------------------------------------------

-- The same filters POST /api/practice-sessions applies to a shuffled topic or
-- subject set (visibility for a center caller without a staff role:
-- standard bank plus the center's `visibility = 'center'` questions), with the
-- random subset taken in SQL.
create or replace function public.practice_random_questions(
  p_subject_id public.subject_id,
  p_topic_id text,
  p_difficulty text,
  p_center_id uuid,
  p_exclude_topic_ids text[],
  p_limit integer
)
returns setof public.questions
language sql
volatile
set search_path to 'public', 'pg_temp'
as $function$
  select q.*
  from public.questions q
  where q.subject_id = p_subject_id
    and (p_topic_id is null or q.topic_id = p_topic_id)
    and (p_exclude_topic_ids is null or not (q.topic_id = any(p_exclude_topic_ids)))
    and (p_difficulty is null or q.difficulty::text = p_difficulty)
    and (
      case when p_center_id is null
        then q.is_b2b_custom = false
        else q.is_b2b_custom = false or (q.center_id = p_center_id and q.visibility = 'center')
      end
    )
  order by random()
  limit greatest(0, least(coalesce(p_limit, 0), 300));
$function$;

revoke all on function public.practice_random_questions(public.subject_id, text, text, uuid, text[], integer) from public, anon, authenticated;
grant execute on function public.practice_random_questions(public.subject_id, text, text, uuid, text[], integer) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Housekeeping
-- ---------------------------------------------------------------------------

-- Only rows that can no longer authenticate anything: refresh tokens a day past
-- expiry (rotated-but-unexpired tokens are kept, reuse detection needs them),
-- login codes a day past their 2-minute TTL, rate-limit keys an hour past
-- their window. Batched so one run never holds long locks.
create or replace function public.prune_expired_auth_rows()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  delete from public.refresh_tokens
  where id in (select id from public.refresh_tokens where expires_at < now() - interval '1 day' limit 50000);
  delete from public.telegram_login_codes
  where id in (select id from public.telegram_login_codes where expires_at < now() - interval '1 day' limit 50000);
  delete from public.api_rate_limits
  where key_hash in (select key_hash from public.api_rate_limits where expires_at < now() - interval '1 hour' limit 50000);
end;
$function$;

revoke all on function public.prune_expired_auth_rows() from public, anon, authenticated;
grant execute on function public.prune_expired_auth_rows() to service_role;

select cron.schedule('refresh-xp-rank-baseline', '*/10 * * * *', $$select public.refresh_xp_rank_baseline()$$);
select cron.schedule('refresh-topic-engagement-rollup', '*/10 * * * *', $$select public.refresh_topic_engagement_rollup()$$);
select cron.schedule('prune-expired-auth-rows', '17 * * * *', $$select public.prune_expired_auth_rows()$$);
