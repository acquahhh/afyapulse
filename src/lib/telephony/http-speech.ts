import { z } from "zod";
import type { AudioRef, SpeechProvider, Transcript } from "./types";

/**
 * Speech-to-text through any HTTP service you run or rent, for example a small server
 * running Digital Umuganda's open Kinyarwanda Whisper model, or a hosted endpoint.
 *
 * Request:  POST <STT_URL>  {"audioUrl": "https://...", "languageCode": "en"}
 *           header "Authorization: Bearer <STT_TOKEN>" when STT_TOKEN is set
 * Response: {"text": "what the patient said", "confidence": 0.0-1.0}
 *
 * The service downloads the recording itself. Only the recording URL and the language
 * are sent: no name, phone number or other patient details.
 */
export interface HttpSpeechConfig {
  url: string;
  token?: string;
  timeoutMs?: number;
}

const responseSchema = z.object({
  text: z.string(),
  confidence: z.number().min(0).max(1).optional(),
});

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class HttpSpeechProvider implements SpeechProvider {
  readonly name = "http";

  constructor(
    private readonly config: HttpSpeechConfig,
    private readonly fetchImpl: FetchLike = fetch as unknown as FetchLike,
  ) {}

  async synthesize(): Promise<AudioRef> {
    throw new Error("Text-to-speech is not used: call prompts are pre-recorded (see /admin/recordings).");
  }

  async transcribe(audio: AudioRef, languageCode: string): Promise<Transcript> {
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
    if (this.config.token) headers.Authorization = `Bearer ${this.config.token}`;

    const res = await this.fetchImpl(this.config.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ audioUrl: audio.url, languageCode }),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
    });
    if (!res.ok) throw new Error(`speech-to-text service answered http ${res.status}`);

    const parsed = responseSchema.safeParse(await res.json());
    if (!parsed.success) throw new Error("speech-to-text service sent an unexpected answer");
    return {
      text: parsed.data.text.trim().slice(0, 5000),
      languageCode,
      // No confidence from the service means we can't trust it: 0 keeps a person listening.
      confidence: parsed.data.confidence ?? 0,
    };
  }
}
