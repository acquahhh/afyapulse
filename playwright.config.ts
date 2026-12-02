import { defineConfig } from "@playwright/test";

// Load .env.local (CRON_SECRET etc.) for the tests themselves.
try {
  process.loadEnvFile(".env.local");
} catch {
  // file is optional
}

// Requires local Supabase running with the demo seed (`npm run db:reset`).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://localhost:3000", trace: "off" },
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
