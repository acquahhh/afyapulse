/** Plain-English labels for stored values (UI only). */

export const PRIORITY_RANK: Record<string, number> = { emergency: 3, urgent: 2, follow_up: 1, routine: 0 };

export const PRIORITY_LABEL: Record<string, string> = {
  emergency: "Emergency",
  urgent: "Urgent",
  follow_up: "Follow up",
  routine: "Routine",
};

export const ALERT_LABEL: Record<string, string> = {
  red_flag_symptom: "Red-flag symptom",
  urgent_phrase: "Urgent words used",
  high_blood_pressure: "High blood pressure",
  abnormal_glucose: "Abnormal glucose",
  medication_nonadherence: "Missed medicine",
  side_effects: "Side effects",
  symptom_reported: "Symptom reported",
  callback_requested: "Asked for a call back",
  comprehension_issue: "Didn't understand questions",
  appointment_at_risk: "May miss appointment",
  medication_access_issue: "Can't get medicine",
  manual_review: "Needs a person to review",
};

export const QUESTION_LABEL: Record<string, string> = {
  intro: "Agreed to continue",
  med_adherence: "Took medicine last week",
  med_supply: "Medicine supply",
  med_barrier: "Why medicine is hard to get",
  appointment: "Will attend next appointment",
  appointment_barrier: "What might stop them",
  wellbeing: "How they feel (spoken)",
  callback: "Wants a call back",
  new_problem: "New health problem",
  closing: "Goodbye message",
};

export const ANSWER_LABEL: Record<string, string> = {
  continue: "Yes",
  stop: "No, ended the call",
  taken_all: "Every day",
  missed_some: "Missed a few days",
  missed_most: "Missed most days",
  stopped: "Stopped taking it",
  enough: "Enough",
  running_low: "Running low",
  run_out: "Run out",
  cost: "Cost / money",
  out_of_stock: "Pharmacy out of stock",
  distance: "Too far",
  insurance: "Insurance",
  other: "Other reason",
  will_attend: "Yes",
  will_not_attend: "No",
  unsure: "Not sure",
  transport: "Transport",
  work_or_family: "Work or family",
  feeling_better: "Feels better",
  yes: "Yes",
  no: "No",
};

export const CALL_STATUS_LABEL: Record<string, string> = {
  scheduled: "Scheduled",
  queued: "Queued",
  ringing: "Ringing",
  in_progress: "In progress",
  completed: "Completed",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const label = (map: Record<string, string>, value: string | null | undefined) =>
  value == null ? "—" : (map[value] ?? value.replaceAll("_", " "));
