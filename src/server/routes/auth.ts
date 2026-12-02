import { Router, type Request, type Response } from 'express';
import { supabaseAdmin } from '../lib/supabase';
import { mapProfileToTelegramAuthUser, mapProfileToUserProfile, type ProfileRow } from '../lib/mappers';
import { LoginCodeError, redeemLoginCode, CODE_TTL_SECONDS, generateLoginNonce, nonceToStartToken } from '../auth/loginCodes';
import {
  generateRefreshToken,
  hashRefresh,
  mintAccessToken,
  ACCESS_TOKEN_TTL,
  REFRESH_REPLAY_RECOVERY,
  REFRESH_ROTATION_GRACE,
  type UserRole,
} from '../auth/tokens';
import { enforce, RateLimitedError } from '../auth/rateLimit';
import { requireAuth } from '../auth/session';
import { fetchAndStoreTelegramAvatar } from '../lib/telegramAvatar';
import { findProfileByPhone, normalizePhone } from '../lib/phone';
import { fetchAllRows } from '../lib/fetchAll';

export const authRouter = Router();

// v2 deliberately invalidates the old persistent browser cookie. This is a
// security rollout: after the release every existing browser must prove its
// Telegram identity again instead of silently inheriting an older session.
const REFRESH_COOKIE = 'ms_refresh_v2';
// SECURITY: `secure` defaults to on and is never derived from NODE_ENV —
// `npm start` runs a bare node process where NODE_ENV is commonly unset, and
// a 30-day refresh cookie that silently drops its Secure flag because of an
// environment variable is a plaintext-interception bug waiting to happen.
// ALLOW_INSECURE_COOKIES=1 is the explicit, documented opt-out for local
// HTTP development only.
const cookieOptions = {
  httpOnly: true,
  secure: process.env.ALLOW_INSECURE_COOKIES !== '1',
  sameSite: 'lax' as const,
  path: '/api/auth',
};

// Browser binding for login codes: an httpOnly cookie holding a random nonce.
// Only a hash of it (the "start token") ever leaves the browser, inside the
// t.me deep link; see auth/loginCodes.ts.
const LOGIN_NONCE_COOKIE = 'ms_login_nonce';
const LOGIN_NONCE_TTL_MS = 10 * 60 * 1000;
const loginNonceCookieOptions = { ...cookieOptions, maxAge: LOGIN_NONCE_TTL_MS };

function clientIp(req: Request): string {
  return req.ip ?? 'unknown';
}

// Phone comparison/canonicalization lives in ../lib/phone.ts, shared with
// b2b.ts's invite/add-student lookups — see that file for why matching is on
// the full canonical number and never a 9-digit suffix.

/**
 * Placeholder profiles created by a teacher inviting a student who hasn't
 * logged in yet (see b2b.ts's negative-sentinel telegram_id) are reconciled
 * here: if this Telegram identity shared a phone number that matches one,
 * that row becomes the real profile instead of creating a duplicate.
 *
 * profiles.telegram_id < 0 is the sentinel for "invited, never logged in".
 * Only those rows are eligible; a real account's phone is never claimed by a
 * different Telegram identity's login attempt.
 */
async function findInvitedProfileByPhone(phoneNumber: string | null): Promise<ProfileRow | null> {
  return findProfileByPhone<ProfileRow>(supabaseAdmin, phoneNumber, '*', (q) =>
    q.lt('telegram_id', 0).not('phone_number', 'is', null)
  );
}

async function findOrCreateProfileByTelegramId(params: {
  telegramId: number;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  phoneNumber: string | null;
}): Promise<{ row: ProfileRow; created: boolean }> {
  const { data: existing, error: findError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('telegram_id', params.telegramId)
    .maybeSingle();
  if (findError) throw findError;

  if (existing) {
    // Telegram username can change; keep it fresh so teacher rosters and
    // /api/auth/me stay accurate without the user editing their profile.
    if (params.telegramUsername && params.telegramUsername !== existing.telegram_username) {
      await supabaseAdmin
        .from('profiles')
        .update({ telegram_username: params.telegramUsername })
        .eq('id', existing.id);
      existing.telegram_username = params.telegramUsername;
    }

    // Persist a shared phone number onto the profile. Contact-share writes
    // the number to telegram_login_codes (a short-lived, single-use table),
    // and this branch — an already-existing profile matched by telegram_id —
    // used to only refresh username/avatar, so the number never reached
    // profiles.phone_number at all. That left every returning user
    // permanently phone-less: invisible to B2B invite search, and stuck in
    // an endless "share your phone" loop against the bot's gate even
    // immediately after sharing it. Only fills a missing value; never
    // overwrites an existing one from a stale code.
    const canonicalShared = normalizePhone(params.phoneNumber);
    if (!existing.phone_number && canonicalShared) {
      await supabaseAdmin
        .from('profiles')
        .update({ phone_number: canonicalShared })
        .eq('id', existing.id);
      existing.phone_number = canonicalShared;
    }

    // Best-effort backfill: accounts created before avatar-fetching existed
    // (or whose first fetch failed) still have avatar null. Retry on login
    // rather than blocking account creation on it forever.
    if (!existing.avatar) {
      const avatarUrl = await fetchAndStoreTelegramAvatar(params.telegramId);
      if (avatarUrl) {
        await supabaseAdmin.from('profiles').update({ avatar: avatarUrl }).eq('id', existing.id);
        existing.avatar = avatarUrl;
      }
    }

    return { row: existing as unknown as ProfileRow, created: false };
  }

  const invited = await findInvitedProfileByPhone(params.phoneNumber);
  if (invited) {
    const { data: reconciled, error: reconcileError } = await supabaseAdmin
      .from('profiles')
      .update({
        telegram_id: params.telegramId,
        telegram_username: params.telegramUsername ?? invited.telegram_username,
      })
      .eq('id', invited.id)
      .select('*')
      .single();
    if (reconcileError) throw reconcileError;
    // Not `created` — this is the teacher's pre-existing invited row, just
    // linked to a real Telegram identity for the first time.
    return { row: reconciled as unknown as ProfileRow, created: false };
  }

  const avatarUrl = await fetchAndStoreTelegramAvatar(params.telegramId);

  const { data: created, error: insertError } = await supabaseAdmin
    .from('profiles')
    .insert({
      telegram_id: params.telegramId,
      telegram_username: params.telegramUsername,
      phone_number: normalizePhone(params.phoneNumber),
      name: params.telegramFirstName || 'Student',
      role: 'student',
      avatar: avatarUrl,
    })
    .select('*')
    .single();
  if (insertError) throw insertError;

  return { row: created as unknown as ProfileRow, created: true };
}

/**
 * Throws 403 if the account or its center is suspended.
 *
 * Every path that mints an access token has to run this, not just login:
 * /refresh re-mints off a cookie with a 30-day TTL, so checking only at
 * login left a suspended account working for the rest of that TTL.
 */
export async function assertAccountActive(userId: string, centerId: string | null): Promise<void> {
  // SECURITY: both lookups must fail closed. Swallowing `error` here left
  // `data` null, `?.` short-circuited, and a database hiccup read as "this
  // account is active" — on /refresh that is the only control standing
  // between a suspended user and another 15 minutes of access token.
  const { data: userProfile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('suspended_at')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!userProfile) {
    throw Object.assign(new Error('account_not_found'), { status: 403 });
  }

  if (userProfile.suspended_at) {
    throw Object.assign(new Error('account_suspended'), { status: 403 });
  }

  if (centerId) {
    const { data: center, error: centerError } = await supabaseAdmin
      .from('centers')
      .select('status')
      .eq('id', centerId)
      .maybeSingle();
    if (centerError) throw centerError;
    // A claim pointing at a center row that no longer exists is not a pass:
    // the center was deleted or is otherwise unreadable, so the role and
    // center_id claims this session carries can no longer be substantiated.
    if (!center) {
      throw Object.assign(new Error('center_unavailable'), { status: 403 });
    }

    if (center.status === 'suspended') {
      throw Object.assign(new Error('center_suspended'), { status: 403 });
    }
  }
}

/**
 * Revokes every live refresh token a user holds, across all families.
 *
 * Called from the suspend and role-change handlers in b2b.ts: the access
 * token carries user_role and center_id as claims, so a demoted or
 * suspended account otherwise keeps rotating a valid session out of its
 * existing cookie. Un-suspending does not restore these — the user logs in
 * again and gets a fresh family.
 */
export async function revokeAllUserSessions(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('refresh_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('revoked_at', null);
  if (error) throw error;
}

/**
 * Revokes every live refresh token held by every member of a center.
 *
 * Suspending a center (PATCH /api/b2b/centers/:id) otherwise left its
 * members' sessions alive, with assertAccountActive on /refresh as the sole
 * control — and that check is per-refresh, so a live access token plus a
 * working cookie kept the whole center running for the rest of the 30-day
 * refresh TTL if that check ever regressed.
 *
 * Member ids are paginated (a large center exceeds PostgREST's 1000-row cap)
 * and revoked in chunks, so this is a handful of statements regardless of
 * center size rather than one round trip per user. Chunked because
 * `.in('user_id', [...])` becomes a URL query string — a few thousand uuids
 * in one request is a 414 waiting to happen.
 */
export async function revokeAllCenterSessions(centerId: string): Promise<void> {
  const members = await fetchAllRows<{ id: string }>((from, to) =>
    supabaseAdmin.from('profiles').select('id').eq('center_id', centerId).range(from, to)
  );
  const CHUNK = 200;
  for (let i = 0; i < members.length; i += CHUNK) {
    const ids = members.slice(i, i + CHUNK).map((m) => m.id);
    const { error } = await supabaseAdmin
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .in('user_id', ids)
      .is('revoked_at', null);
    if (error) throw error;
  }
}

async function issueSession(res: Response, userId: string, userRole: UserRole, centerId: string | null) {
  await assertAccountActive(userId, centerId);

  const refresh = generateRefreshToken();
  const { error } = await supabaseAdmin.from('refresh_tokens').insert({
    user_id: userId,
    family_id: refresh.familyId,
    token_hash: refresh.tokenHash,
    expires_at: refresh.expiresAt.toISOString(),
  });
  if (error) throw error;

  // No maxAge/expires makes this a browser-session cookie. A reload keeps a
  // signed-in student productive, while closing the browser requires a new
  // Telegram code — the right balance for shared school devices.
  res.cookie(REFRESH_COOKIE, refresh.raw, cookieOptions);

  return {
    accessToken: mintAccessToken(userId, userRole, centerId),
    expiresIn: ACCESS_TOKEN_TTL,
  };
}

async function centerNameFor(centerId: string | null): Promise<string | null> {
  if (!centerId) return null;
  const { data } = await supabaseAdmin.from('centers').select('name').eq('id', centerId).maybeSingle();
  return data?.name ?? null;
}

authRouter.get('/config', (_req, res) => {
  const configured = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME);
  res.json({
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
    telegramConfigured: configured,
    codeTtlSeconds: CODE_TTL_SECONDS,
    // Which product surface this deployment serves, so the client can stop
    // building B2B nav/routes it can never reach (app.ts 404s /b2b/* and
    // /superadmin/* in b2c mode). Deliberately just the mode string —
    // nothing else about the deployment is inferable from it.
    productMode: process.env.PRODUCT_MODE === 'b2c' ? 'b2c' : 'b2b',
  });
});

// Step 1 of sign-in: the browser asks for a login session. It gets an httpOnly
// nonce cookie and a start token for the Telegram deep link
// (https://t.me/<bot>?start=<startToken>). The bot binds the code it issues to
// that token, and POST /telegram/code requires the matching cookie.
authRouter.post('/login-session', async (req: Request, res: Response, next) => {
  try {
    try {
      await enforce(`login_session:ip:${clientIp(req)}`, 30, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }
    const nonce = generateLoginNonce();
    res.cookie(LOGIN_NONCE_COOKIE, nonce, loginNonceCookieOptions);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ startToken: nonceToStartToken(nonce) });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/telegram/code', async (req: Request, res: Response, next) => {
  try {
    const code = String(req.body?.code ?? '');
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'invalid_code_format' });
      return;
    }

    const loginNonce = typeof req.cookies?.[LOGIN_NONCE_COOKIE] === 'string' ? (req.cookies[LOGIN_NONCE_COOKIE] as string) : undefined;

    try {
      // Limits are per caller, never one shared budget: a single global
      // bucket would let one attacker lock every student out of sign-in.
      // Sweeping the 10^6 code space is infeasible anyway because a code is
      // only redeemable with the cookie of the browser that requested it.
      await enforce(`telegram_code:ip:${clientIp(req)}`, 12, 300);
      await enforce(`telegram_code:code:${code}`, 5, 300);
      if (loginNonce) await enforce(`telegram_code:nonce:${nonceToStartToken(loginNonce)}`, 10, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    // No login session cookie: this browser never asked for a code.
    if (!loginNonce) {
      res.status(401).json({ error: 'invalid_or_expired_code' });
      return;
    }

    let identity;
    try {
      identity = await redeemLoginCode(code, loginNonce);
    } catch (err) {
      if (err instanceof LoginCodeError) {
        res.status(401).json({ error: err.code });
        return;
      }
      throw err;
    }

    const { row, created } = await findOrCreateProfileByTelegramId({
      telegramId: identity.telegramId,
      telegramUsername: identity.telegramUsername,
      telegramFirstName: identity.telegramFirstName,
      phoneNumber: identity.phoneNumber,
    });

    const session = await issueSession(res, row.id, row.role, row.center_id);
    res.clearCookie(LOGIN_NONCE_COOKIE, cookieOptions);
    const centerName = await centerNameFor(row.center_id);
    let centerStatus: 'active' | 'pending' | 'suspended' | null = null;
    if (row.center_id) {
      const { data: center } = await supabaseAdmin.from('centers').select('status').eq('id', row.center_id).maybeSingle();
      centerStatus = center?.status ?? null;
    }

    res.json({
      ...session,
      created,
      telegramUser: mapProfileToTelegramAuthUser(row, centerName, centerStatus),
      userProfile: mapProfileToUserProfile(row),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req: Request, res: Response, next) => {
  try {
    try {
      // Generous per IP: a school or a carrier NAT puts hundreds of students
      // behind one address, each refreshing every ~15 minutes. The refresh
      // token itself is a 48-char random secret, so this limit guards load,
      // not guessing.
      await enforce(`refresh:ip:${clientIp(req)}`, 600, 300);
    } catch (err) {
      if (err instanceof RateLimitedError) {
        res.status(429).set('Retry-After', String(err.retryAfterSeconds)).json({ error: 'rate_limited' });
        return;
      }
      throw err;
    }

    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) {
      res.status(401).json({ error: 'no_refresh_token' });
      return;
    }

    const tokenHash = hashRefresh(raw);
    const { data: row, error } = await supabaseAdmin
      .from('refresh_tokens')
      .select('user_id, revoked_at, superseded_at, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) throw error;

    if (!row) {
      res.status(401).json({ error: 'unknown_refresh_token' });
      return;
    }

    // A superseded token is not merely dead: it goes on to rotate_refresh_token,
    // which treats presenting it as reuse and burns the family.
    if ((row.revoked_at !== null && row.superseded_at === null) || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'refresh_token_expired' });
      return;
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('role, center_id')
      .eq('id', row.user_id)
      .single();
    if (profileError) throw profileError;

    // Re-checked on every refresh, before any rotation: a suspension that
    // lands mid-session must end it, not wait out the 30-day refresh TTL.
    // The cookie is cleared so the browser stops presenting a credential
    // the server will keep rejecting.
    try {
      await assertAccountActive(row.user_id, profile.center_id);
    } catch (err) {
      // Only a deliberate denial (status 403) clears the cookie and answers
      // with a reason. A query failure now throws instead of reading as
      // "active", and must surface as a 500 — not as a 403 that both burns
      // the user's cookie and echoes a database message back to the client.
      if ((err as { status?: number }).status !== 403) throw err;
      res.clearCookie(REFRESH_COOKIE, cookieOptions);
      res.status(403).json({ error: (err as Error).message });
      return;
    }

    // Rotation, grace, lost-cookie recovery and reuse detection are one
    // transaction under a row lock on the presented token (see
    // 20260926012909_refresh_token_lost_cookie_recovery.sql for the full
    // reasoning). Doing it in SQL rather than as separate PostgREST calls is
    // what makes it safe against a reload or a second tab racing the same
    // token: every concurrent caller sees the state the previous one left.
    //   rotated    first use: child minted, new cookie set.
    //   grace      rotated <60s ago (concurrent/duplicate call): access token
    //              only, no second child and no competing Set-Cookie.
    //   recovered  rotated earlier, but its child was never presented: the
    //              browser never stored it (reload mid-response). The unused
    //              child is superseded and a fresh one issued, instead of
    //              logging the student out.
    //   reuse_detected  the child was already used, a superseded token came
    //              back, or the replay is older than the recovery window:
    //              the family is burned, exactly as before.
    const fresh = generateRefreshToken();
    const { data: rotation, error: rotationError } = await supabaseAdmin.rpc('rotate_refresh_token', {
      p_token_hash: tokenHash,
      p_new_token_hash: fresh.tokenHash,
      p_new_expires_at: fresh.expiresAt.toISOString(),
      p_grace_seconds: REFRESH_ROTATION_GRACE,
      p_recovery_seconds: REFRESH_REPLAY_RECOVERY,
    });
    if (rotationError) throw rotationError;
    const outcome = (rotation as { outcome?: string } | null)?.outcome;

    if (outcome === 'reuse_detected') {
      res.clearCookie(REFRESH_COOKIE, cookieOptions);
      res.status(401).json({ error: 'refresh_token_reuse_detected' });
      return;
    }
    if (outcome === 'unknown') {
      res.status(401).json({ error: 'unknown_refresh_token' });
      return;
    }
    if (outcome === 'expired') {
      res.status(401).json({ error: 'refresh_token_expired' });
      return;
    }
    if (outcome === 'rotated' || outcome === 'recovered') {
      res.cookie(REFRESH_COOKIE, fresh.raw, cookieOptions);
    } else if (outcome !== 'grace') {
      throw new Error(`unexpected_refresh_outcome:${String(outcome)}`);
    }

    res.json({
      accessToken: mintAccessToken(row.user_id, profile.role, profile.center_id),
      expiresIn: ACCESS_TOKEN_TTL,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (raw) {
      const tokenHash = hashRefresh(raw);
      const { data: row } = await supabaseAdmin
        .from('refresh_tokens')
        .select('family_id')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (row) {
        await supabaseAdmin
          .from('refresh_tokens')
          .update({ revoked_at: new Date().toISOString() })
          .eq('family_id', row.family_id);
      }
    }
    res.clearCookie(REFRESH_COOKIE, cookieOptions);
    // Remove the pre-rollout persistent cookie too. It is no longer accepted,
    // but clearing it avoids leaving a stale credential in a shared browser.
    res.clearCookie('ms_refresh', cookieOptions);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const { data: row, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('id', req.user!.id)
      .maybeSingle();
    if (error) throw error;
    if (!row) {
      res.status(401).json({ error: 'unknown_user' });
      return;
    }
    const centerName = await centerNameFor(row.center_id);
    let centerStatus: 'active' | 'pending' | 'suspended' | null = null;
    if (row.center_id) {
      const { data: center } = await supabaseAdmin.from('centers').select('status').eq('id', row.center_id).maybeSingle();
      centerStatus = center?.status ?? null;
    }
    res.json({
      telegramUser: mapProfileToTelegramAuthUser(row as unknown as ProfileRow, centerName, centerStatus),
      userProfile: mapProfileToUserProfile(row as unknown as ProfileRow),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/role was a dev/demo helper that let any logged-in user
// self-escalate their own role (confirmed exploitable in a 2026-08-04
// security review: mint role -> refresh -> the new token carries the
// escalated role, unlocking every superadmin/center_admin route). It was
// gated behind DEV_ROLE_SWITCH_ENABLED, but that flag was live in
// production and flipped a real account's role from superadmin to student
// via the sidebar's "Switch Dashboard" control — removed entirely. The
// legitimate use case (a superadmin looking at what another role's
// dashboard looks like) is covered by the safe, non-persisting preview mode
// instead (AppContext.enterDashboardPreview / SidebarNavigation's "Andoza
// ko'rish" — never touches the server-side role, just swaps the client's
// rendered view).

// POST /api/auth/send-code and POST /api/auth/verify-code were a
// phone-first login flow that no client ever called. They were the only
// unauthenticated surface that would confirm, from a bare 9-digit number,
// whether an account exists (`user_not_found` vs a delivered code) — a phone
// enumeration oracle kept alive for a flow that was never shipped. Telegram
// login (POST /telegram/code, above) is the single supported entry point.
