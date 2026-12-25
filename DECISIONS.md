# Decisions

Choices made where the build prompt left room. Newest at the bottom. Each entry: what, why, and what would change it.

## D-001 · Separate repo and Vercel project, served at `/interview-coach` (2026-12-20)

**Decision.** The coach is its own Next.js app with `basePath: "/interview-coach"`. The portfolio site at `iamarjunagarwal.com` will forward `/interview-coach/:path*` to this project with a rewrite (Vercel multi-zone).

**Why.** Deploys, env vars and the Supabase project stay isolated from the portfolio site. The app's own routes are simple (`/`, `/demo`, `/app/...`, `/api/...`), and `basePath` adds the prefix everywhere, including API routes (`/interview-coach/api/...`).

**Owner's call:** subpath `/interview-coach`, new repo.

## D-002 · Next.js 16 defaults, with Cache Components off (2026-12-20)

**Decision.** Next 16.5 App Router, TypeScript, Tailwind 4, ESLint. `cacheComponents` and `partialPrefetching` from the scaffold are turned off. Route protection uses `proxy.ts` (the Next 16 name for middleware).

**Why.** Almost every page here is per-user and dynamic. Cache Components would mean wrapping cookie reads in Suspense boundaries for little gain. Revisit for the landing page in Phase 4 if Lighthouse needs it (the landing page is already static).

## D-003 · New Supabase project `interview-coach` (us-east-1) (2026-12-20)

**Decision.** New project, free tier. Schema lives in `supabase/migrations/` and is applied with migrations only, never dashboard edits.

**Owner's call:** new project.

## D-004 · Ownership via `profiles`, demo rows reachable only by the server (2026-12-20)

**Decision.** Every data table has `profile_id → profiles(id) on delete cascade`. A profile is either `personal` (tied to an allowlisted auth user) or `demo` (no auth user).

- RLS: an authenticated user can touch rows only where `profile_id in private.my_profile_ids()`, which also requires the email to be in `public.allowed_emails`.
- Demo profiles have no auth user, so RLS never exposes them. Demo routes use the service-role client, scoped by a demo profile id stored in a signed, httpOnly cookie (built in Phase 4).
- Ops tables (`llm_traces`, `demo_quota`, `demo_daily_spend`, `app_settings`, `allowed_emails`, `company_research_cache`) have RLS on, no policies, and grants revoked from `anon`/`authenticated`: service role only.
- 24h cleanup is one call: `cleanup_demo_data()` deletes old demo profiles and everything cascades.

**Why not Supabase anonymous sign-ins for the demo?** It would let demo visitors hold a JWT and query tables directly from the browser. Keeping demo access server-side means the browser never talks to the DB in demo mode, and quotas and spend caps can't be bypassed.

**Spec deviation.** The spec's column name `user_id` became `profile_id`, since demo rows have no user. `token_cost` on `sessions` is split into `input_tokens`/`output_tokens`. Added `sessions.state`, `sessions.interview_type`, `sessions.persona`, `grades.prompt_version`, `fit_gaps.evidence_fact_ids`, `fit_gaps.risk_note`, and the cache/ops tables above.

**Verified.** `supabase/tests/rls_smoke.sql`: an owner sees only their rows; a signed-in non-allowlisted user and anon see nothing; an owner can't write a demo row or read traces.

## D-005 · RLS helpers in a `private` schema (2026-12-20)

**Decision.** `is_allowlisted()` and `my_profile_ids()` are `security definer` functions in schema `private`, which PostgREST doesn't expose. `consume_demo_quota`, `add_demo_spend` and `cleanup_demo_data` stay in `public` (so the server can call them with `rpc()`) but only `service_role` can execute them.

**Why.** The Supabase security advisor flagged the helpers as callable at `/rest/v1/rpc/*`. This was the advisor's recommended fix.

## D-006 · Owner sign-in: magic link, double allowlist (2026-12-20)

**Decision.** Email magic link (Supabase OTP). The server action sends a link only if the email is in `OWNER_EMAILS`, and gives the same reply either way so the allowlist can't be probed. `proxy.ts` and `requireOwner()` both check `OWNER_EMAILS`; RLS checks `public.allowed_emails`.

**Known gap.** Someone could call Supabase's auth API directly with the publishable key and create an auth user. That user gets no profile (the signup trigger only creates profiles for allowlisted emails), so RLS gives them nothing. To close it fully, turn off "Allow new users to sign up" in Supabase Auth settings **after** the owner account exists.

## D-007 · Model routing and API usage (2026-12-20)

**Decision.** Defaults (env-configurable): interviewer and question generation `claude-sonnet-5-5`; grader and rewriter `claude-opus-5-5`; parsing and summaries `claude-haiku-5-5`. Checked against the current model list on 2026-12-20.

- Structured outputs use the API's JSON-schema output format (`output_config.format`, schema from Zod via the SDK helper). The client re-validates with Zod regardless, then retries once with the errors, then fails with `LLMError("schema_invalid")`.
- Forced `tool_choice` isn't supported on Opus 5.5 / Sonnet 5.5, so tools aren't used for structured output.
- Opus 5.5 and Sonnet 5.5 calls go through the beta endpoint with server-side refusal fallbacks (`fallbacks: "default"`), so a safety-classifier false positive on, say, a credit-risk question gets retried on a fallback model instead of failing. A final `refusal` surfaces as `LLMError("refusal")`.
- Effort is set per call. Opus 5.5 defaults to `medium`; the grader will set `high` explicitly in Phase 1.
- Prompt caching: system blocks can be marked `cache: true` (rubric, resume, research brief go first).

## D-008 · Budgets (2026-12-20)

**Decision.**
- **Demo daily cap:** $2/day (owner's call), stored in `app_settings.demo_daily_cap_usd`, checked before every demo call. If the cap or today's spend can't be read, the demo is treated as over the cap (fails closed).
- **Per-IP demo quota:** 3 sessions/day, 3 questions/session (in `app_settings`, enforced in Phase 4).
- **Personal monthly cap:** $50 (`PERSONAL_MONTHLY_CAP_USD`), a safety net only. If the DB can't be read it fails open, so a DB hiccup doesn't lock the owner out.
- **Session budget:** callers pass `ctx.sessionBudget`; the client refuses calls once it's spent.

## D-009 · Tests never call a real model (2026-12-20)

**Decision.** `LLM_MODE=mock` swaps in `MockTransport` (scripted replies per call type, queued replies for retry/failure cases). CI sets mock mode and placeholder Supabase values. Real calls happen only in `npm run eval` (Phase 2).

## D-010 · Secret scanning with a local script (2026-12-20)

**Decision.** `scripts/scan-secrets.mjs` checks tracked files for key patterns (Anthropic, Supabase secret / service_role JWT, private keys, GitHub, AWS) and, after a build, checks `.next/static` for those patterns and for server-only env var names. Runs in CI. No third-party action, so nothing needs a license or extra token.

## D-011 · Interviewer = controller call + voice call (2026-12-20)

**Decision.** Each interviewer turn is two calls. A small structured call on the fast tier (`interviewer_decision.v1`) judges the reply: follow up, move on, or redirect (asked for the answer, a score, or tried to change the interviewer's instructions). A streamed call on the interviewer tier (`interviewer_voice.v1`) says the words, in persona.

- The state machine (`lib/core/interview/machine.ts`) applies the decision and enforces every cap in code: max questions (6), follow-ups per question (2), redirects per question (2), and a hard stop at 30 candidate turns. The model can suggest a follow-up; it can't take one past the cap.
- If the controller call fails twice, the interview moves to the next question rather than erroring. Budget errors still surface.
- The controller is skipped when no follow-ups or redirects are left.
- **Why:** the voice prompt stays simple (say this, in character, never score), the decision is testable JSON, and a manipulative answer can't talk the model into an endless loop.

## D-012 · Grading happens at the end of the session (2026-12-20)

**Decision.** No grading during the interview. When the session ends (naturally or via "End interview"), the review page calls `/api/session/[id]/finish`, which grades each answered question (the whole exchange, follow-ups included) and then writes a grounded rewrite, two questions at a time.

- The grade is stored on the last candidate turn for that question. `scores_json` holds per-criterion scores plus strengths, red flags and `answered_the_question`.
- Finishing is idempotent: graded questions are skipped, so a retry after a failure only redoes what failed. A failed rewrite still saves the grade.
- Competency scores are an EWMA (alpha 0.3) of the overall score per question competency.
- No separate `/api/grade` or `/api/rewrite` routes: nothing needs them yet.

## D-013 · Deterministic grounding guards (2026-12-20)

**Decision.** Prompts tell the model not to invent; code checks it. Each check runs inside the Zod schema (`superRefine`), so a violation triggers the client's normal "retry once with the problem, then fail cleanly" path.

- **Grader:** every `evidence_quote` must appear in the candidate's words (normalised for case, quotes, dashes and whitespace; "..." joins pieces that must appear in order).
- **Rewriter:** every number must appear in the answer, a fact or a confirmed story; anything else must be an `[ADD …]` placeholder. Placeholders listed must match those in the text exactly; fact ids must exist.
- **Story extractor:** same number rule against the facts; every story must cite real fact ids.
- **Resume parser:** fact statements can only contain numbers from the resume.
- Facts and stories reach prompts as short labels (F1, S1) and map back to database ids in code.
- Only confirmed stories feed rewrites. Drafts from the resume start unverified.

## D-014 · Ingestion safety (2026-12-20)

**Decision.**
- Contact details (emails, phones, street addresses, City-ST-ZIP lines, LinkedIn/GitHub/X links) are stripped before the resume is stored or sent to a model. Names stay.
- Uploads: type comes from magic bytes; 5 MB cap; PDFs up to 10 pages; scanned or image-only files get a "paste the text instead" message.
- Job URLs go through `safeFetchText`: http/https on default ports only, no credentials in the URL, internal hostnames refused, and every resolved address checked at connect time inside an undici Agent, so DNS rebinding can't sneak past. A host is refused if any of its addresses is private, loopback, link-local (incl. metadata), CGNAT, multicast, unique-local or IPv4-mapped. Redirects are followed by hand (max 3), each re-checked. 8 s timeout, 2 MB cap. HTML is reduced to text with scripts, styles, comments and hidden elements dropped.

## D-015 · Data access and rate limits (2026-12-20)

**Decision.**
- Services depend on a `Repo` interface. `SupabaseRepo` filters every query by `profile_id` even under RLS, because the same code will run with the service role for demo profiles. `MemoryRepo` backs the tests.
- Owner routes check same-origin on POST, then per-profile fixed-window limits via a `hit_rate_limit` rpc (migration 3). For the owner, the limiter fails open if the rpc errors; the demo (Phase 4) will fail closed.
- Personal sessions carry a $3 per-session budget on top of the monthly cap.

## D-016 · Mock-mode fixtures and the personal-mode e2e test (2026-12-20)

**Decision.** In `LLM_MODE=mock`, `lib/llm/fixtures/default.ts` answers every call type with replies that pass the schemas and guards, so the full flow runs offline (dev without a key, e2e, CI). The integration tests run the whole flow on these fixtures.

A browser e2e test of personal mode needs a signed-in owner. That waits for a test-auth path (a seeded test user on a non-production Supabase branch); until then personal mode is covered by service-level and route-level integration tests.

## D-017 · Prompt fixes from the first live interview (2026-12-26)

**Decision.** A live run with the synthetic candidate showed three problems the mock tests couldn't:
- The interviewer greeted the candidate again before every question. The voice prompt now says where the interview is (`interviewer_voice.v2`).
- Rewrites added unsupported claims that had no number in them, such as a lesson or a later success. The rewriter prompt now forbids these explicitly (`rewriter.v2`). The prompt alone wasn't enough; see D-018.
- Generated questions named competencies in free text, which would split progress tracking. They now use the same fixed list as stories (`question_generator.v2`).

Version strings in traces and grades change with the prompt text; file names stay at `.v1`.

## D-018 · Claim check on every rewrite (2026-12-26)

**Decision.** After each rewrite, a second grader-tier call (`check_claims`, `claim_checker.v1`) compares every sentence with the candidate's answer, facts and confirmed stories. It returns edits, not a new text, and code applies them (`lib/core/claims.ts`). Outside placeholders, an edit may only use words from the sentence it replaces, phrases from the candidate's answer, and a short list of joining words, so the checker can't add claims of its own.

**If it fails**, the rewrite is dropped and the review page says so. The grade is kept. An unchecked rewrite is never shown.

**Verified live** on six rewrites from D-017 plus one fully supported answer: every invented claim noted by hand was caught, the supported answer was left alone, no retries. About $0.01-0.03 and 2-12 s per answer. This is a small sample, and the check is still a model's judgment, so it reduces invented wording rather than ruling it out.
