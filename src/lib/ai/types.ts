import { z } from "zod";
import { SYMPTOMS } from "@/lib/risk/schema";

/**
 * What the LLM may extract from the patient's open (spoken) answer.
 * Strict: no extra fields, no severity, no advice. The risk engine decides priority.
 */
export const voiceFactsSchema = z
  .object({
    symptoms: z.array(z.enum(SYMPTOMS)).max(SYMPTOMS.length),
    side_effects_reported: z.boolean(),
    urgent_phrase_detected: z.boolean(),
    /** Short neutral summary of what the patient said, for the health worker. */
    notes: z.string().max(500),
  })
  .strict();

export type VoiceFacts = z.infer<typeof voiceFactsSchema>;

export interface VoiceExtractionRequest {
  transcript: string;
  languageCode: string;
}

/** Implemented by the mock (keywords) now, and by Groq or Claude later. */
export interface VoiceAnswerExtractor {
  readonly name: string;
  /** Returns raw model output; the caller validates it with `voiceFactsSchema`. */
  extract(req: VoiceExtractionRequest): Promise<unknown>;
}
