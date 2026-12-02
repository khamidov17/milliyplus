-- Per-day progress on Asia/Tashkent calendar days (UTC+5, no DST).
--
-- Streak, today's questions solved and the daily goal were kept on UTC days,
-- so for students in Uzbekistan the day rolled over at 05:00 local time: a
-- session at 02:00 counted toward "yesterday". Every writer of
-- profiles.last_active_date / streak_days / today_questions_solved moves to
-- (now() at time zone 'Asia/Tashkent')::date here; the API side is
-- src/server/lib/progress.ts (progressDay).
--
-- Writers: finish_practice_session and complete_mock_result (the only two;
-- save_practice_answer and the table triggers do no day arithmetic) and the
-- column default used at signup.
--
-- Safe on live data:
--   * Existing last_active_date values are UTC days. Between 00:00 and 19:00
--     UTC the UTC and Tashkent dates are the same day, and this migration is
--     applied inside that window, so "today" does not jump for anyone.
--   * The only stored values that are wrong on the new calendar are rows
--     whose last activity fell between 19:00 and 24:00 UTC: already the next
--     day in Tashkent. Left alone, the next activity would see a two-day gap
--     and reset the streak. Those rows move forward one day to the Tashkent
--     day of that activity; streak_days is never recomputed or lowered.
--   * today_questions_solved is recounted for rows whose last active day is
--     Tashkent today, so the daily-goal ring starts the switch day correct.

do $$
declare
  fn regprocedure;
  def text;
  patched text;
begin
  foreach fn in array array[
    'public.finish_practice_session(uuid,uuid)'::regprocedure,
    'public.complete_mock_result(uuid,jsonb)'::regprocedure
  ] loop
    def := pg_get_functiondef(fn);
    patched := replace(def, '(now() at time zone ''utc'')::date', '(now() at time zone ''Asia/Tashkent'')::date');
    if patched = def then
      raise exception 'tashkent_days: % has no UTC day expression to replace', fn;
    end if;
    execute patched;
  end loop;
end $$;

alter table public.profiles
  alter column last_active_date set default ((now() at time zone 'Asia/Tashkent')::date);

with activity as (
  select user_id, max(completed_at) as last_at
  from (
    select user_id, completed_at from public.practice_results
    where completed_at is not null
      and correct_answers + wrong_answers + coalesce(ungraded_count, 0) > 0
    union all
    select user_id, completed_at from public.mock_exam_results
    where completed_at is not null
  ) a
  group by user_id
)
update public.profiles p
set last_active_date = (a.last_at at time zone 'Asia/Tashkent')::date
from activity a
where a.user_id = p.id
  and (a.last_at at time zone 'Asia/Tashkent')::date = p.last_active_date + 1;

update public.profiles p
set today_questions_solved = coalesce((
  select sum(r.correct_answers + r.wrong_answers + coalesce(r.ungraded_count, 0))::integer
  from public.practice_results r
  where r.user_id = p.id
    and (r.completed_at at time zone 'Asia/Tashkent')::date = p.last_active_date
), 0)
where p.last_active_date = (now() at time zone 'Asia/Tashkent')::date;
