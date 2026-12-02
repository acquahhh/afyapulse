import { execSync } from "node:child_process";

/** Start every e2e run from the demo seed. WARNING: wipes your local database. */
export default function globalSetup() {
  execSync("npx supabase db reset", { stdio: "ignore" });
}
