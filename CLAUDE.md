# AfyaPulse — project brief for Claude Code

## What this is
AfyaPulse is an AI-powered chronic-care patient engagement platform. It calls enrolled
patients every week (hypertension and diabetes for the MVP), asks structured check-in
questions, and sends structured results and alerts to their hospital.

## Hard safety rules (never break these)
- The AI must NEVER diagnose, and NEVER start, stop or change medication or doses.
- Risk/priority is decided ONLY by the deterministic risk engine (`src/lib/risk/engine.ts`).
  The LLM only extracts facts into a strict zod schema (`src/lib/risk/schema.ts`).
  The schema rejects unknown enum values and extra fields, so the model can't set severity.
- Any reported symptom or urgent phrase escalates to a human healthcare worker.
- A voice profile can't be approved without a consent record.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.

## Stack
- Next.js (App Router) + TypeScript (strict) + Tailwind + shadcn/ui
- Supabase: Postgres, Auth, Row Level Security, Edge Functions, cron
- Vercel (hosting), Brevo (email)
- Tests: vitest. Validation: zod.
- Telephony and speech sit behind `TelephonyProvider` and `SpeechProvider` interfaces
  (`src/lib/telephony/types.ts`). `VOICE_PROVIDER_MODE=mock` for all local dev; `live` later.

## Domain
- Languages: English and Kinyarwanda at launch, stored in the DB (not hard-coded) so more can be added.
- Conditions: hypertension, diabetes (seeded in the DB).
- Roles:
  - super admin: sees everything
  - hospital admin: sees only their own hospital
  - healthcare worker: sees only patients assigned to them
  - patients: phone calls only in the MVP (no patient login)

## Database (supabase/migrations)
- `0001_schema.sql`: 23 tables (organizations, hospitals, patients, medications,
  appointments, calls, alerts, consents, audit logs, etc.) with constraints, indexes,
  `updated_at` triggers, and seeds for languages and conditions.
- `0002_rls.sql`: RLS on every table plus a `can_access_patient()` helper.
- Integrity rules built into the schema:
  - only one active call per patient (unique index)
  - `cycle_key` + attempt number blocks duplicate weekly calls
  - unique webhook event IDs make repeated webhooks harmless
  - unique `(call_id, alert_type)` stops duplicate alerts

## Status
- DONE (Slice 1, Dec 2026, rebuilt from scratch in this repo): schema + RLS migrations,
  provider interfaces + mock providers, deterministic risk engine, zod extraction schema,
  12 passing unit tests, `.env.example`.
- VERIFIED: migrations apply with `supabase db reset`; `npm run db:test` runs 40 pgTAP
  tests (`supabase/tests/`) proving RLS across two hospitals / three workers and the
  integrity rules below.
- DONE (Slice 2, Dec 2026): Next.js 16 app (App Router, TS strict, Tailwind v4, shadcn/ui
  components copied into `src/components/ui`), Supabase auth (email + password, no public
  sign-up), role-protected routes `/admin`, `/hospital`, `/worker` enforced in `src/proxy.ts`
  (Next 16's renamed middleware) AND in each area's layout via `requireRole()`. Basic
  dashboards per role. Local demo accounts in `supabase/seed.sql`. Playwright e2e in `e2e/`.
- NOT BUILT: full dashboards (patient enrolment, alert triage), weekly call scheduler,
  mock call engine, LLM extraction, notifications (Brevo).
- Plan: 24 phases total, built in small verified slices.

## How to work in this repo
- Build one slice at a time. After every slice: run `npm run typecheck`, `npm run lint`,
  `npx vitest run`, and (for DB changes) `npm run db:reset` + `npm run db:test`.
  For UI/auth changes also `npm run test:e2e`. Fix all errors before moving on.
- TypeScript is pinned to 6.0.x because typescript-eslint does not support TS 7 yet.
- RLS must be tested with at least two hospitals and two workers: a worker must not see
  another worker's patients; a hospital admin must not see another hospital.
- Keep secrets in `.env.local` (git-ignored). Update `.env.example` when adding a variable.
- Commit after each verified slice with a clear message.
- The developer is on Windows (PowerShell, sometimes WSL2) and prefers explicit,
  command-by-command explanations of what each command does.
