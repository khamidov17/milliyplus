-- These authentication internals are accessed only by the trusted server.
-- RLS already has no client policies; revoke the broad default table grants
-- as a second, explicit boundary.
revoke all privileges on table public.refresh_tokens from public, anon, authenticated;
revoke all privileges on table public.telegram_login_codes from public, anon, authenticated;
grant select, insert, update, delete on table public.refresh_tokens to service_role;
grant select, insert, update, delete on table public.telegram_login_codes to service_role;
