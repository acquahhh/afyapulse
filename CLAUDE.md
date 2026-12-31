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
- DONE (Slice 3, Dec 2026): automated weekly check-in calls, end to end in mock mode.
  - The SYSTEM calls patients (staff never place calls). Questions: medicine adherence,
    medicine supply + why it is hard to get, will they attend the next appointment + what
    might stop them, an open spoken answer, callback request. Stored in `question_templates`
    (en + rw; rw rows have `needs_review = true` until a native speaker checks them).
  - Keypad (DTMF) answers map to facts without AI. Only the open spoken answer goes to the
    LLM (`VoiceAnswerExtractor`, mock = keywords). `src/lib/calls/urgent.ts` is a
    deterministic urgent-phrase net that runs regardless of the LLM.
  - `src/lib/calls/script.ts`: pure call-script state machine (reusable for live webhooks).
  - `src/lib/calls/engine.ts`: runCall / runDueCalls. DB functions in `0003_call_flow.sql`:
    `enqueue_due_calls` (consent-gated, once per ISO week, retries), `claim_due_calls`,
    `record_call_result` (atomic; routes alerts to the patient's worker). Service role only.
  - Calls are recorded only with a `call_recording` consent.
  - Triggers: `POST/GET /api/cron/calls` (Bearer CRON_SECRET) and `npm run calls:run [-- --now]`.
  - Worker/hospital dashboards show open alerts; `/worker|hospital/patients/[id]` shows calls.
- DONE (Slice 4, Dec 2026): alert triage. `triage_call_alerts(call_id, action, note)` in
  `0004_alert_triage.sql` (security definer, checks `can_access_patient`): acknowledge
  (open -> acknowledged), resolve / dismiss (note required). Writes alert_notes + audit_logs
  in the same transaction. Staff can no longer UPDATE alerts directly. UI: triage form and
  notes history per call on the patient page; dashboards list open + acknowledged alerts.
  `npm run test:e2e` RESETS the local DB first (e2e/global-setup.ts).
- DONE (Slice 5, Dec 2026): patient enrolment. `0005_enrolment.sql`: `enroll_patient(jsonb)`
  (hospital admin -> always own hospital; requires call consent + >=1 condition; creates
  patient, conditions, assignment, consents, weekly schedule, appointment, audit entry),
  `reassign_patient` (admins; open alerts follow), `withdraw_consent` (any staff with access;
  withdrawing call consent cancels scheduled calls). Phone input normalised to E.164 with
  Rwanda default (`src/lib/patients/phone.ts`). UI: `/hospital/patients/new` and a
  "Care settings" panel on the patient page.
- DONE: Claude extractor `src/lib/ai/claude.ts` (AI_PROVIDER=anthropic; model from
  ANTHROPIC_MODEL, default claude-haiku-5-5 = cheapest, chosen by the developer; structured
  outputs via zod; effort low; no server-side fallbacks on Haiku; transcript only, no
  identifiers; refusal -> manual review). `npm run ai:try`.
  The API is billed separately from a Claude Pro subscription. Mock stays the default.
- DONE (Slice 6, Dec 2026): staff management. `0006_staff.sql`: audit trigger on profiles,
  no deactivating a worker who still has patients or yourself, only super admin changes
  role/hospital/email, `staff_overview` view (security_invoker). `src/lib/staff/actions.ts`:
  login created with the service role, profile inserted AS THE CALLER (RLS decides; login
  deleted if refused), one-time temp password shown to the admin, deactivation also bans the
  login, super admin adds hospitals. Pages: `/hospital/staff`, `/admin/staff`, `/account`
  (change password, current password required).
- DONE (Slice 7, Dec 2026): live calls via Africa's Talking, webhook driven
  (VOICE_PROVIDER_MODE=live). `src/lib/telephony/africastalking/` (client: POST
  voice[.sandbox].africastalking.com/call; XML: GetDigits/Record/Play/Say/Redirect, escaped;
  callback parsing is lenient - field names NOT yet verified against live AT callbacks).
  `src/lib/calls/live.ts`: startLiveCalls (won't dial if a non-English prompt has no
  `audio_url` -> cancelled + manual_review), handleVoiceCallback (script state in
  `calls.script_state`, `step` query param makes repeated webhooks harmless, hang-up mid-call
  -> manual_review). Webhook `/api/voice/africastalking?token=AT_CALLBACK_TOKEN` (AT does not
  sign callbacks). Spoken answer only with call_recording consent; otherwise keypad
  `new_problem` question. Recorded answers without transcript -> manual_review.
  `0007_live_voice.sql`. Unverified: AT sandbox voice availability and Rwanda coverage.
- DONE (Slice 8, Dec 2026): prompt recordings. `0008_prompt_recordings.sql`: private storage
  bucket `prompt-audio` (super admin only, mp3/wav, 5 MB), `question_templates.audio_path`,
  audit trigger on script changes. `/admin/recordings`: edit wording, mark checked, upload /
  replace / remove recordings, per-language "ready for live calls". Recordings are served
  publicly (no personal data) at `/api/audio/<lang>/<key>`; the call engine turns
  `audio_path` into `${PUBLIC_BASE_URL}/api/audio/...` (https only), so Kinyarwanda calls
  become possible once every question is recorded.
- DONE (Slice 9, Dec 2026, merged from close-live-call-gaps; verified 11 Dec: typecheck, lint,
  81 unit, 119 pgTAP, 35 e2e all pass): (1) live calls go through `TelephonyProvider`
  (`src/lib/telephony/africastalking/provider.ts`, `getTelephonyProvider()` in
  `src/lib/calls/providers.ts`); the voice webhook still uses AT XML directly. (2) Schedule:
  `.github/workflows/check-in-calls.yml` calls `/api/cron/calls` every 15 min (Vercel Hobby cron
  is once a day only); secrets AFYAPULSE_URL + CRON_SECRET; prints only the HTTP status.
  (3) Speech-to-text behind `SpeechProvider`: `SPEECH_PROVIDER=none` (default) | `http`
  (`src/lib/telephony/http-speech.ts`); runs after the call ends (`src/lib/calls/transcribe.ts`),
  only for `STT_LANGUAGES` (default en), ignores confidence < `STT_MIN_CONFIDENCE` (0.6); any
  failure keeps the recording for manual review.
- DONE (design, Dec 2026, branch design/quiet-clinical): "Quiet clinical" restyle. Logo in
  `public/brand/`, `src/app/icon.png`, `src/app/apple-icon.png`; theme in `src/app/globals.css`
  (navy/teal from the logo, IBM Plex via next/font). Sidebar shell, sign-in, dashboards (KPI strip,
  "Needs you today", patient list with a last-8-weeks call strip from `src/lib/calls/history.ts`),
  patient call screen. Keep existing data-testids and link/button names: e2e tests use them.
- DONE (Slice 10, Dec 2026): Twilio as a second live provider for testing (pilot stays Africa's
  Talking). `VOICE_PROVIDER=africastalking|twilio`. `src/lib/telephony/twilio/` (client: POST
  /2010-04-01/Accounts/{sid}/Calls.json with Url + StatusCallback per call; TwiML builder;
  X-Twilio-Signature check, verified against Twilio's official npm package and its documented
  example). `src/lib/calls/live.ts` is provider-neutral through `VoiceDialect` (AFRICAS_TALKING /
  TWILIO: XML format, webhook URL, unanswered-status mapping); calls rows store the provider.
  Webhook `/api/voice/twilio` signs over `${PUBLIC_BASE_URL}` + path + query, so PUBLIC_BASE_URL
  must be the exact public address. Verified: 95 unit, 119 pgTAP, 37 e2e (incl. signed Twilio flow).
- NOT BUILT: invite emails (Brevo), editing patient details/medications, notifications (Brevo),
  a speech-to-text server (the app only calls one).
- Provider decisions: telephony = Africa's Talking for the pilot, Twilio for testing now; LLM = Claude
  behind `VoiceAnswerExtractor`; Kinyarwanda speech must be tested on real recordings first.
  MVP uses pre-recorded prompts + keypad answers. Do NOT use Tavily (web search; privacy).
- Auth: public sign-up DISABLED (`supabase/config.jsonc` enable_signup=false, min password 10);
  staff are created only by admins (service-role admin API). Cloud setup steps in README;
  `npm run admin:create` makes the first super admin on an empty project.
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
