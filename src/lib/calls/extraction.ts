import type { VoiceFacts } from "@/lib/ai/types";
import type { CONDITIONS } from "@/lib/risk/schema";
import type { Answer } from "./script";
import { findUrgentPhrases } from "./urgent";

type Condition = (typeof CONDITIONS)[number];

export interface ExtractionInput {
  conditions: Condition[];
  answers: Record<string, Answer>;
  hasUpcomingAppointment: boolean;
  /** Validated LLM facts from the open answer, or null if there was none / it failed. */
  voiceFacts: VoiceFacts | null;
}

const dtmf = (answers: Record<string, Answer>, key: string): string | null => {
  const a = answers[key];
  return a?.kind === "dtmf" ? a.value : null;
};

/**
 * Build the risk-engine input. Keypad answers map directly (no AI involved);
 * only the open answer goes through the LLM. The result is validated by
 * `parseExtraction` before the risk engine sees it.
 */
export function buildExtraction({ conditions, answers, hasUpcomingAppointment, voiceFacts }: ExtractionInput): unknown {
  const voice = answers.wellbeing;
  const transcript = voice?.kind === "voice" ? voice.transcript : "";

  const unanswered = Object.values(answers).filter((a) => a.kind === "none").length;
  const barrier = (key: string) => {
    const v = dtmf(answers, key);
    return v ? [v] : [];
  };

  return {
    conditions,
    medication_adherence: dtmf(answers, "med_adherence") ?? "unknown",
    missed_doses_count: null,
    side_effects_reported: voiceFacts?.side_effects_reported ?? false,
    // "New health problem" (keypad, no recording consent) escalates as an unspecified symptom.
    symptoms: [...new Set([...(voiceFacts?.symptoms ?? []), ...(dtmf(answers, "new_problem") === "yes" ? (["other"] as const) : [])])],
    bp_systolic: null,
    bp_diastolic: null,
    blood_glucose_mmol: null,
    glucose_context: "unknown",
    appointment_attendance: hasUpcomingAppointment ? (dtmf(answers, "appointment") ?? "unknown") : "no_upcoming",
    appointment_barriers: barrier("appointment_barrier"),
    medication_supply: dtmf(answers, "med_supply") ?? "unknown",
    medication_access_barriers: barrier("med_barrier"),
    // Either the model or the deterministic phrase list is enough to escalate.
    urgent_phrase_detected: (voiceFacts?.urgent_phrase_detected ?? false) || findUrgentPhrases(transcript).length > 0,
    patient_requested_callback: dtmf(answers, "callback") === "yes",
    understood_questions: unanswered < 2,
    notes: voiceFacts?.notes ?? transcript.slice(0, 500),
  };
}
