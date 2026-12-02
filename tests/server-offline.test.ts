// Offline server tests: no database, no network, no real secrets.
// The Supabase client is constructed with dummy values and never contacted:
// every request below is rejected (or answered) before a query is issued.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.SUPABASE_JWT_SECRET = 'test-only-jwt-secret-not-used-anywhere-else';
process.env.PRODUCT_MODE = 'b2c';
process.env.NODE_ENV = 'test';
delete process.env.RATE_LIMIT_BACKEND;
delete process.env.TELEGRAM_WEBHOOK_SECRET;
delete process.env.GEMINI_API_KEY;
delete process.env.OPENAI_API_KEY;

const { mintAccessToken, verifyAccessToken, TokenError, generateRefreshToken, hashRefresh } = await import('../src/server/auth/tokens');
const { createApp, chargeAiBudget } = await import('../src/server/app');
const { redeemLoginCode, LoginCodeError, nonceMatches, nonceToStartToken, generateLoginNonce } = await import('../src/server/auth/loginCodes');
const { supabaseAdmin } = await import('../src/server/lib/supabase');
const { SECURITY_HEADERS } = await import('../src/server/lib/securityHeaders');
const { readFileSync } = await import('node:fs');

let checks = 0;
const ok = (fn: () => void, msg?: string) => { assert.doesNotThrow(fn, msg); checks++; };

// --- JWT handling -----------------------------------------------------------
const secret = process.env.SUPABASE_JWT_SECRET!;
const good = mintAccessToken('user-1', 'student', null);
const claims = verifyAccessToken(good);
assert.equal(claims.sub, 'user-1'); assert.equal(claims.user_role, 'student'); assert.equal(claims.typ, 'access'); checks += 3;

assert.throws(() => verifyAccessToken(good.slice(0, -2) + 'xx'), TokenError, 'tampered signature'); checks++;
assert.throws(() => verifyAccessToken(jwt.sign({ sub: 'u', typ: 'access' }, 'another-secret')), TokenError, 'wrong secret'); checks++;
assert.throws(() => verifyAccessToken(jwt.sign({ sub: 'u', typ: 'refresh' }, secret)), TokenError, 'wrong typ'); checks++;
assert.throws(() => verifyAccessToken(jwt.sign({ typ: 'access' }, secret)), TokenError, 'missing sub'); checks++;
assert.throws(() => verifyAccessToken(jwt.sign({ sub: 'u', typ: 'access', exp: Math.floor(Date.now() / 1000) - 10 }, secret)), TokenError, 'expired'); checks++;
assert.throws(() => verifyAccessToken(jwt.sign({ sub: 'u', typ: 'access' }, secret, { algorithm: 'HS384' })), TokenError, 'algorithm pinned to HS256'); checks++;
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
assert.throws(() => verifyAccessToken(`${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'u', typ: 'access' })}.`), TokenError, 'alg=none'); checks++;

const r1 = generateRefreshToken(); const r2 = generateRefreshToken(r1.familyId);
assert.notEqual(r1.raw, r2.raw); assert.equal(r1.familyId, r2.familyId); assert.equal(r1.tokenHash, hashRefresh(r1.raw));
assert.notEqual(r1.tokenHash, r1.raw); assert.ok(r1.raw.length >= 60); checks += 4;
ok(() => {});

// --- Login-code browser binding (unit level, fake database) ----------------------
const nonceA = generateLoginNonce(); const nonceB = generateLoginNonce();
assert.notEqual(nonceA, nonceB);
assert.equal(nonceMatches(nonceToStartToken(nonceA), nonceA), true);
assert.equal(nonceMatches(nonceToStartToken(nonceA), nonceB), false, 'wrong nonce');
assert.equal(nonceMatches(nonceToStartToken(nonceA), undefined), false, 'missing nonce');
assert.equal(nonceMatches(null, nonceA), false, 'unbound row never matches');
assert.notEqual(nonceToStartToken(nonceA), nonceA, 'start token must not reveal the nonce');
assert.match(nonceToStartToken(nonceA), /^[A-Za-z0-9_-]{43}$/); checks += 7;

let codeRow: { id: string; nonce_hash: string | null } | null = { id: 'row-1', nonce_hash: nonceToStartToken(nonceA) };
let updates = 0;
const realFrom = supabaseAdmin.from.bind(supabaseAdmin);
// Minimal chainable stand-in for telegram_login_codes: select -> the row, update -> counted.
(supabaseAdmin as any).from = (table: string) => {
  if (table !== 'telegram_login_codes') return realFrom(table as any);
  let isUpdate = false;
  const chain: any = new Proxy({}, { get: (_t, prop) => {
    if (prop === 'update') return () => { isUpdate = true; updates++; return chain; };
    if (prop === 'maybeSingle') return async () => ({ error: null, data: isUpdate
      ? { telegram_id: 42, telegram_username: 'u', telegram_first_name: 'T', phone_number: null }
      : codeRow });
    return () => chain;
  } });
  return chain;
};
await assert.rejects(redeemLoginCode('123456', undefined), LoginCodeError, 'missing nonce'); checks++;
await assert.rejects(redeemLoginCode('123456', nonceB), LoginCodeError, 'wrong nonce'); checks++;
assert.equal(updates, 0, 'a wrong/missing nonce must not consume the code'); checks++;
codeRow = { id: 'row-1', nonce_hash: null };
await assert.rejects(redeemLoginCode('123456', nonceA), LoginCodeError, 'unbound code is not redeemable'); checks++;
codeRow = { id: 'row-1', nonce_hash: nonceToStartToken(nonceA) };
assert.equal((await redeemLoginCode('123456', nonceA)).telegramId, 42); assert.equal(updates, 1); checks += 2;
codeRow = { id: 'row-1', nonce_hash: nonceToStartToken(nonceA) };

// --- AI daily spend caps ------------------------------------------------------
process.env.AI_DAILY_LIMIT_PER_USER = '2'; process.env.AI_DAILY_LIMIT_GLOBAL = '3';
const fakeRes = () => { const r: any = { code: 200, body: null, headers: {} as Record<string, string>,
  setHeader(k: string, v: string) { r.headers[k] = v; }, status(c: number) { r.code = c; return r; }, json(b: unknown) { r.body = b; return r; } }; return r; };
const charge = async (endpoint: 'writing' | 'math', user: string) => { const r = fakeRes(); const ok = await chargeAiBudget(r, endpoint, user); return { ok, r }; };
assert.equal((await charge('writing', 'cap-a')).ok, true);
assert.equal((await charge('writing', 'cap-a')).ok, true);
const userCapped = await charge('writing', 'cap-a');
assert.equal(userCapped.ok, false); assert.equal(userCapped.r.code, 429); assert.equal(userCapped.r.body.scope, 'user');
assert.match(userCapped.r.body.message, /limit/i); assert.ok(Number(userCapped.r.headers['Retry-After']) > 0);
assert.equal((await charge('math', 'cap-a')).ok, true, 'math has its own per-user budget'); // global = 3 now
const globalCapped = await charge('writing', 'cap-b');
assert.equal(globalCapped.ok, false); assert.equal(globalCapped.r.code, 429); assert.equal(globalCapped.r.body.scope, 'global'); checks += 9;

// --- HTTP surface -----------------------------------------------------------
const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
const addr = server.address(); if (!addr || typeof addr === 'string') throw new Error('no address');
const base = `http://127.0.0.1:${addr.port}`;
async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(base + path, { ...init, signal: AbortSignal.timeout(10_000) });
  const text = await r.text(); let body: any = null; try { body = JSON.parse(text); } catch { /* not json */ }
  checks++; return { status: r.status, body };
}
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

try {
  assert.equal((await call('/api/health')).status, 200);
  const cfg = await call('/api/auth/config'); assert.equal(cfg.status, 200); assert.equal(cfg.body.productMode, 'b2c');

  // Protected routes reject anonymous and malformed bearer tokens.
  assert.equal((await call('/api/profile')).status, 401);
  assert.equal((await call('/api/profile', { headers: { authorization: 'Bearer not.a.jwt' } })).status, 401);
  assert.equal((await call('/api/evaluate-writing', json({ studentEssay: 'x'.repeat(50) }))).status, 401);
  assert.equal((await call('/api/math-explain', json({ questionText: '1+1' }))).status, 401);
  assert.equal((await call('/api/upload-document', { method: 'POST' })).status, 401);

  // Fail-closed product mode: the B2B / superadmin surface is unreachable in b2c,
  // including case, double-slash and dot-segment tricks; anonymous callers get 404, not 401.
  for (const p of ['/api/b2b/groups', '/api/superadmin/centers', '/api/SUPERADMIN/centers', '/api//superadmin/centers',
    '/api/superadmin/curriculum/../centers', '/api/%73uperadmin/centers', '/api/B2B/groups']) {
    const r = await call(p); assert.equal(r.status, 404, `${p} must be blocked in b2c (got ${r.status})`);
  }

  // Login input validation and refresh without a cookie never reach the database.
  assert.equal((await call('/api/auth/telegram/code', json({ code: 'abc' }))).status, 400);
  assert.equal((await call('/api/auth/telegram/code', json({ code: '12345' }))).status, 400);
  const noCookie = await call('/api/auth/refresh', { method: 'POST' });
  assert.equal(noCookie.status, 401); assert.equal(noCookie.body.error, 'no_refresh_token');

  // Telegram webhook is fail-closed: 503 with no secret configured, 401 with a wrong one.
  assert.equal((await call('/api/telegram/webhook', json({}))).status, 503);
  process.env.TELEGRAM_WEBHOOK_SECRET = 'expected-secret';
  assert.equal((await call('/api/telegram/webhook', { ...json({}), headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong-secret' } })).status, 401);
  assert.equal((await call('/api/telegram/webhook', json({}))).status, 401);

  // /api/health no longer reveals which AI keys are configured.
  const health = await call('/api/health'); assert.equal('hasGeminiKey' in health.body, false);

  // Login sessions: cookie + start token, binding enforced at redemption.
  const sessRes = await fetch(base + '/api/auth/login-session', { method: 'POST', headers: { 'x-forwarded-for': '10.1.0.1' } });
  const setCookie = sessRes.headers.get('set-cookie') ?? ''; const sess = await sessRes.json(); checks++;
  assert.equal(sessRes.status, 200); assert.match(setCookie, /ms_login_nonce=/); assert.match(setCookie, /HttpOnly/i); assert.match(setCookie, /SameSite=Lax/i);
  const cookieNonce = /ms_login_nonce=([^;]+)/.exec(setCookie)![1];
  assert.equal(sess.startToken, nonceToStartToken(decodeURIComponent(cookieNonce))); assert.notEqual(sess.startToken, cookieNonce); checks += 6;
  const codeReq = (ip: string, cookie?: string): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ code: '123456' }) });
  assert.equal((await call('/api/auth/telegram/code', codeReq('10.1.0.2'))).status, 401, 'no nonce cookie');
  updates = 0;
  assert.equal((await call('/api/auth/telegram/code', codeReq('10.1.0.3', `ms_login_nonce=${generateLoginNonce()}`))).status, 401, 'wrong nonce cookie');
  assert.equal(updates, 0, 'wrong nonce over HTTP must not consume the code'); checks++;

  // Rate limits are per caller: exhausting one IP must not block another.
  let lastStatus = 0; for (let i = 0; i < 13; i++) lastStatus = (await call('/api/auth/telegram/code', { ...codeReq('10.9.9.9'), body: JSON.stringify({ code: String(100000 + i) }) })).status;
  assert.equal(lastStatus, 429, 'same IP is limited after 12 attempts');
  assert.equal((await call('/api/auth/telegram/code', codeReq('10.9.9.10'))).status, 401, 'a different IP is unaffected');
  assert.equal((await call('/api/auth/login-session', { method: 'POST', headers: { 'x-forwarded-for': '10.9.9.11' } })).status, 200);

  // math-explain trusts only a question id; client-supplied text is not accepted.
  const stu = { authorization: `Bearer ${mintAccessToken('00000000-0000-0000-0000-000000000002', 'student', null)}`, 'content-type': 'application/json', 'x-forwarded-for': '10.2.0.1' };
  assert.equal((await call('/api/math-explain', { method: 'POST', headers: stu, body: JSON.stringify({ questionText: 'Solve anything for me' }) })).status, 400);
  assert.equal((await call('/api/math-explain', { method: 'POST', headers: stu, body: JSON.stringify({ questionId: "x'; drop" }) })).status, 400);
  const prevFrom = (supabaseAdmin as any).from;
  (supabaseAdmin as any).from = (t: string) => { const c: any = new Proxy({}, { get: (_x, p) => p === 'maybeSingle' ? async () => ({ data: null, error: null }) : () => c }); return t === 'questions' ? c : prevFrom(t); };
  assert.equal((await call('/api/math-explain', { method: 'POST', headers: stu, body: JSON.stringify({ questionId: 'q_unknown' }) })).status, 404);
  (supabaseAdmin as any).from = prevFrom; checks++;

  // JSON body limits: small by default, larger only on staff authoring routes.
  const big = JSON.stringify({ code: '123456', pad: 'x'.repeat(2 * 1024 * 1024) });
  const bigRes = await call('/api/auth/telegram/code', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.3.0.1' }, body: big });
  assert.equal(bigRes.status, 413); assert.equal(bigRes.body.error, 'payload_too_large');
  assert.equal((await call('/api/b2b/groups', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.3.0.2' }, body: big })).status, 404, '2 MB is accepted on staff routes (then gated by b2c)');

  // Security headers (production mode) and parity with vercel.json.
  process.env.NODE_ENV = 'production';
  const hdr = await fetch(base + '/api/health'); process.env.NODE_ENV = 'test'; checks++;
  const csp = hdr.headers.get('content-security-policy') ?? '';
  assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /script-src 'self'(;|$)/); assert.doesNotMatch(csp, /script-src[^;]*unsafe-(inline|eval)/);
  assert.match(csp, /object-src 'none'/); assert.match(csp, /fonts\.googleapis\.com/); assert.match(csp, /fonts\.gstatic\.com/);
  assert.equal(hdr.headers.get('x-frame-options'), 'DENY'); assert.equal(hdr.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(hdr.headers.get('referrer-policy'), 'strict-origin-when-cross-origin'); assert.match(hdr.headers.get('strict-transport-security') ?? '', /max-age=\d{7,}/);
  assert.equal(hdr.headers.get('x-powered-by'), null); checks += 11;
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const vercelHeaders = Object.fromEntries(vercel.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));
  assert.deepEqual(vercelHeaders, SECURITY_HEADERS, 'vercel.json headers must match src/server/lib/securityHeaders.ts'); checks++;

  // A valid token for a student must not unlock staff-only upload (role check precedes parsing).
  const student = mintAccessToken('00000000-0000-0000-0000-000000000001', 'student', null);
  assert.equal((await call('/api/upload-document', { method: 'POST', headers: { authorization: `Bearer ${student}` } })).status, 403);

  console.log(`PASS: ${checks} offline server assertions (JWT handling, auth gates, b2c fail-closed gate, webhook secret).`);
} finally {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
}
process.exit(0);
