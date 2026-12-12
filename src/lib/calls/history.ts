/**
 * Turns a patient's weekly check-in calls into one outcome per week, for the
 * small "last weeks" strip on dashboards. Pure, so it is easy to test.
 * Priority comes from the stored risk assessment (decided by the risk engine).
 */

export type WeekOutcome = "answered" | "flagged" | "emergency" | "missed";

export interface CallForHistory {
  cycle_key: string;
  status: string;
  scheduled_for: string;
  priority: string | null;
}

export interface WeekResult {
  cycleKey: string;
  outcome: WeekOutcome;
}

const MISSED = new Set(["no_answer", "busy", "failed"]);

function outcomeOf(call: CallForHistory): WeekOutcome | null {
  if (call.status === "completed") {
    if (call.priority === "emergency") return "emergency";
    if (call.priority === "urgent" || call.priority === "follow_up") return "flagged";
    return "answered";
  }
  return MISSED.has(call.status) ? "missed" : null;
}

/** Newest `limit` weeks that have a finished call, oldest first. */
export function weeklyOutcomes(calls: CallForHistory[], limit = 8): WeekResult[] {
  const byWeek = new Map<string, { outcome: WeekOutcome; at: string }>();
  for (const call of calls) {
    const outcome = outcomeOf(call);
    if (!outcome) continue;
    const current = byWeek.get(call.cycle_key);
    // An answered call beats a missed attempt in the same week; otherwise the latest attempt wins.
    const better =
      !current ||
      (current.outcome === "missed" && outcome !== "missed") ||
      ((current.outcome === "missed") === (outcome === "missed") && call.scheduled_for > current.at);
    if (better) byWeek.set(call.cycle_key, { outcome, at: call.scheduled_for });
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-limit)
    .map(([cycleKey, v]) => ({ cycleKey, outcome: v.outcome }));
}

export const WEEK_OUTCOME_LABEL: Record<WeekOutcome, string> = {
  answered: "Answered, all fine",
  flagged: "Answered, needs follow-up",
  emergency: "Emergency",
  missed: "No answer",
};

/** ISO week key in the same format the database uses for `calls.cycle_key` (e.g. "2026-W05"). */
export function isoWeekKey(date: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const d = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const day = d.getUTCDay() || 7; // Monday = 1 … Sunday = 7
  d.setUTCDate(d.getUTCDate() + 4 - day); // Thursday of this week decides the year
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
