# AfyaPulse

AI-assisted weekly check-in calls for patients with hypertension and diabetes.
See `Brief code` for the project brief and safety rules.

## For reviewers

- **Live site:** https://afyapulse-eight.vercel.app. It is for hospital staff, so there is no public
  sign-up. It holds only fake demo data; use the reviewer login shared with the submission.
  Running it locally (below) gives you more demo hospitals, patients and staff logins.
- **Run it locally:** you need Node 20+ and Docker Desktop, and no API keys or
  accounts. Phone calls are simulated (mock mode), so nothing real is dialled and nothing is billed.

```bash
git clone https://github.com/acquahhh/afyapulse.git
cd afyapulse
npm install
npm run db:start     # starts a local Supabase in Docker, with the database and demo data
npm run env:local    # writes .env.local from the local Supabase (mock calls)
npm run calls:run -- --now   # places one round of simulated check-in calls
npm run dev
```

Then open http://localhost:3000 and sign in with any of these demo logins. They work only on your
local copy, and all use the password `AfyaPulse-dev-2026`:

| Email | Role | What you'll see |
| --- | --- | --- |
| `super@afyapulse.test` | Super admin | All hospitals, adding hospitals and staff, prompt recordings |
| `admin1@afyapulse.test` | Hospital admin (Kigali Central) | Patients, enrolment and staff for one hospital |
| `worker1a@afyapulse.test` | Health worker | Assigned patients and the alerts the calls raised |

`npm test` runs the unit tests.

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

```bash
npm run env:local
```

This writes `.env.local` with the local Supabase URL and keys (from `npx supabase status`) and a random `CRON_SECRET`.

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

With the `.env.local` from `npm run env:local`:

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

## Real calls with Twilio (for testing)

1. In Twilio: buy a phone number with Voice, and under Voice > Settings > Geo permissions allow calls to Rwanda (or wherever your test phones are). A trial account can only call numbers you have verified in Twilio, and plays a short trial notice first.
2. Start the app and a tunnel (`npm run dev`, then `npm run tunnel`), so Twilio can reach `PUBLIC_BASE_URL`.
3. In `.env.local` set `VOICE_PROVIDER_MODE=live`, `VOICE_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, then restart `npm run dev`.
4. Enrol yourself as an English patient (your verified phone, today, a call time a few minutes ago) and run `npm run calls:run`.

Nothing needs setting in the Twilio console: the app gives Twilio its webhook address with each call, and checks Twilio's signature on every request. To go back to Africa's Talking, set `VOICE_PROVIDER=africastalking`.

## Real calls with Africa's Talking

Needs an Africa's Talking voice number and a public https address for this app.
In `.env.local` set `VOICE_PROVIDER_MODE=live`, `AT_ENV`, `AT_USERNAME`, `AT_API_KEY`,
`AT_VOICE_NUMBER`, `AT_CALLBACK_TOKEN` (long random string) and `PUBLIC_BASE_URL`, then set
the voice callback URL of your number in the Africa's Talking dashboard to
`<PUBLIC_BASE_URL>/api/voice/africastalking?token=<AT_CALLBACK_TOKEN>`.
Kinyarwanda patients are only called once every Kinyarwanda prompt has a recording (`audio_url`).

## Start the weekly calls on a schedule

`.github/workflows/check-in-calls.yml` asks the deployed app every 15 minutes to place the calls
that are due. It is free and works on Vercel's free plan, whose own cron jobs can only run once a day.
In GitHub, open the repository's Settings > Secrets and variables > Actions and add:

| Secret | Value |
| --- | --- |
| `AFYAPULSE_URL` | The app's public https address, with no trailing slash |
| `CRON_SECRET` | The same value as `CRON_SECRET` in the app's environment |

Until both are set, each run does nothing. To try it at once, open the Actions tab, pick
"Check-in calls" and press "Run workflow".

## Turn spoken answers into text (optional)

By default (`SPEECH_PROVIDER=none`, free) a health worker listens to each recorded answer.
To transcribe them, run or rent a speech-to-text service that takes
`POST {"audioUrl": "...", "languageCode": "en"}` and answers `{"text": "...", "confidence": 0.9}`,
then in `.env.local` set `SPEECH_PROVIDER=http`, `STT_URL` (https) and, if it needs one, `STT_TOKEN`.
Only English is transcribed until you add `rw` to `STT_LANGUAGES`. Transcripts below
`STT_MIN_CONFIDENCE` (default 0.6) are ignored and a person listens instead. A setup mistake
never stops a call: the recording is kept for a person to listen to.

## Supabase in the cloud (supabase.com)

1. Create a project on supabase.com (keep the database password somewhere safe).
2. Link this folder to it and apply the database design (no demo data is sent):
   `npx supabase login`, then `npm run db:link -- --project-ref <your-project-ref>`, then `npm run db:push`.
3. In the Supabase dashboard: Authentication -> Sign In / Providers -> turn OFF "Allow new users to sign up".
4. Put the cloud Project URL, publishable key and secret key in `.env.local` (back up the local one first).
5. Create the first super admin: `npm run admin:create -- you@example.com "Your Name"`.

6. Optional, for a public demo: `npm run demo:live` adds clearly fake demo data (one hospital, four
   patients with phone numbers from a range reserved for TV and film) and two reviewer logins, then runs
   one round of simulated calls so the dashboards have alerts. It prints each password once; share them
   privately, never in this repository.

Free projects pause after a period of inactivity and have no automatic backups: fine for demos, not for real patients.

## Checks

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (risk engine, route rules) |
| `npm run db:test` | Database tests: RLS and integrity rules |
| `npm run test:e2e` | Browser tests: login, roles, call flow, alert triage. **Resets your local database first.** |

## Design and credits

The interface uses the "Quiet clinical" look: navy and teal from the AfyaPulse Check logo, soft grey page, white cards, and IBM Plex Sans / IBM Plex Mono.

- Logo: `public/brand/afyapulse-mark.png`, with `src/app/icon.png` and `src/app/apple-icon.png` for browser and phone icons.
- Theme colours live in `src/app/globals.css`.
- UI components are based on [shadcn/ui](https://ui.shadcn.com) (MIT licence).
- Layout reference: the "shadcn/ui kit" community edition on Figma by Obra Studio, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Fonts: [IBM Plex](https://github.com/IBM/plex) by IBM, under the SIL Open Font License 1.1, loaded with `next/font`.
