import type { Symptom } from "@/lib/risk/schema";
import { findUrgentPhrases } from "@/lib/calls/urgent";
import type { VoiceAnswerExtractor, VoiceExtractionRequest, VoiceFacts } from "./types";

/** Keyword-based stand-in for the LLM. Deterministic, for local development and tests. */
const KEYWORDS: [string, Symptom][] = [
  ["chest", "chest_pain"],
  ["gituza", "chest_pain"],
  ["breath", "shortness_of_breath"],
  ["guhumeka", "shortness_of_breath"],
  ["faint", "fainting"],
  ["headache", "severe_headache"],
  ["umutwe", "severe_headache"],
  ["blurred", "blurred_vision"],
  ["dizzy", "dizziness"],
  ["isereri", "dizziness"],
  ["swollen", "swelling_legs"],
  ["swelling", "swelling_legs"],
  ["thirst", "excessive_thirst"],
  ["numb", "numbness_feet"],
  ["wound", "foot_wound"],
  ["vomit", "nausea_vomiting"],
  ["palpitation", "palpitations"],
];

export class MockVoiceAnswerExtractor implements VoiceAnswerExtractor {
  readonly name = "mock";

  async extract({ transcript }: VoiceExtractionRequest): Promise<VoiceFacts> {
    const t = transcript.toLowerCase();
    const symptoms = [...new Set(KEYWORDS.filter(([k]) => t.includes(k)).map(([, s]) => s))];
    return {
      symptoms,
      side_effects_reported: /side effect|ingaruka/.test(t),
      urgent_phrase_detected: findUrgentPhrases(transcript).length > 0,
      notes: transcript.slice(0, 500),
    };
  }
}
