import { AfricasTalkingClient, africasTalkingConfigFromEnv } from "@/lib/telephony/africastalking/client";
import { getVoiceProviderMode } from "@/lib/telephony/mock";
import { createAdminClient } from "@/lib/supabase/admin";
import { runDueCalls } from "./engine";
import { startLiveCalls } from "./live";
import { getCallDialer, getVoiceExtractor } from "./providers";
import { SupabaseCallRepository } from "./supabase-repo";

/** One scheduler run, in mock mode (whole call simulated) or live mode (Africa's Talking dials). */
export async function runScheduler(opts: { ignoreSchedule: boolean }) {
  const repo = new SupabaseCallRepository(createAdminClient());
  const now = () => new Date();
  if (getVoiceProviderMode() === "live") {
    if (opts.ignoreSchedule) throw new Error("Calling everyone now is only allowed in mock mode");
    const live = await startLiveCalls(repo, new AfricasTalkingClient(africasTalkingConfigFromEnv()), { now });
    return { mode: "live" as const, ...live };
  }
  const mock = await runDueCalls(repo, { dialer: getCallDialer(), extractor: getVoiceExtractor(), now }, opts);
  return { mode: "mock" as const, ...mock };
}
