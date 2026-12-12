/**
 * Local helper: write .env.local for the local Supabase stack (run after `npm run db:start`).
 *   npm run env:local
 * Reads the URL and keys from `supabase status`, fills them into a copy of .env.example and
 * adds a random CRON_SECRET. Everything else stays in mock mode, so no real calls are made.
 * An existing .env.local is kept as .env.local.bak.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

let status;
try {
  const out = execFileSync("npx", ["supabase", "status", "--output", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    shell: process.platform === "win32",
  });
  status = JSON.parse(out.slice(out.indexOf("{")));
} catch {
  console.error("Could not read the local Supabase status. Start Docker, then run `npm run db:start` first.");
  process.exit(1);
}

const values = {
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  CRON_SECRET: randomBytes(32).toString("hex"),
};
for (const [key, value] of Object.entries(values)) {
  if (!value) {
    console.error(`\`supabase status\` did not report a value for ${key}. Is the local stack running?`);
    process.exit(1);
  }
}

let env = readFileSync(".env.example", "utf8");
for (const [key, value] of Object.entries(values)) {
  env = env.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`);
}

if (existsSync(".env.local")) {
  copyFileSync(".env.local", ".env.local.bak");
  console.log("Kept your previous .env.local as .env.local.bak");
}
writeFileSync(".env.local", env);
console.log(`Wrote .env.local for the local Supabase at ${values.NEXT_PUBLIC_SUPABASE_URL} (mock calls, no real phone calls).`);
