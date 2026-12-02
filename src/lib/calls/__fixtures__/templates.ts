import type { QuestionTemplate } from "../script";

/** Mirrors the English templates seeded in 0003_call_flow.sql. */
export const EN_TEMPLATES: QuestionTemplate[] = [
  { key: "intro", sortOrder: 10, answerType: "dtmf", options: { "1": "continue", "2": "stop" }, text: "Hello from {hospital_name}." },
  { key: "med_adherence", sortOrder: 20, answerType: "dtmf", options: { "1": "taken_all", "2": "missed_some", "3": "missed_most", "4": "stopped" }, text: "Adherence?" },
  { key: "med_supply", sortOrder: 30, answerType: "dtmf", options: { "1": "enough", "2": "running_low", "3": "run_out" }, text: "Supply?" },
  { key: "med_barrier", sortOrder: 40, answerType: "dtmf", options: { "1": "cost", "2": "out_of_stock", "3": "distance", "4": "insurance", "5": "other" }, text: "Barrier?" },
  { key: "appointment", sortOrder: 50, answerType: "dtmf", options: { "1": "will_attend", "2": "will_not_attend", "3": "unsure" }, text: "Appointment on {appointment_date}?" },
  { key: "appointment_barrier", sortOrder: 60, answerType: "dtmf", options: { "1": "transport", "2": "cost", "3": "work_or_family", "4": "feeling_better", "5": "other" }, text: "Why?" },
  { key: "wellbeing", sortOrder: 70, answerType: "voice", options: {}, text: "How are you?" },
  { key: "new_problem", sortOrder: 65, answerType: "dtmf", options: { "1": "yes", "2": "no" }, text: "New problem?" },
  { key: "callback", sortOrder: 80, answerType: "dtmf", options: { "1": "yes", "2": "no" }, text: "Callback?" },
  { key: "closing", sortOrder: 90, answerType: "say", options: {}, text: "Thank you, {hospital_name}." },
];
