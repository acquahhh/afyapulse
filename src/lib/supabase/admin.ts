import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client: bypasses RLS. SERVER ONLY (call engine, cron route, scripts).
 * Never import this from a Client Component.
 */
export function createAdminClient() {
  if (typeof window !== "undefined") throw new Error("createAdminClient must never run in the browser");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (server only).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
