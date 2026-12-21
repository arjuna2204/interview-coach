# AI Interview Coach

Mock interviews for finance and analytics roles. An interviewer model asks one question at a time; a **separate** grader scores each answer against anchored rubrics; a grounded rewriter improves the answer using only facts the candidate has actually provided.

Served at `iamarjunagarwal.com/interview-coach`. Status: **Phase 0 (foundation)**. See `DECISIONS.md` for the choices made so far.

## Stack

Next.js 16 (App Router, TypeScript) · Supabase (Postgres, Auth, RLS) · Anthropic API · Vercel · Vitest · Playwright

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in the values (see below)
npm run dev                  # http://localhost:3000/interview-coach
```

### Environment variables

All are listed in `.env.example`. `NEXT_PUBLIC_*` values reach the browser; everything else is server-only and validated by `lib/env.ts`.

| Variable | Where it's used |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase clients (RLS applies) |
| `SUPABASE_SECRET_KEY` | Server-only admin client: demo rows, traces, quotas, cleanup |
| `LLM_MODE` | `live` (Anthropic) or `mock` (fixtures; tests and CI) |
| `ANTHROPIC_API_KEY` | Required when `LLM_MODE=live` |
| `MODEL_INTERVIEWER`, `MODEL_GRADER`, `MODEL_FAST` | Model routing (defaults: Sonnet 5.5, Opus 5.5, Haiku 5.5) |
| `OWNER_EMAILS` | Comma-separated owner emails for personal mode. Also add them to `public.allowed_emails`. |
| `PERSONAL_MONTHLY_CAP_USD` | Safety-net monthly cap for personal mode |
| `DEMO_SESSION_SECRET`, `IP_HASH_SALT`, `CRON_SECRET`, `PREP_PACK_HOOK_TOKEN` | Signing, hashing and endpoint auth. Generate with `openssl rand -base64 48`. |
| `SEC_USER_AGENT` | SEC EDGAR requests (Phase 3) |

The demo daily spend cap lives in the database: `public.app_settings` key `demo_daily_cap_usd` (default `2`).

### Database

Migrations are in `supabase/migrations/`. Apply them with the Supabase CLI (`npx supabase db push`) or the Supabase MCP. Never edit the schema in the dashboard. `supabase/tests/rls_smoke.sql` checks the RLS rules (it rolls back after running).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run lint` / `npm run typecheck` | ESLint / route typegen + `tsc` |
| `npm test` | Unit + integration tests (Vitest, mock LLM) |
| `npm run test:e2e` | Playwright, desktop + mobile, against a production build in mock mode |
| `npm run secrets:scan` | Secret scan of tracked files (`-- --bundle` after a build also scans client JS) |
| `npm run eval` | AI eval harness (Phase 2) |

## Personal mode (Phase 1)

1. Sign in at `/interview-coach/login` with an allowlisted email.
2. **Resume:** upload a PDF/DOCX/TXT or paste text. Contact details are stripped first. The app pulls out facts and drafts STAR stories marked *unverified*.
3. **Stories:** fill the `[ADD …]` gaps with what really happened and confirm each story. Only confirmed stories are used in rewrites.
4. **Add job:** paste a job description or a public link.
5. **Job page:** generate questions (type, count, difficulty), tick the ones to practise, pick an interviewer persona, and start.
6. **Interview:** answer in the text box (Ctrl/⌘+Enter to send). The interviewer may ask up to two follow-ups per question. No scores are shown during the interview.
7. **Feedback:** a separate grader scores each answer against the rubric, quoting your words, with one main fix and a rewrite that uses only your facts. Missing details show up as highlighted `[ADD …]` placeholders.

## Layout

```
app/                 pages and route handlers (basePath /interview-coach)
lib/llm/             client.ts (the only way to call a model), transports, pricing, budgets, prompts/
lib/supabase/        user (RLS) and admin clients
lib/auth/            allowlist and requireOwner()
proxy.ts             session refresh + owner gate for /app and /admin
supabase/            migrations and SQL tests
tests/               unit, integration, e2e
evals/               eval datasets, runners, reports (Phase 2)
docs/                architecture, evals log, case study
```
