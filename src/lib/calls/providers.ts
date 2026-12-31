import { ClaudeVoiceAnswerExtractor } from "@/lib/ai/claude";
import { MockVoiceAnswerExtractor } from "@/lib/ai/mock";
import type { VoiceAnswerExtractor } from "@/lib/ai/types";
import { AfricasTalkingClient, africasTalkingConfigFromEnv } from "@/lib/telephony/africastalking/client";
import { AfricasTalkingTelephonyProvider } from "@/lib/telephony/africastalking/provider";
import { HttpSpeechProvider } from "@/lib/telephony/http-speech";
import { TwilioClient, twilioConfigFromEnv } from "@/lib/telephony/twilio/client";
import { TwilioTelephonyProvider } from "@/lib/telephony/twilio/provider";
import { getVoiceProviderMode, MockTelephonyProvider } from "@/lib/telephony/mock";
import type { TelephonyProvider } from "@/lib/telephony/types";
import { MockCallDialer } from "./mock-dialer";
import type { SpeechToText } from "./transcribe";
import type { CallDialer } from "./types";

type Env = Record<string, string | undefined>;

/** Mock mode only: simulates the whole call. Live calls go through getTelephonyProvider(). */
export function getCallDialer(env: Env = process.env): CallDialer {
  if (getVoiceProviderMode(env) === "live") {
    throw new Error("getCallDialer is for VOICE_PROVIDER_MODE=mock. Live calls are placed through getTelephonyProvider().");
  }
  return new MockCallDialer();
}

/** Which phone company places live calls: VOICE_PROVIDER=africastalking (default, the pilot) or twilio (testing). */
export function getLiveVoiceProvider(env: Env = process.env): "africastalking" | "twilio" {
  const provider = env.VOICE_PROVIDER || "africastalking";
  if (provider !== "africastalking" && provider !== "twilio") {
    throw new Error(`Unknown VOICE_PROVIDER=${provider}. Use "africastalking" or "twilio".`);
  }
  return provider;
}

/** Who places real calls when VOICE_PROVIDER_MODE=live. */
export function getTelephonyProvider(env: Env = process.env): TelephonyProvider {
  if (getVoiceProviderMode(env) === "mock") return new MockTelephonyProvider();
  if (getLiveVoiceProvider(env) === "twilio") return new TwilioTelephonyProvider(new TwilioClient(twilioConfigFromEnv(env)));
  return new AfricasTalkingTelephonyProvider(new AfricasTalkingClient(africasTalkingConfigFromEnv(env)));
}

/**
 * Speech-to-text for recorded (spoken) answers.
 * SPEECH_PROVIDER=none (default, free): no transcription; a person listens to each recording.
 * SPEECH_PROVIDER=http: STT_URL (+ optional STT_TOKEN), see src/lib/telephony/http-speech.ts.
 */
export function getSpeechToText(env: Env = process.env): SpeechToText | null {
  const provider = env.SPEECH_PROVIDER || "none";
  if (provider === "none") return null;
  if (provider !== "http") throw new Error(`Unknown SPEECH_PROVIDER=${provider}. Use "none" or "http".`);

  const url = env.STT_URL;
  if (!url || !url.startsWith("https://")) throw new Error("SPEECH_PROVIDER=http needs an https STT_URL (server only).");
  const minConfidence = Number(env.STT_MIN_CONFIDENCE || "0.6");
  if (!Number.isFinite(minConfidence) || minConfidence < 0 || minConfidence > 1) {
    throw new Error("STT_MIN_CONFIDENCE must be a number from 0 to 1.");
  }
  const languages = new Set(
    (env.STT_LANGUAGES || "en")
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  return {
    provider: new HttpSpeechProvider({ url, ...(env.STT_TOKEN ? { token: env.STT_TOKEN } : {}) }),
    languages,
    minConfidence,
  };
}

export function getVoiceExtractor(env: Env = process.env): VoiceAnswerExtractor {
  const provider = env.AI_PROVIDER ?? "mock";
  if (provider === "mock") return new MockVoiceAnswerExtractor();
  if (provider === "anthropic") {
    if (!env.ANTHROPIC_API_KEY) throw new Error("AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY in .env.local (server only).");
    return new ClaudeVoiceAnswerExtractor();
  }
  throw new Error(`Unknown AI_PROVIDER=${provider}. Use "mock" or "anthropic".`);
}
