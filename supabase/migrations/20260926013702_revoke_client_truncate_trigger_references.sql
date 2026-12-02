-- anon and authenticated held TRUNCATE, TRIGGER and REFERENCES on most public
-- tables (Supabase's default privileges grant everything). TRUNCATE is the
-- dangerous one: it is not subject to row-level security, so any role
-- holding it can empty a table whatever the policies say. TRIGGER lets a role
-- create triggers on the table and REFERENCES lets it build foreign keys
-- against it; neither is a client need. The app never uses any of the three
-- as a client role: the browser only talks to /api, and the server uses
-- per-user PostgREST clients (select/insert/update/delete under RLS) or the
-- service role.

revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- Every public object is owned by postgres, so these are the default
-- privileges new tables get. supabase_admin's own defaults cannot be changed
-- from a migration (postgres is not a member of it), and it owns nothing in
-- public.
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;
