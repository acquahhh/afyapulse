Read CLAUDE.md first. This is AfyaPulse; the foundation slice was built in a chat and is now in this repo.

Step 1 - verify what exists:
1. Check which files are present (supabase/migrations, src/lib/risk, src/lib/telephony, .env.example, package.json). If any are missing, tell me before rebuilding them from CLAUDE.md.
2. Run `npm install`, then `npx vitest run` (expect 12 passing) and a strict TypeScript check.
3. Run `supabase start` then `supabase db reset` to apply the migrations. Fix any SQL errors.
4. Write a SQL test that seeds two hospitals, two workers and patients, and proves RLS: a worker sees only assigned patients, a hospital admin sees only their hospital, a super admin sees all.

Step 2 - only after Step 1 is green: scaffold the Next.js app (TypeScript strict, Tailwind, shadcn/ui), Supabase auth, and role-protected routes for super admin, hospital admin and healthcare worker.

Rules: one slice at a time, test after every slice, keep VOICE_PROVIDER_MODE=mock, never let the AI diagnose or change medication, and explain each command you run in one line. Commit after each verified slice.
