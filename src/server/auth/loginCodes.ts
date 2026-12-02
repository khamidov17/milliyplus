import crypto from 'crypto';
import { supabaseAdmin } from '../lib/supabase';

const CODE_TTL_SECONDS = 120;
// A user who asked for a code from the website may press the bot's menu
// buttons for a few minutes afterwards; those codes inherit the same browser
// binding for this long.
const BINDING_WINDOW_SECONDS = 10 * 60;

export interface RedeemedTelegramIdentity {
  telegramId: number;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  phoneNumber: string | null;
}

export class LoginCodeError extends Error {
  constructor(public code: 'invalid_or_expired_code') {
    super(code);
  }
}

function generateSixDigitCode(): string {
  // crypto.randomInt is uniform over the range, unlike Math.random() % 1e6.
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

// ---------------------------------------------------------------------------
// Browser binding
// ---------------------------------------------------------------------------

/** Secret kept only in the requesting browser's httpOnly cookie. */
export function generateLoginNonce(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Public derivative of the nonce: goes into the t.me deep link and the
 * database. It cannot be turned back into the nonce, so seeing the link or
 * the table does not let anyone redeem a code.
 */
export function nonceToStartToken(nonce: string): string {
  return crypto.createHash('sha256').update(`login-nonce:${nonce}`).digest('base64url');
}

/** Shape of a start token the bot will accept (sha256 as base64url = 43 chars). */
export const START_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Constant-time comparison of the stored hash with the hash of the presented nonce. */
export function nonceMatches(storedHash: string | null | undefined, nonce: string | undefined): boolean {
  if (!storedHash || !nonce) return false;
  const a = Buffer.from(storedHash);
  const b = Buffer.from(nonceToStartToken(nonce));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Rollout safety only: before 20261203000000_login_code_browser_binding.sql is
// applied the column does not exist. Degrade to the old unbound behaviour
// loudly instead of taking login down. Remove once the migration is applied.
function isMissingNonceColumn(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (err.code === '42703' || err.code === 'PGRST204' || err.code === 'PGRST200' || /nonce_hash/.test(err.message ?? ''));
}
let warnedLegacy = false;
function warnLegacy(): void {
  if (warnedLegacy) return;
  warnedLegacy = true;
  console.error('[login-codes] telegram_login_codes.nonce_hash is missing: apply the browser-binding migration. Codes are UNBOUND until then.');
}

/**
 * Latest browser binding this Telegram user started from the website.
 *   string    -> bind new codes to it
 *   null      -> none within the window: the bot must send the user to the site
 *   undefined -> column missing (pre-migration rollout): issue unbound codes
 */
export async function findRecentNonceHash(telegramId: number): Promise<string | null | undefined> {
  const since = new Date(Date.now() - BINDING_WINDOW_SECONDS * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from('telegram_login_codes')
    .select('nonce_hash')
    .eq('telegram_id', telegramId)
    .not('nonce_hash', 'is', null)
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (isMissingNonceColumn(error)) { warnLegacy(); return undefined; }
    throw error;
  }
  return data?.nonce_hash ?? null;
}

/** Called by the bot. Mints and stores a fresh single-use code, bound to a browser when `nonceHash` is given. */
export async function issueLoginCode(params: {
  telegramId: number;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  chatId: number;
  /** From Telegram's contact-share button — lets redemption reconcile against a B2B-invited placeholder profile. */
  phoneNumber?: string | null;
  /** base64url(sha256(browser nonce)); see nonceToStartToken. */
  nonceHash?: string | null;
}): Promise<string> {
  const code = generateSixDigitCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_SECONDS * 1000).toISOString();

  const row = {
    code,
    telegram_id: params.telegramId,
    telegram_username: params.telegramUsername,
    telegram_first_name: params.telegramFirstName,
    phone_number: params.phoneNumber ?? null,
    chat_id: params.chatId,
    expires_at: expiresAt,
  };
  // `undefined` is dropped from the request body, so an unbound code never
  // names the column at all.
  let { error } = await supabaseAdmin.from('telegram_login_codes').insert({ ...row, nonce_hash: params.nonceHash ?? undefined });
  if (error && params.nonceHash && isMissingNonceColumn(error)) {
    warnLegacy();
    ({ error } = await supabaseAdmin.from('telegram_login_codes').insert(row));
  }

  // A collision on the unique `code` column is astronomically unlikely at this
  // volume (10^6 code space) but not impossible; one retry is enough.
  if (error) {
    if (error.code === '23505') return issueLoginCode(params);
    throw error;
  }

  return code;
}

/**
 * Redeems a code for the browser that holds `nonce`.
 *
 * Order matters: the nonce is checked BEFORE the code is consumed, so someone
 * who guesses a live code but lacks the victim's cookie neither logs in nor
 * burns the victim's code. The consuming step is still a single atomic
 * UPDATE...WHERE redeemed_at IS NULL, closing the double-submit race.
 */
export async function redeemLoginCode(code: string, nonce: string | undefined): Promise<RedeemedTelegramIdentity> {
  if (!nonce) throw new LoginCodeError('invalid_or_expired_code');
  const nowIso = new Date().toISOString();

  const { data: candidate, error: lookupError } = await supabaseAdmin
    .from('telegram_login_codes')
    .select('id, nonce_hash')
    .eq('code', code)
    .is('redeemed_at', null)
    .gt('expires_at', nowIso)
    .maybeSingle();

  let id: string | null = null;
  if (lookupError) {
    if (!isMissingNonceColumn(lookupError)) throw lookupError;
    warnLegacy(); // legacy path: no binding available, fall through to the plain atomic update
  } else {
    if (!candidate || !nonceMatches(candidate.nonce_hash, nonce)) throw new LoginCodeError('invalid_or_expired_code');
    id = candidate.id;
  }

  let update = supabaseAdmin
    .from('telegram_login_codes')
    .update({ redeemed_at: new Date().toISOString() })
    .eq('code', code)
    .is('redeemed_at', null)
    .gt('expires_at', nowIso);
  if (id) update = update.eq('id', id);
  const { data, error } = await update
    .select('telegram_id, telegram_username, telegram_first_name, phone_number')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new LoginCodeError('invalid_or_expired_code');

  return {
    telegramId: data.telegram_id,
    telegramUsername: data.telegram_username,
    telegramFirstName: data.telegram_first_name,
    phoneNumber: data.phone_number,
  };
}

export { CODE_TTL_SECONDS };
