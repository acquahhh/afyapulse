/**
 * Provider interfaces for telephony and speech. Real vendors plug in behind
 * these; VOICE_PROVIDER_MODE=mock uses ./mock.ts for all local development.
 */

export type VoiceProviderMode = "mock" | "live";

export interface PlaceCallRequest {
  /** Our calls.id, echoed back in webhooks. */
  callId: string;
  /** E.164, e.g. +250788000000 */
  toPhone: string;
  languageCode: string;
  webhookUrl: string;
}

export interface PlaceCallResult {
  providerCallId: string;
  status: "queued" | "failed";
  error?: string;
}

export type CallEventType = "ringing" | "answered" | "completed" | "no_answer" | "busy" | "failed";

export interface CallWebhookEvent {
  /** Provider's unique event id; stored with a unique constraint so repeats are harmless. */
  eventId: string;
  providerCallId: string;
  callId: string;
  type: CallEventType;
  occurredAt: string;
  durationSeconds?: number;
}

export interface TelephonyProvider {
  readonly name: string;
  placeCall(req: PlaceCallRequest): Promise<PlaceCallResult>;
  hangUp(providerCallId: string): Promise<void>;
  /** Validate and normalise an incoming webhook. Throws on bad signature/shape. */
  parseWebhook(headers: Record<string, string>, body: unknown): Promise<CallWebhookEvent>;
}

export interface SynthesisRequest {
  text: string;
  languageCode: string;
  /** Approved voice_profiles.id; requires a consent record. */
  voiceProfileId?: string;
}

export interface AudioRef {
  url: string;
  mimeType: string;
  durationMs: number;
}

export interface Transcript {
  text: string;
  languageCode: string;
  confidence: number;
}

export interface SpeechProvider {
  readonly name: string;
  synthesize(req: SynthesisRequest): Promise<AudioRef>;
  transcribe(audio: AudioRef, languageCode: string): Promise<Transcript>;
}
