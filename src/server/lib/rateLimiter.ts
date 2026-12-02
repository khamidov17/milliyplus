/**
 * Tier-aware API rate limiter for B2B centers
 *
 * Supports three tiers with different limits:
 * - Starter (100 students): 10 RPS, 50 concurrent
 * - Professional (500 students): 50 RPS, 500 concurrent
 * - Enterprise (unlimited): custom limits
 *
 * Uses token bucket algorithm for RPS limiting + concurrent request tracking
 */

import type { Db } from './supabase';

interface RateLimitConfig {
  rpsLimit: number; // requests per second
  burstAllowance: number; // extra requests allowed in burst
  concurrentLimit: number; // max simultaneous requests
  dailyLimit?: number; // optional daily cap
}

interface RateLimitState {
  tokensAvailable: number;
  lastRefillTime: number;
  currentConcurrent: number;
  requestsToday: number;
  dailyResetTime: number;
  lastSeenAt: number;
}

interface CachedRateLimitConfig {
  config: RateLimitConfig;
  expiresAt: number;
}

// These stores are deliberately process-local. This is correct only while the
// API runs as one persistent process; getRateLimitReadiness makes that
// operational constraint machine-checkable before a load balancer sends
// traffic to a deployment.
const rateLimitStore = new Map<string, RateLimitState>();
const tierConfigCache = new Map<string, CachedRateLimitConfig>();
const tierConfigRetryAfter = new Map<string, number>();
const tierConfigLoads = new Map<string, Promise<RateLimitConfig | null>>();
const eventLastWrittenAt = new Map<string, number>();

const DEFAULT_CONFIG_CACHE_MS = 30_000;
const STATE_IDLE_TTL_MS = 24 * 60 * 60 * 1000;
const CONFIG_ERROR_RETRY_MS = 5_000;
const EVENT_WRITE_COOLDOWN_MS = 60_000;

function boundedConfigCacheMs(): number {
  const parsed = Number(process.env.RATE_LIMIT_CONFIG_CACHE_MS);
  if (!Number.isFinite(parsed)) return DEFAULT_CONFIG_CACHE_MS;
  return Math.min(Math.max(Math.floor(parsed), 1_000), 5 * 60 * 1000);
}

function initializeState(): RateLimitState {
  return {
    tokensAvailable: 0,
    lastRefillTime: Date.now(),
    currentConcurrent: 0,
    requestsToday: 0,
    dailyResetTime: Date.now() + 86400000, // reset daily
    lastSeenAt: Date.now(),
  };
}

async function loadRateLimitConfig(centerId: string, supabaseAdmin: Db): Promise<RateLimitConfig | null> {
  const now = Date.now();
  const cached = tierConfigCache.get(centerId);
  if (cached && cached.expiresAt > now) return cached.config;
  if ((tierConfigRetryAfter.get(centerId) ?? 0) > now) return cached?.config ?? null;
  const inFlight = tierConfigLoads.get(centerId);
  if (inFlight) return inFlight;

  const load = (async (): Promise<RateLimitConfig | null> => {
    const { data, error } = await supabaseAdmin
      .from('center_subscription_tiers')
      .select('api_rps_limit, burst_allowance_rps, concurrent_request_limit, daily_api_call_limit')
      .eq('center_id', centerId)
      .single();

    if (error || !data) {
      // An expired successful value is safer than failing fully open during a
      // transient Supabase outage. With no known value at all we preserve the
      // existing availability behavior and let the request through.
      tierConfigRetryAfter.set(centerId, Date.now() + CONFIG_ERROR_RETRY_MS);
      if (cached) return cached.config;
      console.warn(`[rate-limiter] Tier config not found for center ${centerId}`);
      return null;
    }

    const config: RateLimitConfig = {
      rpsLimit: data.api_rps_limit,
      burstAllowance: data.burst_allowance_rps,
      concurrentLimit: data.concurrent_request_limit,
      dailyLimit: data.daily_api_call_limit ?? undefined,
    };
    tierConfigRetryAfter.delete(centerId);
    tierConfigCache.set(centerId, { config, expiresAt: Date.now() + boundedConfigCacheMs() });
    return config;
  })();

  tierConfigLoads.set(centerId, load);
  try {
    return await load;
  } finally {
    if (tierConfigLoads.get(centerId) === load) tierConfigLoads.delete(centerId);
  }
}

/**
 * Check if a request from a center should be rate limited
 * Returns true if request should be allowed, false if blocked
 */
export async function checkRateLimit(
  centerId: string | null,
  endpoint: string,
  supabaseAdmin: Db
): Promise<{ allowed: boolean; reason?: string; retryAfter?: number }> {
  // B2C users (no centerId) are not rate limited
  if (!centerId) {
    return { allowed: true };
  }

  const tierConfig = await loadRateLimitConfig(centerId, supabaseAdmin);
  if (!tierConfig) return { allowed: true };

  const existingState = rateLimitStore.get(centerId);
  // A new bucket starts full. Starting at zero made a center's first request
  // look like a burst and, because this limiter runs before route handlers,
  // could reject a perfectly valid first authenticated request.
  const state = existingState || {
    ...initializeState(),
    tokensAvailable: tierConfig.rpsLimit + tierConfig.burstAllowance,
  };
  state.lastSeenAt = Date.now();

  // Check 1: Reset daily counter if needed
  if (Date.now() > state.dailyResetTime) {
    state.requestsToday = 0;
    state.dailyResetTime = Date.now() + 86400000;
  }

  // Check 2: Daily limit (if configured)
  if (tierConfig.dailyLimit && state.requestsToday >= tierConfig.dailyLimit) {
    recordRateLimitEvent(supabaseAdmin, centerId, 'rate_limit_exceeded', endpoint);
    return {
      allowed: false,
      reason: `Daily API limit reached (${tierConfig.dailyLimit} calls)`,
      retryAfter: Math.ceil((state.dailyResetTime - Date.now()) / 1000),
    };
  }

  // Check 3: Concurrent request limit
  if (state.currentConcurrent >= tierConfig.concurrentLimit) {
    recordRateLimitEvent(supabaseAdmin, centerId, 'concurrent_exceeded', endpoint);
    return {
      allowed: false,
      reason: `Too many concurrent requests (limit: ${tierConfig.concurrentLimit})`,
      retryAfter: 1,
    };
  }

  // Check 4: RPS limit using token bucket algorithm
  const now = Date.now();
  const secondsElapsed = (now - state.lastRefillTime) / 1000;

  // Refill tokens based on elapsed time
  const tokensToAdd = secondsElapsed * tierConfig.rpsLimit;
  state.tokensAvailable = Math.min(
    tierConfig.rpsLimit + tierConfig.burstAllowance, // max token capacity
    state.tokensAvailable + tokensToAdd
  );
  state.lastRefillTime = now;

  // Try to consume a token
  if (state.tokensAvailable >= 1) {
    state.tokensAvailable -= 1;
    state.currentConcurrent += 1;
    state.requestsToday += 1;

    rateLimitStore.set(centerId, state);

    return { allowed: true };
  }

  // Burst exceeded
  recordRateLimitEvent(supabaseAdmin, centerId, 'burst_exceeded', endpoint, Math.ceil(state.tokensAvailable));
  return {
    allowed: false,
    reason: `Rate limit exceeded (${tierConfig.rpsLimit} RPS, ${tierConfig.burstAllowance} burst)`,
    retryAfter: Math.ceil((1 - state.tokensAvailable) / tierConfig.rpsLimit),
  };
}

/**
 * Call when a request completes to decrement concurrent counter
 */
export function releaseRateLimit(centerId: string | null) {
  if (!centerId) return;

  const state = rateLimitStore.get(centerId);
  if (state && state.currentConcurrent > 0) {
    state.currentConcurrent -= 1;
    rateLimitStore.set(centerId, state);
  }
}

export interface RateLimitReadiness {
  ready: boolean;
  backend: 'memory' | 'database';
  scope: 'process' | 'shared';
  declaredInstanceCount: number | null;
  reasonCodes: string[];
}

/**
 * Reports whether process-local counters are safe for the declared deployment.
 * Production must explicitly acknowledge a single API instance. Serverless or
 * multi-process deployments need a shared limiter before this can report ready.
 */
export function getRateLimitReadiness(env: NodeJS.ProcessEnv = process.env): RateLimitReadiness {
  const production = env.NODE_ENV === 'production';
  if (env.RATE_LIMIT_BACKEND === 'database' && env.PRODUCT_MODE === 'b2c') {
    return { ready: true, backend: 'database', scope: 'shared', declaredInstanceCount: null, reasonCodes: [] };
  }
  const rawCount = env.API_INSTANCE_COUNT;
  const parsedCount = rawCount === undefined ? null : Number(rawCount);
  const declaredInstanceCount = Number.isInteger(parsedCount) && Number(parsedCount) > 0
    ? Number(parsedCount)
    : null;
  const isServerless = env.VERCEL === '1'
    || Boolean(env.AWS_LAMBDA_FUNCTION_NAME)
    || env.AWS_EXECUTION_ENV?.startsWith('AWS_Lambda_') === true;
  const reasonCodes: string[] = [];

  if (production && isServerless) reasonCodes.push('process_local_limiter_on_serverless');
  if (production && rawCount === undefined) reasonCodes.push('api_instance_count_not_declared');
  if (production && rawCount !== undefined && declaredInstanceCount === null) reasonCodes.push('invalid_api_instance_count');
  if (production && declaredInstanceCount !== null && declaredInstanceCount > 1) {
    reasonCodes.push('process_local_limiter_with_multiple_instances');
  }

  return {
    ready: reasonCodes.length === 0,
    backend: 'memory',
    scope: 'process',
    declaredInstanceCount,
    reasonCodes,
  };
}

// Avoid unbounded memory growth if many centers are seen over a long-lived
// process. Never evict a state with active requests; doing so would undercount
// concurrency until those requests finish.
setInterval(() => {
  const now = Date.now();
  for (const [centerId, state] of rateLimitStore) {
    if (state.currentConcurrent === 0 && now - state.lastSeenAt > STATE_IDLE_TTL_MS) {
      rateLimitStore.delete(centerId);
    }
  }
  for (const [centerId, cached] of tierConfigCache) {
    if (cached.expiresAt + STATE_IDLE_TTL_MS <= now) tierConfigCache.delete(centerId);
  }
  for (const [centerId, retryAfter] of tierConfigRetryAfter) {
    if (retryAfter <= now) tierConfigRetryAfter.delete(centerId);
  }
  for (const [key, lastWrittenAt] of eventLastWrittenAt) {
    if (now - lastWrittenAt > STATE_IDLE_TTL_MS) eventLastWrittenAt.delete(key);
  }
}, 15 * 60 * 1000).unref();

/**
 * Record rate limit event to database for monitoring
 */
async function recordRateLimitEvent(
  supabaseAdmin: Db,
  centerId: string,
  eventType: 'rate_limit_exceeded' | 'burst_exceeded' | 'concurrent_exceeded',
  endpoint: string,
  currentRps: number = 0
) {
  // One row per center/event type/minute is enough to alert operators. Writing
  // one database row for every rejected request would turn a traffic spike
  // into a second write-amplification incident against Supabase.
  const eventKey = `${centerId}:${eventType}`;
  const now = Date.now();
  if (now - (eventLastWrittenAt.get(eventKey) ?? 0) < EVENT_WRITE_COOLDOWN_MS) return;
  eventLastWrittenAt.set(eventKey, now);

  try {
    await supabaseAdmin
      .from('rate_limit_events')
      .insert({
        center_id: centerId,
        event_type: eventType,
        endpoint,
        current_rps: currentRps,
      });
  } catch (err) {
    console.error('[rate-limiter] Failed to record event:', err);
  }
}

/**
 * Get rate limit status for a center (for diagnostics)
 */
export async function getRateLimitStatus(
  centerId: string,
  supabaseAdmin: Db
) {
  const { data: tierConfig } = await supabaseAdmin
    .from('center_subscription_tiers')
    .select('tier, api_rps_limit, concurrent_request_limit, daily_api_call_limit, current_active_students')
    .eq('center_id', centerId)
    .single();

  const state = rateLimitStore.get(centerId) || initializeState();

  return {
    tier: tierConfig?.tier,
    activeStudents: tierConfig?.current_active_students,
    limits: {
      rps: tierConfig?.api_rps_limit,
      concurrent: tierConfig?.concurrent_request_limit,
      daily: tierConfig?.daily_api_call_limit,
    },
    current: {
      tokensAvailable: Math.round(state.tokensAvailable * 100) / 100,
      concurrentRequests: state.currentConcurrent,
      requestsToday: state.requestsToday,
    },
  };
}
