-- Depends on the server writing achievement progress with the service role
-- (src/server/routes/student.ts syncAchievementProgress upserts through
-- supabaseAdmin). Applied 2026-09-26, after that change was live.
--
-- Students could award themselves achievements: user_achievements_all_own
-- allowed ALL commands to authenticated for their own rows, and the table
-- granted INSERT/UPDATE/DELETE to anon and authenticated, so any student's
-- access token could upsert is_unlocked = true straight through PostgREST.
-- Progress is computed on the server from the student's real rows, so
-- clients only ever need to read it.

drop policy if exists user_achievements_all_own on public.user_achievements;
drop policy if exists user_achievements_select_own on public.user_achievements;
create policy user_achievements_select_own on public.user_achievements
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete on public.user_achievements from anon, authenticated;

-- The catalog is read-only for clients too (RLS already allows only SELECT;
-- the grants now say the same).
revoke insert, update, delete on public.achievement_definitions from anon, authenticated;
