-- Bind each Telegram login code to the browser that asked for it.
--
-- The site gives the browser a random nonce (httpOnly cookie) and puts
-- base64url(sha256(nonce)) in the t.me deep link (?start=<hash>). The bot
-- stores that hash on the code it issues; redemption must present the cookie
-- whose hash matches. A guessed code is useless without the matching cookie.
--
-- APPLY THIS BEFORE DEPLOYING the matching server code. Until it is applied
-- the server logs a warning and falls back to unbound codes (old behaviour).
alter table public.telegram_login_codes add column if not exists nonce_hash text;

comment on column public.telegram_login_codes.nonce_hash is
  'sha256(browser nonce), base64url. Redemption requires the cookie nonce that hashes to this value.';

create index if not exists idx_telegram_login_codes_recent_nonce
  on public.telegram_login_codes (telegram_id, created_at desc)
  where nonce_hash is not null;
