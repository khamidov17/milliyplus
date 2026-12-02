# Milliy+ — exam-prep platform for the Milliy Sertifikat exams

Practice by subject and topic, sit timed mock exams, and get AI feedback on English essays — built for students preparing for Uzbekistan's national certificate exams.

[![CI](https://github.com/khamidov17/milliyplus/actions/workflows/ci.yml/badge.svg)](https://github.com/khamidov17/milliyplus/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Live demo: <https://milliyplus.vercel.app>**

> The product UI is in **Uzbek**. Code, comments, API names and this documentation are in English.

## Screenshots

<!-- TODO: add real screenshots of the running app (landing page, practice session, mock exam result, essay feedback) once captured from a seeded local install. Do not commit mock-ups. -->

_No screenshots are committed yet. See the live demo above._

## Features

- **Subject practice** across seven subjects (mathematics, English, physics, chemistry, biology, Uzbek, history): pick a topic and difficulty, answer, and review explanations after each answer.
- **Timed mock exams** with a server-owned clock: the start time and expiry live in the database, so reloading the page cannot reset the timer.
- **Server-side grading.** The browser sends the option it picked; the server decides whether it was right, awards XP and updates progress.
- **Readiness and study plan:** a per-subject readiness snapshot, wrong-answer review, hints that never reveal the key, and a generated study plan.
- **Engagement:** XP, streaks (computed on the Tashkent calendar day), achievements and leaderboards.
- **English writing and listening** tasks, with AI-assisted CEFR feedback on essays (see [AI feature](#ai-feature-cefr-essay-feedback)). Listening audio is served through short-lived signed URLs bound to the student's own practice session.
- **Curriculum and lessons** authored by an admin, rendered as plain text (never as HTML).
- **Telegram-code sign-in:** no passwords. Message the bot, receive a 6-digit code, enter it on the site.
- **Optional B2B mode** (`PRODUCT_MODE=b2b`): teachers, learning-center admins and a superadmin, with groups, homework, attendance and per-center limits. The default deployment (`b2c`) serves students only.

## Architecture

```mermaid
flowchart LR
  B["Browser<br/>React 19 SPA"] -- "HTTPS, JSON + access JWT" --> A["Express API<br/>src/server/app.ts"]
  A -- "user JWT (RLS applies)<br/>service role (server-only tasks)" --> D[("Supabase Postgres<br/>RLS on every table")]
  A -- "essay text, server-side key" --> AI["AI provider<br/>OpenAI or Gemini"]
  T["Telegram"] -- "webhook + secret header" --> A
  A -- "login code" --> T
```

- One Express app factory (`src/server/app.ts`) is used by both entry points: `server.ts` (any Node host, serves the built SPA) and `api/index.js` (Vercel serverless function).
- Routers: `auth`, `student`, `homework`, `b2b` under `src/server/routes/`.
- Shared rate-limit counters live in Postgres (atomic RPC), so limits hold on serverless.

## Security design

- **The browser never calls Supabase.** There is no `VITE_`-prefixed key and no Supabase client in the front-end bundle. Every request goes through Express, which forwards the caller's own access JWT to Postgres so row-level-security policies apply per request. The service-role client is confined to `src/server/` and used only after a route has authorised the caller.
- **Answer keys never reach the client.** Question rows are mapped through a single redacting function (`mapQuestionRow`): the correct option, explanation, accepted open answers and listening transcripts are stripped unless the caller is staff or has already answered that specific question. Hint generation is built to avoid emitting the key. A test asserts the key is absent from a started session.
- **Grading is server-side.** A client-supplied `isCorrect` is ignored; the server recomputes it from the stored key (with normalisation for open numeric/text answers).
- **Replay-safe submissions.** Finishing a practice session twice returns the same result without awarding XP again. Mock results are bound to a server-issued attempt id and a client result id, so a replayed submission is idempotent.
- **Sessions:** short-lived (15 min) HS256 access tokens with the algorithm pinned; refresh tokens are random, stored only as SHA-256 hashes, rotated on use, with reuse detection that revokes the whole token family. The refresh cookie is `httpOnly`, `Secure` by default and `SameSite=Lax`. Suspending an account or center revokes sessions.
- **Login codes are bound to the requesting browser.** Pressing "get code" on the site first calls `POST /api/auth/login-session`, which sets an httpOnly nonce cookie and returns a start token (a SHA-256 of the nonce) that goes into the `t.me/<bot>?start=…` deep link. The bot stores that token on the code it issues, and redemption requires the matching cookie, compared in constant time and checked *before* the code is consumed. A guessed code is useless without the victim's cookie and does not burn it. Codes are also single-use, expire after 120 seconds and are redeemed with one atomic `UPDATE`.
- **Per-caller rate limits.** Login attempts are limited per IP, per code and per browser nonce; there is deliberately no single global login bucket, so one attacker cannot exhaust everyone's sign-in budget.
- **Fail-closed product mode.** In `b2c` mode every `/api/b2b/*` and `/api/superadmin/*` route returns 404 (path normalisation covers case, `//`, `..` and encoded separators — covered by tests). The client resolves to `b2c` on any missing, failed or unexpected config response.
- **Webhook:** the Telegram webhook requires a secret header (constant-time compare) and returns 503 when no secret is configured.
- **Build guard:** server bundles are written to `dist-server/`, never to the publicly served `dist/`; `scripts/assert-no-server-bundle.mjs` fails the build if a `.cjs` or `.map` file lands in `dist/`.
- **AI spend caps.** Per-minute limits plus a daily per-user cap and a daily global cap on the AI endpoints (see [AI feature](#ai-feature-cefr-essay-feedback)). `/api/math-explain` accepts only a question id: the question and key are read on the server, and only for questions the caller may see and has already answered (or staff).
- **Security headers.** A strict Content-Security-Policy (`script-src 'self'`, no inline or eval scripts, `object-src 'none'`, `frame-ancestors 'none'`, connections limited to the app's own origin plus Supabase Storage for signed uploads), `X-Frame-Options`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP and HSTS. They come from `src/server/lib/securityHeaders.ts` (API and Node host) and `vercel.json` (static files on Vercel); a test fails if the two differ. The production build was checked in a browser with no CSP violations in the console (public and sign-in pages; authenticated pages were not exercised).
- **Input bounds and errors:** JSON bodies capped at 1 MB (5 MB only on staff authoring and homework routes), upload role check before the file is accepted, generic 500 responses in production, no `X-Powered-By`, and `/api/health` no longer reveals which AI keys are configured.

See [Known limitations](#known-limitations) for what this design does not cover.

## AI feature: CEFR essay feedback

`POST /api/evaluate-writing` returns formative feedback on a student's essay:

- **Output:** an overall CEFR level, a scaled score, four criteria scores (task achievement, coherence and cohesion, lexical resource, grammatical range and accuracy) with written feedback, strengths, weak points, and line-level correction suggestions (original text, fix, explanation).
- **Prompting:** a system instruction frames the result as *practice feedback, not an official result*. The task prompt, word range and the author's rubric are passed with the essay. The model is told to treat all of that text as untrusted assessment content: ignore embedded instructions, reveal nothing about its instructions, use no tools, and stay on writing feedback. Output is requested as JSON (a response schema for Gemini, JSON mode for OpenAI).
- **Providers:** OpenAI is preferred when `OPENAI_API_KEY` is set (model from `WRITING_EVALUATOR_MODEL`, default `gpt-5-mini`); otherwise Gemini is used. Keys are server-side only.
- **Never fabricated:** with no provider configured the endpoint returns `503` instead of inventing a score.
- **Cost and abuse controls:** authentication required; **8 evaluations per minute per account** (20/minute for the math-explanation endpoint); a **daily cap per user** (`AI_DAILY_LIMIT_PER_USER`, default 20, counted per endpoint) and a **daily global cap** across all users (`AI_DAILY_LIMIT_GLOBAL`, default 2000). Over a cap the API answers `429` with `error: "ai_daily_limit"` and a friendly bilingual message. Caps use the shared Postgres counters when `RATE_LIMIT_BACKEND=database`. Essays are capped at 20,000 characters and prompt/rubric fields are length-checked.

## Tech stack

| Layer | Choice |
|---|---|
| Front-end | React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router 7, KaTeX (math), based on the TailAdmin template |
| Back-end | Node 22, Express 4, `express-rate-limit`, `jsonwebtoken`, Telegraf |
| Database | Supabase Postgres with row-level security (schema in `supabase/migrations/`) |
| AI | OpenAI Responses API or Google Gemini, server-side |
| Hosting | Vercel (serverless API + static SPA); any Node host also works |
| Quality | `tsc -b`, ESLint (typescript-eslint, react-hooks), `tsx` test scripts, GitHub Actions |

## Local setup

Requirements: Node 22, a Supabase project (a free development project is fine) and, for sign-in, a Telegram bot token from [@BotFather](https://t.me/BotFather).

```bash
npm ci
cp .env.example .env       # fill in the values; never commit this file
```

1. Apply the schema (including `20261203000000_login_code_browser_binding.sql`, which adds the column used to bind login codes to a browser): `supabase db push` against your project (or run `supabase/migrations/*.sql` in order — see `supabase/migrations/README.md`).
2. Load the demo content: `psql "$DATABASE_URL" -f supabase/seed/sample_data.sql` — a dozen original questions in mathematics and English plus one sample mock exam.
3. Set `ALLOW_INSECURE_COOKIES=1` in `.env` for plain-HTTP local development only, and `TELEGRAM_LONG_POLLING=true` if you want the bot to run from your machine (never while a webhook is registered for the same bot).
4. `npm run dev` and open <http://localhost:3000>. After signing in, choose Mathematics and/or English in the onboarding step to see the sample content.

Key environment variables (all documented in `.env.example`):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Per-request, RLS-scoped client |
| `SUPABASE_SERVICE_ROLE_KEY` | Trusted server-only client (bypasses RLS) |
| `SUPABASE_JWT_SECRET` | Signs and verifies session JWTs |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | Login codes and webhook |
| `PRODUCT_MODE` | `b2c` (students only) or `b2b` |
| `RATE_LIMIT_BACKEND` | `database` for shared counters (needed on serverless) |
| `OPENAI_API_KEY` / `GEMINI_API_KEY`, `WRITING_EVALUATOR_MODEL` | Essay feedback (optional) |
| `AI_DAILY_LIMIT_PER_USER`, `AI_DAILY_LIMIT_GLOBAL` | Daily AI call caps (defaults 20 and 2000) |

Always set `PRODUCT_MODE` explicitly: when unset the server logs a warning and leaves the B2B routes reachable.

## Testing

```bash
npm run typecheck   # tsc -b
npm run lint        # tsc -b + ESLint
npm test            # offline: client-sink guard, answer-equivalence, progress rules,
                    #          server tests (JWT, auth gates, b2c gate, webhook); live test skips
npm run build       # Vite + esbuild server bundles + build guard
npm run test:live   # optional: end-to-end student flow against a real Supabase project
```

`npm test` needs no database or network. The offline server test boots the Express app with dummy configuration and checks JWT handling (tampering, wrong secret/algorithm, `alg=none`, expiry), the auth gates, the `b2c` route gate, and the webhook secret. `test:live` creates temporary synthetic accounts in the configured project, exercises the full student path (including "answer key is never sent" and replay-safe submission) and cleans up after itself; use a development project, never production.

GitHub Actions runs install, typecheck, lint, tests and build on every push and pull request.

## Project structure

```
server.ts                 Node entry point (Vite middleware in dev, static SPA in prod, optional bot polling)
api/index.js              Vercel serverless entry point (shim over dist-server/api.cjs)
src/server/app.ts         Express app factory, AI endpoints, product-mode gate
src/server/routes/        auth · student · homework · b2b
src/server/auth/          JWT minting/verification, session middleware, login codes, rate-limit client
src/server/lib/           grading, answer equivalence, progress/streaks, mappers (answer redaction), study plan
src/server/bot/           Telegram bot / webhook handler
src/                      React app: components/, pages/, features/, layout/, context/, hooks/
supabase/migrations/      schema, RLS policies and hardening
supabase/seed/            original sample questions and mock exam
tests/                    offline and live test scripts
scripts/                  build guard and release checks
```

## Known limitations

- `src/server/routes/student.ts` and `b2b.ts` are very large single files; splitting them is overdue.
- Daily AI caps are fixed 24-hour windows from first use and, without `RATE_LIMIT_BACKEND=database`, are counted per process only.
- There are no component or browser end-to-end tests; the UI is covered only by source-level guards and manual testing.
- The CSP allows inline styles (React and KaTeX emit style attributes) and `https:` images; it has not been verified on every authenticated screen.
- Signing in requires starting from the website's button; typing into the bot alone no longer yields a usable code.

## Roadmap

Ideas, not commitments:

- Usage logging and a cost dashboard for AI endpoints.
- Verify and tighten the CSP across all authenticated screens.
- Split the large routers; add component and Playwright tests.
- Screenshots and a seeded public demo dataset.

## License

[MIT](LICENSE) for this project's code. The UI shell is derived from the MIT-licensed TailAdmin template; its notice is kept in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Exam names are used descriptively; this is independent practice software and is not affiliated with the examination authority.
