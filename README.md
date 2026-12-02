# AfyaPulse

AI-assisted weekly check-in calls for patients with hypertension and diabetes.
See `CLAUDE.md` for the project brief and safety rules.

## Run it locally

Needs Node 20+ and Docker Desktop (running).

```bash
npm install
```

```bash
npm run db:start
```

```bash
npm run db:reset
```

Create `.env.local` from `.env.example` and paste the `API_URL` and `ANON_KEY` shown by `npx supabase status`.

```bash
npm run dev
```

Open http://localhost:3000. Demo accounts (local only), password `AfyaPulse-dev-2026`:

| Email | Role |
| --- | --- |
| super@afyapulse.test | Super admin |
| admin1@afyapulse.test | Hospital admin (Kigali Central) |
| worker1a@afyapulse.test | Healthcare worker |

## Try a round of check-in calls (mock, no real phone calls)

Add `SUPABASE_SERVICE_ROLE_KEY` (the "Secret" key from `npx supabase status`) and a `CRON_SECRET` to `.env.local`, then:

```bash
npm run calls:run -- --now
```

This calls every consenting patient once for this week with pretend answers. Log in as `worker1a@afyapulse.test` to see the alerts. Run `npm run db:reset` to start over.

## Use Claude to read the spoken answer (optional)

By default (`AI_PROVIDER=mock`) the spoken answer is read with simple keyword matching, which is free.
To use Claude, create an API key at console.anthropic.com (API usage is billed separately from a Claude Pro plan),
then in `.env.local` set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=...`. Try it:

```bash
npm run ai:try -- "I have had chest pain since yesterday"
```

## Real calls with Africa's Talking

Needs an Africa's Talking voice number and a public https address for this app.
In `.env.local` set `VOICE_PROVIDER_MODE=live`, `AT_ENV`, `AT_USERNAME`, `AT_API_KEY`,
`AT_VOICE_NUMBER`, `AT_CALLBACK_TOKEN` (long random string) and `PUBLIC_BASE_URL`, then set
the voice callback URL of your number in the Africa's Talking dashboard to
`<PUBLIC_BASE_URL>/api/voice/africastalking?token=<AT_CALLBACK_TOKEN>`.
Kinyarwanda patients are only called once every Kinyarwanda prompt has a recording (`audio_url`).

## Checks

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (risk engine, route rules) |
| `npm run db:test` | Database tests: RLS and integrity rules |
| `npm run test:e2e` | Browser tests: login, roles, call flow, alert triage. **Resets your local database first.** |
