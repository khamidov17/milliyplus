import type { SupabaseClient } from '@supabase/supabase-js';

/** Local subscriber-number length for Uzbek mobile numbers (after the 998 country code). */
const UZ_LOCAL_LEN = 9;
const UZ_CC = '998';

/**
 * Canonical `+<countrycode><subscriber>` form for a phone number, or null if
 * the input can't be one.
 *
 * Every phone entry point in this app takes free text — a teacher typing
 * "+998 90 000 00 00", a CSV cell reading "900000000", Telegram's
 * contact-share payload returning "998900000000" with no "+". Those are the
 * same human being and must compare equal, so all writes and all lookups go
 * through this first.
 *
 * A bare 9-digit input is treated as an Uzbek local number (this product's
 * market) and gets the 998 country code. Anything already carrying a country
 * code is preserved exactly as-is — critically NOT truncated to its last 9
 * digits, which is what the previous tail-matching approach did and is a
 * real cross-border collision: the Chinese number +8613900123456 and the
 * Uzbek +998900123456 share the tail 900123456 while belonging to two
 * completely different people. Both live on this platform, so that collision
 * would silently hand one person's account, invites, and B2B membership to
 * the other.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < UZ_LOCAL_LEN) return null;
  if (digits.length === UZ_LOCAL_LEN) return `+${UZ_CC}${digits}`;
  return `+${digits}`;
}

/** True when both inputs denote the same real phone number. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return na !== null && na === nb;
}

/**
 * Finds the one profile whose phone number matches `phoneNumber`, comparing
 * canonical forms (see normalizePhone) rather than raw stored strings.
 *
 * Returns null when the input isn't a usable number, when nothing matches,
 * and — deliberately — when MORE THAN ONE profile matches. Silently picking
 * the first row of an ambiguous match is how an invite, a group membership,
 * or an entire login session ends up attached to the wrong person; a caller
 * that finds nothing creates a fresh profile, which is recoverable, while a
 * caller handed the wrong profile is not. Ambiguity is logged so it can be
 * cleaned up rather than passing silently.
 *
 * `filter` composes extra `.eq()`/`.is()`/`.gt()` conditions exactly as the
 * call site would have chained them.
 */
/** The filter methods call sites may chain onto the profiles lookup. */
type PhoneQueryFilters<Q> = {
  eq(column: string, value: unknown): Q;
  lt(column: string, value: unknown): Q;
  gt(column: string, value: unknown): Q;
  is(column: string, value: boolean | null): Q;
  not(column: string, operator: string, value: unknown): Q;
};

export async function findProfileByPhone<T>(
  client: SupabaseClient,
  phoneNumber: string | null | undefined,
  select: string,
  filter?: <Q extends PhoneQueryFilters<Q>>(query: Q) => Q
): Promise<T | null> {
  const canonical = normalizePhone(phoneNumber);
  if (!canonical) return null;

  // Match on the trailing subscriber digits at the DB level purely to keep
  // the candidate set small, then confirm each candidate by full canonical
  // equality in JS — the ilike is a cheap prefilter, never the decision.
  const subscriberTail = canonical.slice(-UZ_LOCAL_LEN);
  const selectWithPhone = select
    .split(',')
    .map((c) => c.trim())
    .includes('phone_number')
    ? select
    : `${select}, phone_number`;

  const baseQuery = client.from('profiles').select(selectWithPhone).ilike('phone_number', `%${subscriberTail}`);
  const query = filter ? filter(baseQuery) : baseQuery;

  const { data, error } = await query;
  if (error) throw error;

  const rows = (data ?? []) as unknown as (T & { phone_number: string | null })[];
  const matches = rows.filter((row) => samePhone(row.phone_number, canonical));

  if (matches.length > 1) {
    console.error(
      `[phone] ambiguous match for ${canonical}: ${matches.length} profiles share this number — refusing to guess.`
    );
    return null;
  }

  return matches[0] ?? null;
}
