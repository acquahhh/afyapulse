import { describe, expect, it } from "vitest";
import { assessRisk } from "./engine";
import { parseExtraction, type CheckInExtraction } from "./schema";

const base: CheckInExtraction = {
  conditions: ["hypertension"],
  medication_adherence: "taken_all",
  missed_doses_count: 0,
  side_effects_reported: false,
  symptoms: [],
  bp_systolic: null,
  bp_diastolic: null,
  blood_glucose_mmol: null,
  glucose_context: "unknown",
  appointment_attendance: "will_attend",
  appointment_barriers: [],
  medication_supply: "enough",
  medication_access_barriers: [],
  urgent_phrase_detected: false,
  patient_requested_callback: false,
  understood_questions: true,
  notes: "",
};
const make = (o: Partial<CheckInExtraction>): CheckInExtraction => ({ ...base, ...o });

describe("extraction schema", () => {
  it("accepts a valid extraction", () => {
    expect(parseExtraction(base).ok).toBe(true);
  });

  it("rejects extra fields so the model cannot set severity", () => {
    const r = parseExtraction({ ...base, severity: "low" });
    expect(r.ok).toBe(false);
  });

  it("rejects unknown enum values", () => {
    expect(parseExtraction({ ...base, symptoms: ["mild_cold"] }).ok).toBe(false);
    expect(parseExtraction({ ...base, medication_adherence: "doubled_dose" }).ok).toBe(false);
  });
});

describe("risk engine", () => {
  it("returns routine with no escalation for a stable patient", () => {
    const r = assessRisk(make({ bp_systolic: 125, bp_diastolic: 80 }));
    expect(r.priority).toBe("routine");
    expect(r.escalateToHuman).toBe(false);
    expect(r.alertTypes).toEqual([]);
  });

  it("treats a red-flag symptom as an emergency and escalates", () => {
    const r = assessRisk(make({ symptoms: ["chest_pain"] }));
    expect(r.priority).toBe("emergency");
    expect(r.escalateToHuman).toBe(true);
    expect(r.alertTypes).toContain("red_flag_symptom");
  });

  it("escalates ANY reported symptom to a human, even a minor one", () => {
    const r = assessRisk(make({ symptoms: ["swelling_legs"] }));
    expect(r.priority).toBe("follow_up");
    expect(r.escalateToHuman).toBe(true);
  });

  it("treats an urgent phrase as an emergency", () => {
    const r = assessRisk(make({ urgent_phrase_detected: true }));
    expect(r.priority).toBe("emergency");
    expect(r.alertTypes).toContain("urgent_phrase");
  });

  it("grades blood pressure by threshold", () => {
    expect(assessRisk(make({ bp_systolic: 185, bp_diastolic: 95 })).priority).toBe("emergency");
    expect(assessRisk(make({ bp_systolic: 150, bp_diastolic: 102 })).priority).toBe("urgent");
    expect(assessRisk(make({ bp_systolic: 142, bp_diastolic: 85 })).priority).toBe("follow_up");
  });

  it("grades glucose, including hypoglycaemia", () => {
    const d = { conditions: ["diabetes" as const] };
    expect(assessRisk(make({ ...d, blood_glucose_mmol: 2.5 })).priority).toBe("emergency");
    expect(assessRisk(make({ ...d, blood_glucose_mmol: 3.5 })).priority).toBe("urgent");
    expect(assessRisk(make({ ...d, blood_glucose_mmol: 7.5, glucose_context: "fasting" })).priority).toBe("follow_up");
    expect(assessRisk(make({ ...d, blood_glucose_mmol: 7.5, glucose_context: "random" })).priority).toBe("routine");
  });

  it("flags stopped medication as urgent without advising a change", () => {
    const r = assessRisk(make({ medication_adherence: "stopped" }));
    expect(r.priority).toBe("urgent");
    expect(r.escalateToHuman).toBe(true);
    expect(r.reasons.join(" ")).not.toMatch(/restart|increase|reduce|dose of/i);
  });

  it("never lowers priority: highest rule wins", () => {
    const r = assessRisk(make({ medication_adherence: "missed_some", symptoms: ["slurred_speech"], bp_systolic: 145 }));
    expect(r.priority).toBe("emergency");
    expect(r.alertTypes).toEqual(expect.arrayContaining(["red_flag_symptom", "medication_nonadherence", "high_blood_pressure"]));
  });

  it("escalates a callback request to a human", () => {
    const r = assessRisk(make({ patient_requested_callback: true }));
    expect(r.priority).toBe("follow_up");
    expect(r.escalateToHuman).toBe(true);
  });

  it("flags a patient who has run out of medicine as urgent, with the reason", () => {
    const r = assessRisk(make({ medication_supply: "run_out", medication_access_barriers: ["cost"] }));
    expect(r.priority).toBe("urgent");
    expect(r.escalateToHuman).toBe(true);
    expect(r.alertTypes).toContain("medication_access_issue");
    expect(r.reasons.join(" ")).toContain("reason: cost");
  });

  it("flags running-low medicine for follow-up", () => {
    const r = assessRisk(make({ medication_supply: "running_low", medication_access_barriers: ["out_of_stock"] }));
    expect(r.priority).toBe("follow_up");
    expect(r.alertTypes).toEqual(["medication_access_issue"]);
  });

  it("flags a likely missed appointment for follow-up", () => {
    expect(assessRisk(make({ appointment_attendance: "will_not_attend", appointment_barriers: ["transport"] })).alertTypes)
      .toEqual(["appointment_at_risk"]);
    expect(assessRisk(make({ appointment_attendance: "unsure" })).priority).toBe("follow_up");
    expect(assessRisk(make({ appointment_attendance: "no_upcoming" })).priority).toBe("routine");
  });
});
