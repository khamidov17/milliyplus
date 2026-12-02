import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// Pinned here rather than read from an env var: JWT_ALGORITHM=none as a
// configurable value would let a misconfigured deploy accept unsigned tokens.
const ALGORITHM = 'HS256';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
// A token rotated this recently is still accepted, but only for an access
// token: no second child is minted. Covers concurrent refreshes of one token
// (StrictMode, two tabs, a client retry after a lost response) without
// turning them into reuse detection or a race between two Set-Cookies.
const REFRESH_ROTATION_GRACE_SECONDS = 60;
// How long a rotated token may still be replayed to recover a session whose
// Set-Cookie never reached the browser (see rotate_refresh_token in
// 20260926012909_refresh_token_lost_cookie_recovery.sql). Recovery only ever
// happens while the successor has never been presented, so the window bounds
// how stale a replay may be, not how long a thief gets: any use of the
// successor closes it at once. A day covers a phone that slept overnight on
// the old cookie; anything older is treated as reuse, as before.
const REFRESH_REPLAY_RECOVERY_SECONDS = 24 * 60 * 60;

export type UserRole = 'student' | 'teacher' | 'center_admin' | 'superadmin';

export interface AccessTokenClaims {
  sub: string;
  role: 'authenticated';
  user_role: UserRole;
  center_id: string | null; // legacy, kept for compatibility
  tenant_id: string | null; // explicit tenant identifier (same as center_id)
  typ: 'access';
  iat: number;
  exp: number;
}

function jwtSecret(): string {
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (!secret) {
    throw new Error('Missing required env var SUPABASE_JWT_SECRET (see .env.example / SETUP.md)');
  }
  return secret;
}

/**
 * Backdate `iat` by a few seconds. PostgREST validates the issued-at claim with
 * no leeway, so a token minted a fraction of a second ahead of Supabase's clock
 * comes back as PGRST303 "JWT issued at future" on its very first use — an
 * intermittent, unreproducible login failure. Measured skew here is ~0.1s, well
 * inside this margin. `exp` is still measured from the real now, so this
 * shortens nothing.
 */
const CLOCK_SKEW_LEEWAY_SECONDS = 5;

export function mintAccessToken(userId: string, userRole: UserRole, centerId: string | null): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: AccessTokenClaims = {
    sub: userId,
    role: 'authenticated',
    user_role: userRole,
    center_id: centerId,
    tenant_id: centerId, // SECURITY: explicit tenant scoping claim (defense in depth)
    typ: 'access',
    iat: now - CLOCK_SKEW_LEEWAY_SECONDS,
    exp: now + ACCESS_TOKEN_TTL_SECONDS,
  };
  return jwt.sign(claims, jwtSecret(), { algorithm: ALGORITHM });
}

export class TokenError extends Error {}

export function verifyAccessToken(token: string): AccessTokenClaims {
  let claims: jwt.JwtPayload | string;
  try {
    claims = jwt.verify(token, jwtSecret(), { algorithms: [ALGORITHM] });
  } catch (err) {
    throw new TokenError(err instanceof Error ? err.message : 'invalid token');
  }
  if (typeof claims === 'string' || claims.typ !== 'access' || typeof claims.sub !== 'string') {
    throw new TokenError('malformed access token claims');
  }
  return claims as AccessTokenClaims;
}

export interface NewRefreshToken {
  raw: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
}

export function generateRefreshToken(familyId?: string): NewRefreshToken {
  const raw = crypto.randomBytes(48).toString('base64url');
  return {
    raw,
    tokenHash: hashRefresh(raw),
    familyId: familyId ?? crypto.randomUUID(),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
  };
}

// Refresh tokens are stored hashed: a database leak must not be a session leak.
export function hashRefresh(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export const ACCESS_TOKEN_TTL = ACCESS_TOKEN_TTL_SECONDS;
export const REFRESH_ROTATION_GRACE = REFRESH_ROTATION_GRACE_SECONDS;
export const REFRESH_REPLAY_RECOVERY = REFRESH_REPLAY_RECOVERY_SECONDS;
export const REFRESH_TOKEN_TTL = REFRESH_TOKEN_TTL_SECONDS;
