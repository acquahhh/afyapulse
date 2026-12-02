import { z } from "zod";

/**
 * Facts the LLM is allowed to extract from a check-in call transcript.
 *
 * SAFETY: this schema deliberately has NO severity, priority, diagnosis or
 * medication-change field. The model only reports what the patient said;
 * the deterministic engine in ./engine.ts decides priority.
 * `.strict()` rejects any extra field, and enums reject unknown values,
 * so a model cannot smuggle in its own risk judgement.
 */

export const CONDITIONS = ["hypertension", "diabetes"] as const;

export const ADHERENCE = [
  "taken_all",
  "missed_some",
  "missed_most",
  "stopped",
  "unknown",
] as const;

export const SYMPTOMS = [
  // red flags
  "chest_pain",
  "shortness_of_breath",
  "fainting",
  "confusion",
  "weakness_one_side",
  "slurred_speech",
  // warning
  "severe_headache",
  "blurred_vision",
  "foot_wound",
  // other
  "dizziness",
  "palpitations",
  "swelling_legs",
  "excessive_thirst",
  "frequent_urination",
  "numbness_feet",
  "nausea_vomiting",
  "other",
] as const;

export const GLUCOSE_CONTEXT = ["fasting", "random", "unknown"] as const;

export const checkInExtractionSchema = z
  .object({
    condition: z.enum(CONDITIONS),
    medication_adherence: z.enum(ADHERENCE),
    missed_doses_count: z.number().int().min(0).max(100).nullable(),
    side_effects_reported: z.boolean(),
    symptoms: z.array(z.enum(SYMPTOMS)).max(SYMPTOMS.length),
    /** Self-reported home readings, if the patient has a device. */
    bp_systolic: z.number().int().min(50).max(300).nullable(),
    bp_diastolic: z.number().int().min(20).max(200).nullable(),
    blood_glucose_mmol: z.number().min(0.5).max(60).nullable(),
    glucose_context: z.enum(GLUCOSE_CONTEXT),
    /** Patient used an urgent phrase ("I can't breathe", "help", etc.). */
    urgent_phrase_detected: z.boolean(),
    patient_requested_callback: z.boolean(),
    understood_questions: z.boolean(),
    notes: z.string().max(500),
  })
  .strict();

export type CheckInExtraction = z.infer<typeof checkInExtractionSchema>;
export type Symptom = (typeof SYMPTOMS)[number];

export type ParseResult =
  | { ok: true; data: CheckInExtraction }
  | { ok: false; error: string };

/** Validate raw LLM output. Never throws. */
export function parseExtraction(raw: unknown): ParseResult {
  const result = checkInExtractionSchema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
}
