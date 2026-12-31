import { getVoiceProviderMode } from "@/lib/telephony/mock";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDueCalls } from "./engine";
import { startLiveCalls } from "./live";
import { getCallDialer, getLiveVoiceProvider, getTelephonyProvider, getVoiceExtractor } from "./providers";
import { SupabaseCallRepository } from "./supabase-repo";

/** One scheduler run, in mock mode (whole call simulated) or live mode (the telephony provider dials). */
export async function runScheduler(opts: { ignoreSchedule: boolean }) {
  const repo = new SupabaseCallRepository(createAdminClient());
  const now = () => new Date();
  if (getVoiceProviderMode() === "live") {
    if (opts.ignoreSchedule) throw new Error("Calling everyone now is only allowed in mock mode");
    const publicBaseUrl = process.env.PUBLIC_BASE_URL;
    if (!publicBaseUrl) throw new Error("Live calls need PUBLIC_BASE_URL in the server environment.");
    const live = await startLiveCalls(repo, getTelephonyProvider(), {
      now,
      // Twilio is told this URL with each call; Africa's Talking uses the one set in its dashboard.
      webhookUrl: `${publicBaseUrl}/api/voice/${getLiveVoiceProvider()}`,
    });
    return { mode: "live" as const, ...live };
  }
  const mock = await runDueCalls(repo, { dialer: getCallDialer(), extractor: getVoiceExtractor(), now }, opts);
  return { mode: "mock" as const, ...mock };
}
