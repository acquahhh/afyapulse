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

## Checks

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (risk engine, route rules) |
| `npm run db:test` | Database tests: RLS and integrity rules |
| `npm run test:e2e` | Browser tests: login and role-protected routes |
