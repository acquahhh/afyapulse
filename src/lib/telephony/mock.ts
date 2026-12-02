import type {
  AudioRef,
  CallWebhookEvent,
  PlaceCallRequest,
  PlaceCallResult,
  SpeechProvider,
  SynthesisRequest,
  TelephonyProvider,
  Transcript,
  VoiceProviderMode,
} from "./types";

export class MockTelephonyProvider implements TelephonyProvider {
  readonly name = "mock";
  readonly placed: PlaceCallRequest[] = [];

  async placeCall(req: PlaceCallRequest): Promise<PlaceCallResult> {
    this.placed.push(req);
    if (!/^\+[1-9]\d{7,14}$/.test(req.toPhone)) {
      return { providerCallId: "", status: "failed", error: "invalid E.164 phone number" };
    }
    return { providerCallId: `mock_${req.callId}`, status: "queued" };
  }

  async hangUp(): Promise<void> {}

  async parseWebhook(_headers: Record<string, string>, body: unknown): Promise<CallWebhookEvent> {
    const b = body as Partial<CallWebhookEvent> | null;
    if (!b || typeof b.eventId !== "string" || typeof b.callId !== "string" || typeof b.type !== "string") {
      throw new Error("invalid mock webhook body");
    }
    return {
      eventId: b.eventId,
      callId: b.callId,
      providerCallId: b.providerCallId ?? `mock_${b.callId}`,
      type: b.type,
      occurredAt: b.occurredAt ?? new Date().toISOString(),
      ...(b.durationSeconds !== undefined ? { durationSeconds: b.durationSeconds } : {}),
    };
  }
}

export class MockSpeechProvider implements SpeechProvider {
  readonly name = "mock";
  constructor(private readonly scriptedTranscript = "") {}

  async synthesize(req: SynthesisRequest): Promise<AudioRef> {
    return { url: `mock://tts/${req.languageCode}`, mimeType: "audio/mpeg", durationMs: req.text.length * 60 };
  }

  async transcribe(_audio: AudioRef, languageCode: string): Promise<Transcript> {
    return { text: this.scriptedTranscript, languageCode, confidence: 1 };
  }
}

export function getVoiceProviderMode(env: Record<string, string | undefined> = process.env): VoiceProviderMode {
  const mode = env.VOICE_PROVIDER_MODE ?? "mock";
  if (mode !== "mock" && mode !== "live") throw new Error(`Invalid VOICE_PROVIDER_MODE: ${mode}`);
  return mode;
}

export function getProviders(env: Record<string, string | undefined> = process.env): {
  telephony: TelephonyProvider;
  speech: SpeechProvider;
} {
  if (getVoiceProviderMode(env) === "live") {
    throw new Error("Live voice providers are not configured yet; use VOICE_PROVIDER_MODE=mock");
  }
  return { telephony: new MockTelephonyProvider(), speech: new MockSpeechProvider() };
}
