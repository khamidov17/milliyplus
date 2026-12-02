import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.types';

/**
 * Both clients are parameterised with the schema types generated from the live
 * project (src/server/types/database.types.ts). Without this, supabase-js
 * resolves the `Schema` generic to `never`, so every `.from('<table>')` returns
 * `never` and ~40 valid property accesses across rateLimiter/auditLog/b2b fail
 * to compile. Regenerate the types whenever a migration lands.
 */
export type Db = SupabaseClient<Database>;

/**
 * The column-patch shape for a table, e.g. `TableUpdate<'profiles'>`. Use this
 * instead of `Record<string, unknown>` when building a patch conditionally —
 * it both satisfies `.update()` and type-checks each field as it is assigned.
 */
export type TableUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];

/** The insert shape for a table, e.g. `TableInsert<'questions'>`. */
export type TableInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name} (see .env.example / SETUP.md)`);
  }
  return value;
}

/**
 * Service-role client: bypasses RLS entirely. Only ever used for operations the
 * server itself is trusted to perform outside any single user's scope — minting
 * profiles during Telegram login, reading/writing telegram_login_codes and
 * refresh_tokens (which have zero authenticated-role policies by design, see
 * supabase/migrations/0002_rls.sql), and content-catalog writes.
 */
export const supabaseAdmin: Db = createClient<Database>(
  requireEnv('SUPABASE_URL'),
  requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } }
);

/**
 * Per-request client scoped to one user's access JWT. Sent as the Authorization
 * header on every PostgREST call this client makes, so `auth.uid()` /
 * `auth.jwt()` inside RLS policies see this user's claims — every row this
 * client can touch is exactly what 0002_rls.sql grants that user.
 */
export function supabaseForUser(jwt: string): Db {
  return createClient<Database>(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}
