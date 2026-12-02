import { MockVoiceAnswerExtractor } from "@/lib/ai/mock";
import type { VoiceAnswerExtractor } from "@/lib/ai/types";
import { getVoiceProviderMode } from "@/lib/telephony/mock";
import { MockCallDialer } from "./mock-dialer";
import type { CallDialer } from "./types";

type Env = Record<string, string | undefined>;

export function getCallDialer(env: Env = process.env): CallDialer {
  if (getVoiceProviderMode(env) === "live") {
    throw new Error("Live calling is not set up yet (Africa's Talking comes in a later slice). Use VOICE_PROVIDER_MODE=mock.");
  }
  return new MockCallDialer();
}

export function getVoiceExtractor(env: Env = process.env): VoiceAnswerExtractor {
  const provider = env.AI_PROVIDER ?? "mock";
  if (provider !== "mock") throw new Error(`AI_PROVIDER=${provider} is not set up yet. Use AI_PROVIDER=mock.`);
  return new MockVoiceAnswerExtractor();
}
