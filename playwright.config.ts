import { defineConfig } from "@playwright/test";

// Load .env.local (CRON_SECRET etc.) for the tests themselves.
try {
  process.loadEnvFile(".env.local");
} catch {
  // file is optional
}

// Requires local Supabase running. Resets the local database before each run (see e2e/global-setup.ts).
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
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
