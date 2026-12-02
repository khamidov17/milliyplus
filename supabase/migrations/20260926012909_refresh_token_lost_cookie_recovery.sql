-- Refresh-token rotation that survives a lost Set-Cookie.
--
-- The failure this fixes: POST /api/auth/refresh rotates token P (marks it
-- rotated, mints child S1, sends S1 in Set-Cookie), but a reload or a second
-- tab aborts the response before the browser stores S1. The browser still
-- holds P. Inside the 60 s grace it gets an access token but no new cookie;
-- ~15 min later the access token expires, P is presented again, the grace is
-- over, and reuse detection revokes the whole family: a random logout.
--
-- The server cannot "return the already-issued successor": only its hash is
-- stored. Instead, when P is replayed after the grace window and P's direct
-- successor has never been presented (never rotated, never revoked), the
-- successor is SUPERSEDED (revoked, flagged superseded_at) and a fresh child
-- is minted in its place. Nobody can have used a successor that was never
-- presented, so this hands the session back to the only party that ever
-- proved possession, and theft detection is kept:
--   * successor already used (rotated) -> P replay is reuse: burn the family;
--   * superseded successor presented later -> two parties held tokens from
--     this family: burn the family;
--   * replay older than the recovery window -> burn the family, as before.
-- Everything runs under a row lock on P, so concurrent refreshes of the same
-- token serialize: the first rotates, later ones inside the grace get an
-- access token only (no second child, no cookie race).

alter table public.refresh_tokens
  add column if not exists replaced_by uuid,
  add column if not exists superseded_at timestamptz;

comment on column public.refresh_tokens.replaced_by is
  'Id of the child minted when this token was rotated (latest one if a lost-cookie recovery re-issued it).';
comment on column public.refresh_tokens.superseded_at is
  'Set when this token was replaced before ever being presented (lost Set-Cookie recovery). Presenting it afterwards is treated as reuse.';

create or replace function public.rotate_refresh_token(
  p_token_hash text,
  p_new_token_hash text,
  p_new_expires_at timestamptz,
  p_grace_seconds integer,
  p_recovery_seconds integer
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  t public.refresh_tokens%rowtype;
  s public.refresh_tokens%rowtype;
  v_new_id uuid := gen_random_uuid();
  v_now timestamptz;
begin
  select * into t from public.refresh_tokens where token_hash = p_token_hash for update;
  if not found then
    return jsonb_build_object('outcome', 'unknown');
  end if;
  -- Read the clock only once the lock is held, so a caller that queued
  -- behind a concurrent rotation measures from after it.
  v_now := clock_timestamp();

  if t.revoked_at is not null then
    if t.superseded_at is not null then
      update public.refresh_tokens set revoked_at = v_now
       where family_id = t.family_id and revoked_at is null;
      return jsonb_build_object('outcome', 'reuse_detected', 'user_id', t.user_id);
    end if;
    return jsonb_build_object('outcome', 'expired', 'user_id', t.user_id);
  end if;
  if t.expires_at < v_now then
    return jsonb_build_object('outcome', 'expired', 'user_id', t.user_id);
  end if;

  if t.rotated_at is null then
    insert into public.refresh_tokens (id, user_id, family_id, token_hash, expires_at)
    values (v_new_id, t.user_id, t.family_id, p_new_token_hash, p_new_expires_at);
    update public.refresh_tokens set rotated_at = v_now, replaced_by = v_new_id where id = t.id;
    return jsonb_build_object('outcome', 'rotated', 'user_id', t.user_id);
  end if;

  if v_now - t.rotated_at <= make_interval(secs => p_grace_seconds) then
    return jsonb_build_object('outcome', 'grace', 'user_id', t.user_id);
  end if;

  if v_now - t.rotated_at > make_interval(secs => p_recovery_seconds) then
    update public.refresh_tokens set revoked_at = v_now
     where family_id = t.family_id and revoked_at is null;
    return jsonb_build_object('outcome', 'reuse_detected', 'user_id', t.user_id);
  end if;

  -- A token rotated before replaced_by existed has no known successor, so its
  -- replay cannot be proven harmless: keep the old verdict for it.
  if t.replaced_by is not null then
    select * into s from public.refresh_tokens where id = t.replaced_by for update;
  end if;
  if s.id is null or s.rotated_at is not null or s.revoked_at is not null then
    update public.refresh_tokens set revoked_at = v_now
     where family_id = t.family_id and revoked_at is null;
    return jsonb_build_object('outcome', 'reuse_detected', 'user_id', t.user_id);
  end if;
  update public.refresh_tokens set revoked_at = v_now, superseded_at = v_now where id = s.id;

  insert into public.refresh_tokens (id, user_id, family_id, token_hash, expires_at)
  values (v_new_id, t.user_id, t.family_id, p_new_token_hash, p_new_expires_at);
  -- rotated_at moves forward so a concurrent replay of the same token that
  -- queued behind this lock lands in the grace branch instead of superseding
  -- the child just minted here.
  update public.refresh_tokens set rotated_at = v_now, replaced_by = v_new_id where id = t.id;
  return jsonb_build_object('outcome', 'recovered', 'user_id', t.user_id);
end;
$$;

revoke all on function public.rotate_refresh_token(text, text, timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function public.rotate_refresh_token(text, text, timestamptz, integer, integer) to service_role;
