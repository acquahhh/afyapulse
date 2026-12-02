/**
 * Local helper: run the call scheduler once against your local Supabase.
 *   npm run calls:run          -> only patients whose weekly slot has passed
 *   npm run calls:run -- --now -> every consenting patient, right now (mock mode only)
 */
import { runDueCalls } from "@/lib/calls/engine";
import { getCallDialer, getVoiceExtractor } from "@/lib/calls/providers";
import { SupabaseCallRepository } from "@/lib/calls/supabase-repo";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVoiceProviderMode } from "@/lib/telephony/mock";

const ignoreSchedule = process.argv.includes("--now");
if (ignoreSchedule && getVoiceProviderMode() !== "mock") {
  console.error("--now is only allowed with VOICE_PROVIDER_MODE=mock");
  process.exit(1);
}

const summary = await runDueCalls(
  new SupabaseCallRepository(createAdminClient()),
  { dialer: getCallDialer(), extractor: getVoiceExtractor(), now: () => new Date() },
  { ignoreSchedule },
);

console.log(`Calls created: ${summary.enqueued}. Calls run: ${summary.calls.length}.`);
for (const c of summary.calls) {
  console.log(`- ${c.callId.slice(0, 8)}  ${c.status.padEnd(9)}  priority=${c.priority ?? "-"}  alerts=${c.alerts.join(",") || "none"}${c.error ? `  error=${c.error}` : ""}`);
}
if (summary.calls.length === 0) console.log("Nothing was due. (A patient is called once per week; run `npm run db:reset` to start over.)");
