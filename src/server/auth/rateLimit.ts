import { createHmac } from 'node:crypto';
import { supabaseAdmin } from '../lib/supabase';

/**
 * In-memory, per-process rate limiting for auth endpoints. Acceptable at this
 * traffic tier since the droplet runs a single PM2 instance fronting the API;
 * if that's ever split into multiple processes needing a shared counter,
 * swap this module's internals for a Redis-backed store without touching call
 * sites (see SETUP.md scaling notes).
 */

interface Bucket {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, Bucket>();

export class RateLimitedError extends Error {
  constructor(public retryAfterSeconds: number) {
    super('rate_limited');
  }
}

// A shared-store failure used to 503 the whole API: every /api request runs
// the global limiter first, so one slow round-trip to Supabase took the site
// down rather than the store. A warm call already costs ~1s from outside the
// database's region, which leaves little of the 3s budget for a bad moment.
// Degrading to the per-process counters keeps requests bounded — abuse is
// capped per instance instead of globally — which is a far better failure than
// serving nobody. A missing secret is still fatal: that is a misconfiguration,
// not a blip, and it must not silently downgrade the limiter.
let storeDownSince = 0;
let storeFailureLogged = false;

function noteStoreFailure(err: unknown): void {
  storeDownSince = storeDownSince || Date.now();
  if (!storeFailureLogged) {
    storeFailureLogged = true;
    console.error('[rate-limit] shared store unavailable; falling back to per-process counters:', err);
  }
}

function noteStoreRecovered(): void {
  if (storeDownSince) {
    console.warn(`[rate-limit] shared store recovered after ${Math.round((Date.now() - storeDownSince) / 1000)}s`);
    storeDownSince = 0;
    storeFailureLogged = false;
  }
}

/** Seconds the shared limiter store has been failing, or 0 when healthy. */
export function rateLimitStoreDownSeconds(): number {
  return storeDownSince ? Math.round((Date.now() - storeDownSince) / 1000) : 0;
}

export async function enforce(key: string, limit: number, windowSeconds: number): Promise<void> {
  if (process.env.RATE_LIMIT_BACKEND === 'database') {
    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) throw Object.assign(new Error('rate_limit_store_unavailable'), { status: 503 });
    const keyHash = createHmac('sha256', secret).update(key).digest('hex');
    try {
      const { data, error } = await supabaseAdmin.rpc('consume_api_rate_limit', {
        p_key: keyHash, p_limit: limit, p_window: windowSeconds,
      }).abortSignal(AbortSignal.timeout(3000));
      if (error || typeof data !== 'number') throw error ?? new Error('unexpected rate limit reply');
      noteStoreRecovered();
      if (data > 0) throw new RateLimitedError(data);
      return;
    } catch (err) {
      if (err instanceof RateLimitedError) throw err;
      noteStoreFailure(err);
      // fall through to the per-process counters below
    }
  }
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now - existing.windowStart >= windowSeconds * 1000) {
    buckets.set(key, { count: 1, windowStart: now });
    return;
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.ceil((existing.windowStart + windowSeconds * 1000 - now) / 1000);
    throw new RateLimitedError(Math.max(retryAfterSeconds, 1));
  }

  existing.count += 1;
}

// Periodic sweep so long-running processes don't accumulate stale buckets forever.
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart > 10 * 60 * 1000) buckets.delete(key);
  }
}, 5 * 60 * 1000).unref();
