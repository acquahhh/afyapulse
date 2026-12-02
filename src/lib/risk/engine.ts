import type { CheckInExtraction, Symptom } from "./schema";

/**
 * Deterministic risk engine. The ONLY place priority is decided.
 *
 * It triages for follow-up; it does not diagnose and never recommends
 * starting, stopping or changing medication. Thresholds are triage
 * defaults and must be reviewed and signed off by the partner clinicians.
 */

export const PRIORITIES = ["routine", "follow_up", "urgent", "emergency"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ALERT_TYPES = [
  "red_flag_symptom",
  "urgent_phrase",
  "high_blood_pressure",
  "abnormal_glucose",
  "medication_nonadherence",
  "side_effects",
  "symptom_reported",
  "callback_requested",
  "comprehension_issue",
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export interface RiskAssessment {
  priority: Priority;
  escalateToHuman: boolean;
  alertTypes: AlertType[];
  reasons: string[];
}

const RED_FLAG: ReadonlySet<Symptom> = new Set<Symptom>([
  "chest_pain",
  "shortness_of_breath",
  "fainting",
  "confusion",
  "weakness_one_side",
  "slurred_speech",
]);

const WARNING: ReadonlySet<Symptom> = new Set<Symptom>(["severe_headache", "blurred_vision", "foot_wound"]);

const RANK: Record<Priority, number> = { routine: 0, follow_up: 1, urgent: 2, emergency: 3 };

export function assessRisk(x: CheckInExtraction): RiskAssessment {
  let priority: Priority = "routine";
  const alerts = new Set<AlertType>();
  const reasons: string[] = [];

  const raise = (p: Priority, alert: AlertType, reason: string) => {
    if (RANK[p] > RANK[priority]) priority = p;
    alerts.add(alert);
    reasons.push(reason);
  };

  // Symptoms
  for (const s of x.symptoms) {
    if (RED_FLAG.has(s)) raise("emergency", "red_flag_symptom", `Red-flag symptom: ${s}`);
    else if (WARNING.has(s)) raise("urgent", "symptom_reported", `Warning symptom: ${s}`);
    else raise("follow_up", "symptom_reported", `Symptom reported: ${s}`);
  }

  if (x.urgent_phrase_detected) raise("emergency", "urgent_phrase", "Patient used an urgent phrase");

  // Blood pressure (self-reported)
  const sys = x.bp_systolic;
  const dia = x.bp_diastolic;
  if ((sys !== null && sys >= 180) || (dia !== null && dia >= 120)) {
    raise("emergency", "high_blood_pressure", `BP ${sys ?? "?"}/${dia ?? "?"} at or above 180/120`);
  } else if ((sys !== null && sys >= 160) || (dia !== null && dia >= 100)) {
    raise("urgent", "high_blood_pressure", `BP ${sys ?? "?"}/${dia ?? "?"} at or above 160/100`);
  } else if ((sys !== null && sys >= 140) || (dia !== null && dia >= 90)) {
    raise("follow_up", "high_blood_pressure", `BP ${sys ?? "?"}/${dia ?? "?"} at or above 140/90`);
  }

  // Blood glucose (self-reported, mmol/L)
  const g = x.blood_glucose_mmol;
  if (g !== null) {
    if (g < 3.0 || g >= 20) raise("emergency", "abnormal_glucose", `Glucose ${g} mmol/L (critical range)`);
    else if (g < 3.9 || g >= 15) raise("urgent", "abnormal_glucose", `Glucose ${g} mmol/L (out of safe range)`);
    else if ((x.glucose_context === "fasting" && g >= 7) || g >= 11.1)
      raise("follow_up", "abnormal_glucose", `Glucose ${g} mmol/L (${x.glucose_context}) above target`);
  }

  // Medication adherence: report only, never advise a change.
  if (x.medication_adherence === "stopped") raise("urgent", "medication_nonadherence", "Patient reports stopping medication");
  else if (x.medication_adherence === "missed_most" || x.medication_adherence === "missed_some")
    raise("follow_up", "medication_nonadherence", `Adherence: ${x.medication_adherence}`);

  if (x.side_effects_reported) raise("follow_up", "side_effects", "Patient reports side effects");
  if (x.patient_requested_callback) raise("follow_up", "callback_requested", "Patient asked for a callback");
  if (!x.understood_questions) raise("follow_up", "comprehension_issue", "Patient did not understand the questions");

  const escalateToHuman =
    x.symptoms.length > 0 ||
    x.urgent_phrase_detected ||
    x.patient_requested_callback ||
    RANK[priority] >= RANK.urgent;

  return { priority, escalateToHuman, alertTypes: [...alerts], reasons };
}
