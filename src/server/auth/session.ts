import type { NextFunction, Request, Response } from 'express';
import { TokenError, verifyAccessToken, type UserRole } from './tokens';
import { supabaseForUser } from '../lib/supabase';

export interface SessionUser {
  id: string;
  role: UserRole;
  centerId: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser | null;
    }
  }
}

function extractBearer(req: Request): string | null {
  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim();
}

/**
 * Exposes the same bearer-extraction logic requireAuth uses, for routes that
 * need the raw JWT to build a per-request `supabaseForUser(jwt)` client (so
 * RLS policies see this caller's claims). Always called after requireAuth has
 * already validated the token, so this should never return null in practice.
 */
export function getBearerToken(req: Request): string | null {
  return extractBearer(req);
}

/** Client that respects RLS for this caller. Used for every user-owned table. */
export function userClient(req: Request) {
  const jwt = getBearerToken(req);
  // requireAuth already validated the token before this route runs, so jwt
  // should never be null here; the guard exists only to fail loudly (rather
  // than silently falling back to an anonymous client) if that is ever broken.
  if (!jwt) throw new Error('missing_jwt_after_requireAuth');
  return supabaseForUser(jwt);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'missing_token' });
    return;
  }
  try {
    const claims = verifyAccessToken(token);
    req.user = { id: claims.sub, role: claims.user_role, centerId: claims.center_id };
    next();
  } catch (err) {
    if (err instanceof TokenError) {
      res.status(401).json({ error: 'invalid_or_expired_token' });
      return;
    }
    next(err);
  }
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    req.user = null;
    next();
    return;
  }
  try {
    const claims = verifyAccessToken(token);
    req.user = { id: claims.sub, role: claims.user_role, centerId: claims.center_id };
  } catch {
    req.user = null;
  }
  next();
}

/** Role-gate middleware, applied after requireAuth. 403s (not 404) — these are UI-level role checks, not tenant-existence checks. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    next();
  };
}
